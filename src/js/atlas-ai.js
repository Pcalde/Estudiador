// Orquestación acotada con deduplicación de modelos, lotes y parseo JSON tolerante a LaTeX.
const AtlasAI = (() => {
    const roles = ['A', 'B', 'C', 'D', 'E', 'F'];
    const VERIFY_BATCH = 8;

    function extractJsonBlock(text) {
        const startArr = text.indexOf('['), startObj = text.indexOf('{');
        let start = -1;
        if (startArr >= 0 && startObj >= 0) start = Math.min(startArr, startObj);
        else start = Math.max(startArr, startObj);
        if (start < 0) return text;
        const open = text[start], close = open === '[' ? ']' : '}';
        let depth = 0, inStr = false, escaped = false;
        for (let i = start; i < text.length; i++) {
            const ch = text[i];
            if (inStr) {
                if (escaped) escaped = false;
                else if (ch === '\\') escaped = true;
                else if (ch === '"') inStr = false;
                continue;
            }
            if (ch === '"') inStr = true;
            else if (ch === open) depth++;
            else if (ch === close && --depth === 0) return text.slice(start, i + 1);
        }
        return text.slice(start);
    }

    function repairLatexJson(rawJson) {
        // Protege comandos LaTeX comunes dentro de cadenas JSON (\frac, \nabla, \tau, \Omega, \partial...)
        return rawJson.replace(/"((?:\\.|[^"\\])*)"/g, (_, inner) => {
            const fixed = inner
                .replace(/(?<!\\)\\(?=frac|forall|faktor|tau|to|times|theta|text|textbf|textit|tilde|top|beta|bar|big|Big|bigg|Bigg|binom|bullet|bola|nabla|neq|ne|notin|naturales|nu|rho|reales|racionales|rem|rn|rightarrow|right)\b/g, '\\\\')
                .replace(/(?<!\\)\\(?!(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))/g, '\\\\');
            return '"' + fixed + '"';
        });
    }

    function parse(raw) {
        let text = String(raw || '')
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .trim()
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
        for (const candidate of [text, extractJsonBlock(text)]) {
            try { return JSON.parse(candidate); } catch (_) {}
            try { return JSON.parse(repairLatexJson(candidate)); } catch (_) {}
        }
        throw Error('Respuesta JSON no reconocida del modelo.');
    }

    const ambiguous = c => /^(proposición|proposicion|lema|observación|observacion|definición|definicion|ejemplo|ejemplos|teorema|corolario|nota|proposición anterior)(\s*\(auto\))?\s*\d*$/i.test(String(c.Titulo || '').trim());
    const meta = (c, full = false) => ({
        id: String(c.id),
        title: c.Titulo,
        type: c.Apartado,
        theme: c.Tema,
        ...(full || ambiguous(c) ? { content: String(c.Contenido || '').slice(0, 1800) } : {})
    });

    async function generate(cards, models, {
        maxCalls = AtlasConfig.maxCalls,
        onProgress = () => {},
        cancelled = () => false,
        cache = {},
        call = (prompt, model, opts) => AI.consultarAtlas(prompt, model, opts),
        saveCache = async () => {}
    } = {}) {
        if (!cards.length || roles.some(r => !models[r]?.trim())) {
            throw Error('Selecciona los modelos y al menos una tarjeta.');
        }
        let calls = 0, hits = 0;
        const log = [];
        const ids = new Set(cards.map(c => String(c.id))), byId = new Map(cards.map(c => [String(c.id), c]));
        const relations = Object.entries(AtlasConfig.relations).map(([k, v]) => k + ': ' + v).join('; ');

        function valid(kind, value) {
            if (kind === 'edges') return Array.isArray(value);
            if (kind === 'verify-one') return typeof value?.accept === 'boolean';
            if (kind === 'verify-batch') return Array.isArray(value) || typeof value?.accept === 'boolean' || Array.isArray(value?.results);
            if (kind === 'title-one') return typeof value?.title === 'string' && !!value.title.trim();
            if (kind === 'title-batch') return Array.isArray(value) || (typeof value?.title === 'string' && !!value.title.trim());
            return false;
        }

        async function ask(role, kind, prompt) {
            if (cancelled()) throw Error('Generación cancelada.');
            if (prompt.length > AtlasConfig.maxPromptChars) {
                throw Error('Contexto demasiado largo: reduce el intervalo o revisa tarjetas muy extensas.');
            }
            const modelId = models[role].trim();
            const k = JSON.stringify([AtlasConfig.version, modelId, kind, prompt]);
            const legacyKey = JSON.stringify([AtlasConfig.version, modelId, role, prompt]);
            for (const ck of [k, legacyKey]) {
                if (Object.hasOwn(cache, ck) && valid(kind, cache[ck])) {
                    hits++;
                    onProgress({ calls, hits, role });
                    return cache[ck];
                }
            }
            if (calls >= maxCalls) {
                throw Error('Presupuesto de llamadas agotado. Se conserva la caché; pulsa «Generar Atlas» o aumenta el presupuesto para continuar.');
            }
            calls++;
            onProgress({ calls, hits, role });
            const rawText = await call(prompt, modelId, {
                cancelled,
                onWait: info => onProgress({ calls, hits, role, wait: info })
            });
            const val = parse(rawText);
            if (!valid(kind, val)) {
                throw Error('Formato JSON inválido del rol ' + role + ' (' + modelId + '). Reintenta para continuar desde la caché o cambia de modelo.');
            }
            cache[k] = val;
            await saveCache(cache);
            return val;
        }

        // Agrupa roles A, B, C que usen exactamente el mismo modelo para no triplicar llamadas idénticas.
        const explorerGroups = new Map();
        for (const role of ['A', 'B', 'C']) {
            const m = models[role].trim();
            if (!explorerGroups.has(m)) explorerGroups.set(m, []);
            explorerGroups.get(m).push(role);
        }

        const proposed = [];
        const windows = AtlasEngine.batches(cards, AtlasConfig.batchSize, AtlasConfig.stride);

        async function discover(batch) {
            const local = new Set(batch.map(c => String(c.id)));
            const prompt = `Propón relaciones matemáticas relevantes entre estas tarjetas. Usa solo sus IDs. No confundas orden con dependencia. Una relación source -> target significa literalmente source [relación] target. Tipos: ${relations}. Devuelve un array JSON de {"source":"id","target":"id","relation":"tipo","why":"justificación breve"}; [] si ninguna. Tarjetas: ${JSON.stringify(batch.map(c => meta(c)))}`;
            for (const [modelId, groupedRoles] of explorerGroups) {
                const raw = await ask(groupedRoles[0], 'edges', prompt);
                if (!Array.isArray(raw)) throw Error('Formato de descubrimiento inválido.');
                const attributedModels = groupedRoles.map(r => models[r].trim());
                proposed.push(...AtlasEngine.normalize(raw.map(e => ({ ...e, models: attributedModels })), local));
            }
        }

        for (const batch of windows) await discover(batch);

        // Segunda pasada: combina extremos de relaciones locales y vecinos de otros lotes.
        const preliminary = AtlasEngine.normalize(proposed, ids);
        const seen = new Set(windows.map(b => b.map(c => c.id).sort().join('|')));
        for (let i = 0; i + 1 < windows.length; i += 2) {
            const first = windows[i], second = windows[i + 1];
            const ranked = [...new Set([...first, ...second].map(c => String(c.id)))]
                .sort((a, b) => preliminary.filter(e => e.source === b || e.target === b).length - preliminary.filter(e => e.source === a || e.target === a).length);
            const batch = ranked.slice(0, 6).map(id => byId.get(id));
            const k = batch.map(c => c.id).sort().join('|');
            if (!seen.has(k)) {
                seen.add(k);
                await discover(batch);
            }
        }

        async function verify(edgesToVerify) {
            const normalized = AtlasEngine.normalize(edgesToVerify, ids);
            const accepted = [];
            for (let offset = 0; offset < normalized.length; offset += VERIFY_BATCH) {
                const chunk = normalized.slice(offset, offset + VERIFY_BATCH);
                if (chunk.length === 1) {
                    const e = chunk[0];
                    const raw = await ask('F', 'verify-one', `Verifica esta propuesta con los enunciados exactos. Rechaza si falta una hipótesis esencial, la dirección es incorrecta, o no se deduce con suficiente fundamento. No inventes relaciones. Devuelve {"accept":true/false,"why":"justificación con hipótesis"}. Propuesta: ${JSON.stringify(e)}. Fuentes: ${JSON.stringify([meta(byId.get(e.source), true), meta(byId.get(e.target), true)])}`);
                    log.push({ id: e.id, accepted: raw.accept, why: String(raw.why || '') });
                    if (raw.accept) accepted.push({ ...e, why: String(raw.why || e.why), status: 'ai-reviewed' });
                    continue;
                }
                const cardRefs = [...new Set(chunk.flatMap(e => [e.source, e.target]))].map(id => meta(byId.get(id), true));
                const items = chunk.map((e, idx) => ({ i: idx, source: e.source, target: e.target, relation: e.relation, why: e.why }));
                let prompt = `Verifica cada propuesta matemática usando los enunciados exactos. Rechaza si falta una hipótesis esencial, la dirección es incorrecta o no se deduce con fundamento. Devuelve un array JSON de {"i":numero,"accept":true/false,"why":"justificación breve"}. Propuestas: ${JSON.stringify(items)}. Fuentes: ${JSON.stringify(cardRefs)}`;
                if (prompt.length > AtlasConfig.maxPromptChars) {
                    // Si las tarjetas son muy extensas, subdividir a verificación individual segura.
                    for (const single of chunk) accepted.push(...await verify([single]));
                    continue;
                }
                const raw = await ask('F', 'verify-batch', prompt);
                const list = Array.isArray(raw) ? raw : Array.isArray(raw?.results) ? raw.results : null;
                chunk.forEach((e, idx) => {
                    const verdict = list
                        ? (list.find(x => Number(x?.i ?? x?.index) === idx) ?? list[idx])
                        : (typeof raw?.accept === 'boolean' ? raw : null);
                    const ok = Boolean(verdict?.accept);
                    const why = String(verdict?.why || e.why || '');
                    log.push({ id: e.id, accepted: ok, why });
                    if (ok) accepted.push({ ...e, why, status: 'ai-reviewed' });
                });
            }
            return accepted;
        }

        const edges = await verify(proposed);
        const islands = AtlasEngine.islands(cards, edges);

        if (islands.length === 1) {
            const island = islands[0];
            const raw = await ask('D', 'title-one', `Pon un título breve y una pregunta fundamental a esta isla. Devuelve {"title":"...","question":"..."}. Conceptos: ${JSON.stringify(island.nodes.map(id => meta(byId.get(id))))}`);
            island.title = String(raw.title).slice(0, 100);
            island.question = String(raw.question || '').slice(0, 500);
        } else if (islands.length > 1) {
            for (let offset = 0; offset < islands.length; offset += 6) {
                const group = islands.slice(offset, offset + 6);
                const payload = group.map(isl => ({ id: isl.id, cards: isl.nodes.map(id => meta(byId.get(id))) }));
                const prompt = `Pon un título breve y una pregunta orientadora fundamental a cada isla conceptual. Devuelve un array JSON de {"id":"I1","title":"...","question":"..."}. Islas: ${JSON.stringify(payload)}`;
                if (prompt.length > AtlasConfig.maxPromptChars) {
                    for (const isl of group) {
                        const raw = await ask('D', 'title-one', `Pon un título breve y una pregunta fundamental a esta isla. Devuelve {"title":"...","question":"..."}. Conceptos: ${JSON.stringify(isl.nodes.map(id => meta(byId.get(id))))}`);
                        isl.title = String(raw.title).slice(0, 100);
                        isl.question = String(raw.question || '').slice(0, 500);
                    }
                    continue;
                }
                const raw = await ask('D', 'title-batch', prompt);
                if (Array.isArray(raw)) {
                    group.forEach((isl, idx) => {
                        const item = raw.find(x => x?.id === isl.id) || raw[idx];
                        if (item?.title) isl.title = String(item.title).slice(0, 100);
                        if (item?.question) isl.question = String(item.question).slice(0, 500);
                    });
                } else if (typeof raw?.title === 'string') {
                    group.forEach((isl, idx) => {
                        isl.title = group.length > 1 ? `${String(raw.title).slice(0, 90)} ${offset + idx + 1}` : String(raw.title).slice(0, 100);
                        isl.question = String(raw.question || '').slice(0, 500);
                    });
                }
            }
        }

        const bridges = [], pairs = [];
        if (islands.length === 2) {
            const [a, b] = islands;
            const raw = await ask('E', 'edges', `Busca conexiones relevantes entre dos islas, no fuerces ninguna. Solo IDs de distintas islas. Tipos: ${relations}. Array JSON de {"source":"id","target":"id","relation":"tipo","why":"..."}, [] si ninguna identificada. Isla A: ${JSON.stringify({ title: a.title, cards: a.nodes.map(id => meta(byId.get(id))) })}. Isla B: ${JSON.stringify({ title: b.title, cards: b.nodes.map(id => meta(byId.get(id))) })}`);
            const aa = new Set(a.nodes), bb = new Set(b.nodes);
            const found = AtlasEngine.normalize(raw.map(e => ({ ...e, models: [models.E.trim()] })), ids)
                .filter(e => (aa.has(e.source) && bb.has(e.target)) || (bb.has(e.source) && aa.has(e.target)));
            pairs.push({ a: a.id, b: b.id, candidates: found.length });
            bridges.push(...found);
        } else if (islands.length > 2) {
            const summary = islands.map(isl => ({ id: isl.id, title: isl.title, cards: isl.nodes.map(id => meta(byId.get(id), false)) }));
            const globalPrompt = `Busca puentes matemáticos relevantes entre conceptos de DISTINTAS islas (no dentro de la misma isla, no fuerces ninguno). Tipos: ${relations}. Devuelve un array JSON de {"source":"id","target":"id","relation":"tipo","why":"..."}, [] si ninguno. Islas: ${JSON.stringify(summary)}`;
            const ownerOf = new Map();
            islands.forEach(isl => isl.nodes.forEach(id => ownerOf.set(id, isl.id)));
            if (globalPrompt.length <= AtlasConfig.maxPromptChars) {
                const raw = await ask('E', 'edges', globalPrompt);
                const found = AtlasEngine.normalize(raw.map(e => ({ ...e, models: [models.E.trim()] })), ids)
                    .filter(e => ownerOf.get(e.source) !== ownerOf.get(e.target));
                pairs.push({ scope: 'global', candidates: found.length });
                bridges.push(...found);
            } else {
                for (let i = 0; i + 1 < islands.length; i++) {
                    const a = islands[i], b = islands[i + 1];
                    const raw = await ask('E', 'edges', `Busca conexiones relevantes entre dos islas, no fuerces ninguna. Solo IDs de distintas islas. Tipos: ${relations}. Array JSON de {"source":"id","target":"id","relation":"tipo","why":"..."}, [] si ninguna identificada. Isla A: ${JSON.stringify({ title: a.title, cards: a.nodes.map(id => meta(byId.get(id), false)) })}. Isla B: ${JSON.stringify({ title: b.title, cards: b.nodes.map(id => meta(byId.get(id), false)) })}`);
                    const aa = new Set(a.nodes), bb = new Set(b.nodes);
                    const found = AtlasEngine.normalize(raw.map(e => ({ ...e, models: [models.E.trim()] })), ids)
                        .filter(e => (aa.has(e.source) && bb.has(e.target)) || (bb.has(e.source) && aa.has(e.target)));
                    pairs.push({ a: a.id, b: b.id, candidates: found.length });
                    bridges.push(...found);
                }
            }
        }

        const all = AtlasEngine.normalize([...edges, ...await verify(bridges)], ids);
        return {
            version: 1,
            signature: AtlasEngine.signature(cards),
            cardIds: cards.map(c => String(c.id)),
            islands,
            edges: all,
            log,
            pairs,
            calls,
            hits,
            source: 'ai'
        };
    }

    return { generate, parse, meta };
})();
