// ════════════════════════════════════════════════════════════════
// PLANNER-WEIGHTS.JS — Carga estructural, RatingEvents, Cobertura y Ritmo (v1)
// Módulo puro (sin dependencias DOM). Compatible con Node y navegador.
// ════════════════════════════════════════════════════════════════

const PlannerWeights = (() => {
    // Parámetros iniciales arbitrarios (arranque en frío; congelados en v1)
    const ARBITRARY_DEFAULTS = Object.freeze({
        lengthScale: 240,        // caracteres de referencia
        lambdaLength: 0.35,      // peso logarítmico de longitud
        lambdaMath: 0.18,        // peso raíz de densidad matemática
        
        tauMin: 3,               // cota inferior de seguridad (min / u.c.)
        tauMax: 60,              // cota superior de seguridad (min / u.c.)
        pacePrior: Object.freeze({
            W0: 16,              // unidades de carga sintéticas iniciales
            T0: 240,             // minutos sintéticos iniciales (tau0 = 15 min/u.c.)
            gamma: 0.90          // decaimiento por evento completado (el prior también decae)
        }),
        // Multiplicadores geométricos (d(3) === 1.0 fijado por identificabilidad)
        difficultyMultipliers: Object.freeze({
            1: 0.55,
            2: 0.75,
            3: 1.00,
            4: 1.45,
            5: 2.20,
            null: 1.10           // "No puedo estimarlo": conservador
        }),
        // Pesos estructurales por categoría (Definición estándar => b_ref === 1.0)
        typeAlpha: Object.freeze({
            Nota: 0.50,
            Observación: 0.50,
            Axioma: 0.75,
            Definición: 1.00,
            Corolario: 1.00,
            Ejemplo: 1.20,
            Proposición: 1.30,
            Lema: 1.30,
            Teorema: 1.40,
            Democ: 1.80,
            Demol: 2.00,
            Demostración: 2.10,
            Demop: 2.10,
            Demot: 2.20,
            Ejercicio: 2.40,
            _default: 1.00
        })
    });

    // Registro explícito de qué parámetros son candidatos a aprendizaje futuro (v2/v3)
    const LEARNABLE_PARAMS = Object.freeze({
        v1_online: ['pace.tau'],
        v2_calibration: ['difficultyMultipliers', 'transitionMatrix_P_post_given_pre'],
        v3_empirical: ['typeAlpha', 'lambdaLength', 'lambdaMath', 'dailyNewLoadCap_L_star']
    });

    const PROOF_TYPES = new Set(['Demostración', 'Demop', 'Demot', 'Demol', 'Democ']);
    const STATEMENT_TYPES = new Set(['Teorema', 'Proposición', 'Lema', 'Corolario']);

    // Factor de normalización para que una Definición de 200 chars y 1 fórmula valga b_ref = 1.0
    const B_REF_RAW = 1.00 * (
        1 +
        ARBITRARY_DEFAULTS.lambdaLength * Math.log(1 + 200 / ARBITRARY_DEFAULTS.lengthScale) +
        ARBITRARY_DEFAULTS.lambdaMath * Math.sqrt(1)
    );

    function toISO(value) {
        if (!value) return null;
        if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
        if (typeof Domain !== 'undefined' && Domain.parseDateSafe && Domain.toISODateString) {
            const d = Domain.parseDateSafe(value);
            return d ? Domain.toISODateString(d) : null;
        }
        const m = String(value).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (m) return `${m[3]}-${m[2]}-${m[1]}`;
        const d = new Date(value);
        return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
    }

    function diffDays(isoA, isoB) {
        const a = new Date(isoA + 'T12:00:00Z');
        const b = new Date(isoB + 'T12:00:00Z');
        return Math.round((b - a) / 86400000);
    }

    // ── 1. Carga estructural determinista b(c) ────────────────────

    function structuralLoad(card, cfg = ARBITRARY_DEFAULTS) {
        if (!card || typeof card !== 'object') return 1.0;
        const tipo = String(card.Apartado || '').trim();
        const alpha = cfg.typeAlpha[tipo] ?? cfg.typeAlpha._default;

        const raw = String(card.Contenido || '') + ' ' + String(card.Titulo || '');
        const mathMatches = raw.match(/\$\$[\s\S]*?\$\$|\$[^$]+\$|\\begin\{(align|equation|gather|cases|array)\*?\}/g);
        const nMath = mathMatches ? mathMatches.length : 0;

        const plain = raw
            .replace(/<[^>]+>/g, ' ')
            .replace(/\$\$[\s\S]*?\$\$/g, ' ')
            .replace(/\$[^$]+\$/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        const lText = plain.length;

        const rawLoad = alpha * (
            1 +
            cfg.lambdaLength * Math.log(1 + lText / cfg.lengthScale) +
            cfg.lambdaMath * Math.sqrt(nMath)
        );
        return Math.max(0.25, rawLoad / B_REF_RAW);
    }

    // ── 2. Eventos de valoración inmutables (RatingEvent) ─────────

    function validarRatingEvent(ev) {
        if (!ev || typeof ev !== 'object') throw new Error('RatingEvent inválido.');
        if (typeof ev.id !== 'string' || !ev.id.trim()) throw new Error('Falta id en RatingEvent.');
        if (!['pre', 'post'].includes(ev.phase)) throw new Error('phase debe ser "pre" o "post".');
        if (!['topic', 'section', 'card'].includes(ev.scope)) throw new Error('scope inválido.');
        if (ev.value !== null && (!Number.isInteger(ev.value) || ev.value < 1 || ev.value > 5)) {
            throw new Error('value debe ser entero 1..5 o null ("No puedo estimarlo").');
        }
        const ts = typeof ev.timestamp === 'string' ? ev.timestamp : new Date().toISOString();
        const cardIds = Array.isArray(ev.cardIds) ? [...new Set(ev.cardIds.map(String))] : [];
        if (!cardIds.length || !Number.isFinite(Date.parse(ts))) throw new Error('Faltan tarjetas o fecha válida.');
        if (ev.studyStartedAt && !(Date.parse(ev.studyStartedAt)<=Date.parse(ts))) throw new Error('Inicio de estudio inválido.');
        return {
            studyStartedAt:ev.studyStartedAt ? new Date(ev.studyStartedAt).toISOString() : null,
            preEventId: ev.preEventId || null,
            id: ev.id.trim(),
            timestamp: new Date(ts).toISOString(),
            phase: ev.phase,
            scope: ev.scope,
            subjectId: ev.subjectId ?? null,
            topicId: ev.topicId ?? null,
            sectionKey: ev.sectionKey ?? null,
            targetId: String(ev.targetId ?? ''),
            cardIds,
            value: ev.value,
            sourceMode: ev.sourceMode || (ev.phase === 'pre' ? 'primera_vista' : 'estudio'),
            preToStudyGapMinutes: Number.isFinite(ev.preToStudyGapMinutes) ? ev.preToStudyGapMinutes : null
        };
    }

    // El alcance queda congelado al valorar. No se hereda hacia tarjetas añadidas después.
    function indexRatings(events = [], cutoff = '9999-12-31') {
        const index = new Map();
        for (const e of [...events].sort((a,b)=>a.timestamp.localeCompare(b.timestamp))) {
            if (e.timestamp.slice(0,10)>cutoff) continue;
            for (const id of e.cardIds) {
                const key = JSON.stringify([e.subjectId, e.topicId, id, e.scope, e.phase]);
                index.set(key,e);
            }
        }
        return index;
    }

    function resolveCardDifficulty(card, topicId, index, cfg=ARBITRARY_DEFAULTS, subject=null) {
        function lookup(phase) {
            for (const scope of ['card','section','topic']) {
                for (const s of [subject,null]) for (const t of [topicId,null]) {
                    const ev=index.get(JSON.stringify([s,t,String(card.id),scope,phase]));
                    if (ev) return ev;
                }
            }
        }
        const pre=lookup('pre'), post=lookup('post');
        // Las valoraciones posteriores nunca reescriben la predicción inicial.
        const value=pre?.value ?? null;
        return {value, multiplier:cfg.difficultyMultipliers[value], sourceScope:pre?.scope,
            preValue:value, postValue:post?.value ?? null, preEventId:pre?.id};
    }

    function cardWeight(card, topicId, ratingIndex, cfg = ARBITRARY_DEFAULTS, subject=null) {
        const b = structuralLoad(card, cfg);
        const diff = resolveCardDifficulty(card, topicId, ratingIndex, cfg,subject);
        return {
            b,
            d: diff.multiplier,
            w: b * diff.multiplier,
            difficulty: diff
        };
    }

    // Extracción de pares (pre, post) SIN pseudorreplicación para calibración / investigación
    function extractCalibrationPairs(ratingEvents = []) {
        const ordered = [...(ratingEvents || [])].sort((a, b) =>
            String(a.timestamp || '').localeCompare(String(b.timestamp || ''))
        );
        const preEvents = ordered.filter(e => e.phase === 'pre' && e.value !== null);
        const postEvents = ordered.filter(e => e.phase === 'post' && e.value !== null);

        const pairs=[], used=new Set();
        for (const post of postEvents) {
            const start=post.studyStartedAt || post.timestamp;
            const groups=new Map();
            for (const cid of post.cardIds) {
                const pre=['card','section','topic'].map(scope=>preEvents.findLast(p=>p.scope===scope &&
                    p.timestamp<=start && p.subjectId===post.subjectId && p.topicId===post.topicId &&
                    p.cardIds.includes(cid) && (!post.preEventId || post.preEventId===p.id))).find(Boolean);
                if (!pre || used.has(JSON.stringify([pre.id,cid]))) continue;
                used.add(JSON.stringify([pre.id,cid]));
                groups.set(pre.id,pre);
            }
            for (const pre of groups.values()) pairs.push({preEventId:pre.id,postEventId:post.id,
                subjectId:post.subjectId,scope:post.scope,preValue:pre.value,postValue:post.value,
                gapMinutes:(Date.parse(start)-Date.parse(pre.timestamp))/60000});
        }
        // Cada acto de valoración, en cualquiera de los extremos, aporta a lo sumo peso uno.
        for (const pair of pairs) pair.effectiveWeight=1/Math.max(
            pairs.filter(x=>x.preEventId===pair.preEventId).length,
            pairs.filter(x=>x.postEventId===pair.postEventId).length);
        return pairs;
    }

    // ── 3. Cobertura discreta y Retención FSRS (sin llamar "dominio" a FSRS) ──

    function isCardCovered(card, cycleStartDate = null, today='9999-12-31') {
        if (!card || typeof card !== 'object') return false;
        const reviewed = !!card.UltimoRepaso || (card.fsrs_state && card.fsrs_state !== 'new') || Number(card.fsrs_reps || 0) > 0;
        if (!reviewed) return false;
        if (toISO(card.UltimoRepaso)>today) return false;
        if (!cycleStartDate) return true;
        const last = toISO(card.UltimoRepaso);
        return !!last && last >= cycleStartDate;
    }

    function projectedRetention(card, targetDateISO) {
        if (!card || !card.fsrs_stability || card.fsrs_stability <= 0) return null;
        if (typeof Scheduler !== 'undefined' && typeof Scheduler.retencionEnFecha === 'function') {
            return Scheduler.retencionEnFecha(card, targetDateISO);
        }
        const last = toISO(card.UltimoRepaso);
        if (!last || !targetDateISO) return null;
        const dt = Math.max(0, diffDays(last, targetDateISO));
        const S = Number(card.fsrs_stability);
        if(typeof Scheduler!=='undefined' && Scheduler._math?.fsrsR)
            return Scheduler._math.fsrsR(dt,S,Scheduler.DEFAULTS.w[20]);
        // Decaimiento potencial FSRS estándar (F = 19/81, C = -0.5)
        const F = 19 / 81;
        return Math.pow(1 + (F * dt) / S, -0.5);
    }

    // ── 4. Velocidad adaptativa tau (EMA acoplada con decaimiento del prior) ──

    function computePace(observations = [], hoyISO = null, cfg = ARBITRARY_DEFAULTS) {
        const { W0, T0, gamma } = cfg.pacePrior;
        let wTilde = W0;
        let tTilde = T0;
        let completedEvents = 0;
        let abandonedMinutes = 0;

        const buffers = new Map(); // key -> { minutes, lastDate }
        const ordered = [...(observations || [])]
            .filter(o => !hoyISO || !o.date || o.date <= hoyISO)
            .sort((a, b) =>
                String(a.date || '').localeCompare(String(b.date || '')) ||
                String(a.recordedAt || '').localeCompare(String(b.recordedAt || ''))
            );

        for (const obs of ordered) {
            const wt = obs.workType || 'study';
            // Primera Vista y Repaso NO contaminan la velocidad de cobertura de temario nuevo
            if (obs.workUnitsCompleted == null || wt === 'first_look' || wt === 'st_rev' || wt === 'review') continue;

            const T = Number(obs.durationMinutes || 0);
            if (!(T > 0)) continue;
            const W = Number(obs.workUnitsCompleted || 0);
            const key = obs.activityId || obs.topicId || obs.subjectId || '__global__';

            if (obs.abandoned === true && W <= 0) {
                const buf = buffers.get(key)?.minutes || 0;
                buffers.delete(key);
                // Sunk time: sube tTilde sin encoger wTilde
                
                abandonedMinutes += T + buf;
            } else if (W > 0) {
                const buf = buffers.get(key)?.minutes || 0;
                buffers.delete(key);
                abandonedMinutes *= gamma;
                wTilde = gamma * wTilde + W;
                tTilde = gamma * tTilde + (T + buf);
                completedEvents++;
            } else {
                // Sesión parcial sin cerrar tarjeta/unidad: preservar tiempo en búfer
                const prev = buffers.get(key) || { minutes: 0, lastDate: obs.date || hoyISO };
                buffers.set(key, {
                    minutes: prev.minutes + T,
                    lastDate: obs.date || prev.lastDate
                });
            }
        }

        // Las pausas largas no equivalen a abandono. Sólo el abandono explícito afecta a la eficiencia.
        const bufferedMinutes = [...buffers.values()].reduce((s,b)=>s+b.minutes,0);
        const tauStudy=tTilde/wTilde;
        const efficiency=tTilde/(tTilde+abandonedMinutes);
        const tau=Math.min(cfg.tauMax,Math.max(cfg.tauMin,tauStudy/efficiency));
        const priorTau = T0 / W0;
        const priorShare = (Math.pow(gamma, completedEvents) * W0) / Math.max(1e-6, wTilde);

        return {
            tau,
            priorTau, tauStudy, efficiency,
            wTilde,
            tTilde,
            completedEvents,
            priorShare,
            bufferedMinutes,
            abandonedMinutes
        };
    }

    // ── 5. Agrupación atómica de tarjetas (no partir Teorema + Demostración) ──

    function buildAtomicCardGroups(cards, topicId, ratingIndex, cycleStartDate, cfg = ARBITRARY_DEFAULTS, subject=null) {
        const sorted = [...(cards || [])].sort((a, b) =>
            (Number(a.IndiceGlobal) || 0) - (Number(b.IndiceGlobal) || 0)
        );
        const groups = [];
        let i = 0;
        while (i < sorted.length) {
            const card = sorted[i];
            const covered = isCardCovered(card, cycleStartDate);
            const info = cardWeight(card, topicId, ratingIndex, cfg,subject);
            const items = [{ card, covered, ...info }];

            // Si la tarjeta siguiente es la demostración de este enunciado, mantenerlas juntas
            const next = sorted[i + 1];
            if (
                STATEMENT_TYPES.has(String(card.Apartado || '').trim()) &&
                next &&
                PROOF_TYPES.has(String(next.Apartado || '').trim())
            ) {
                const nextCovered = isCardCovered(next, cycleStartDate);
                const nextInfo = cardWeight(next, topicId, ratingIndex, cfg,subject);
                items.push({ card: next, covered: nextCovered, ...nextInfo });
                i += 2;
            } else {
                i += 1;
            }

            const uncoveredItems = items.filter(x => !x.covered);
            groups.push({
                cards: items.map(x => x.card),
                cardIds: items.map(x => String(x.card.id)),
                totalWeight: items.reduce((s, x) => s + x.w, 0),
                pendingWeight: uncoveredItems.reduce((s, x) => s + x.w, 0),
                coveredCount: items.length - uncoveredItems.length,
                totalCount: items.length,
                hasHardFirstLook: items.some(x => (x.difficulty.preValue ?? 0) >= 4),
                maxDifficulty: Math.max(...items.map(x => x.difficulty.value ?? 3))
            });
        }
        return groups;
    }

    // ── 6. Métricas separadas por examen (sin retroceso artificial) ──

    function examMetrics(plan, examen, biblioteca, hoyISO, paceInfo = null) {
        const pace = paceInfo || computePace(plan.observations || [], hoyISO);
        const ratingIndex = indexRatings(plan.ratingEvents || [],hoyISO);
        const cycleStart = examen.cycleStartDate || null;

        const activities = (plan.activities || []).filter(a =>
            !a.archived && a.assessmentIds.includes(examen.id) && a.type !== 'st_rev'
        );

        const seen=new Set();
        let totalCards = 0;
        let coveredCards = 0;
        let totalLoad = 0;
        let coveredLoad = 0;
        let recallWeightedSum = 0;
        let recallWeightTotal = 0;
        let retentionSum = 0;
        let retentionWeight = 0;
        let hardFirstLookCount = 0;
        let manualPendingMinutes = 0;
        let manualTotalMinutes = 0;

        for (const act of activities) {
            const asig = (plan.asignaturasPlanificadas || []).find(s => s.id === act.subjectId);
            const tema = asig?.temas?.find(t => t.id === act.topicId);
            const cardIds = tema?.source?.cardIds;

            if (act.type==='st_study' && cardIds?.length && biblioteca?.[tema.source.libraryKey]) {
                const idSet = new Set(cardIds.map(String));
                const cards = biblioteca[tema.source.libraryKey].filter(c => idSet.has(String(c.id)));
                for (const c of cards) {
                    const key=JSON.stringify([tema.source.libraryKey,String(c.id)]);
                    if (seen.has(key)) continue;
                    seen.add(key);
                    const info = cardWeight(c, tema.id, ratingIndex,undefined,act.subjectId);
                    const difficulty = info.difficulty;
                    const pred = typeof Aprendizaje !== 'undefined' ? Aprendizaje.estimacion(c,hoyISO) : null;
                    const w = pred == null ? info.w : pred / pace.tau;
                    const cov = isCardCovered(c, cycleStart,hoyISO) || (plan.observations||[]).some(o=>
                        o.date<=hoyISO && (!cycleStart||o.date>=cycleStart) && o.workType!=='first_look' &&
                        o.activityId===act.id && o.cardIdsCovered?.includes(String(c.id)));
                    totalCards++;
                    totalLoad += w;
                    if ((difficulty.preValue ?? 0) >= 4) hardFirstLookCount++;
                    if (cov) {
                        coveredCards++;
                        coveredLoad += w;
                        // Señal FSRS de recuerdo (explícitamente NO denominada "dominio")
                        const lastDif = Number(c.Dificultad);
                        const okRecall = lastDif >=1 && lastDif <= 2 ? 1 : 0;
                        recallWeightedSum += w * okRecall;
                        if (lastDif>=1 && lastDif<=4) recallWeightTotal += w;
                        const rProj = projectedRetention(c, examen.fecha);
                        if (rProj !== null) {
                            retentionSum += w * rProj;
                            retentionWeight += w;
                        }
                    }
                }
            } else if (act.estimateMinutes != null) {
                // Fallback para actividades sin tarjetas (hojas de problemas, entregas)
                manualTotalMinutes += act.estimateMinutes;
                const cred = typeof PlannerObservations !== 'undefined'
                    ? PlannerObservations.credito(plan, act, hoyISO, examen.fecha, examen.id)
                    : 0;
                manualPendingMinutes += Math.max(0, act.estimateMinutes - cred);
            }
        }

        const pendingLoad = Math.max(0, totalLoad - coveredLoad);
        const pendingMinutes = pendingLoad * pace.tau + manualPendingMinutes;
        const totalEstimatedMinutes = totalLoad * pace.tau + manualTotalMinutes;

        return {
            examenId: examen.id,
            examDate: examen.fecha,
            daysUntilExam: diffDays(hoyISO, examen.fecha),
            // 1. Cobertura de temario: porcentaje de tarjetas trabajadas (no retrocede al reponderar)
            topicCoverage: totalCards > 0 ? coveredCards / totalCards : null,
            coveredCards,
            totalCards,
            // 2. Carga ponderada y tiempo pendiente (sí reflejan nueva dificultad)
            weightedCoverage: totalLoad > 0 ? coveredLoad / totalLoad : null,
            totalLoad,
            pendingLoad,
            pendingMinutes,
            totalEstimatedMinutes,
            // 3. Señales FSRS de recuerdo y retención proyectada (sin identificar con dominio)
            fsrsRecallRate: recallWeightTotal > 0 ? recallWeightedSum / recallWeightTotal : null,
            fsrsProjectedRetention: retentionWeight > 0 ? retentionSum / retentionWeight : null,
            // Diagnóstico para explicabilidad
            hardFirstLookCount,
            tauUsed: pace.tau
        };
    }

    return {
        ARBITRARY_DEFAULTS,
        LEARNABLE_PARAMS,
        structuralLoad,
        validarRatingEvent,
        indexRatings,
        resolveCardDifficulty,
        cardWeight,
        extractCalibrationPairs,
        isCardCovered,
        projectedRetention,
        computePace,
        buildAtomicCardGroups,
        examMetrics
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = PlannerWeights;
}

