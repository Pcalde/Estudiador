// ════════════════════════════════════════════════════════════════
// UI-STUDY.JS — Tarjeta de estudio, filtros y controles de modo
// ════════════════════════════════════════════════════════════════

const UIStudy = (() => {

    const MODO_LABELS = {
        aleatorio: 'Aleatorio',
        secuencial_retraso: 'Sec. Retraso',
        secuencial_puro: 'Sec. Puro',
        anki: 'Anki',
        montecarlo: 'Máx. Utilidad'
    };

    function _formatInterval(dias) {
        const d = Number(dias) || 0;
        if (d <= 0) return 'Hoy';
        if (d === 1) return '1 d';
        if (d < 30) return `${d} d`;
        const meses = Math.round(d / 30);
        if (meses < 12) return `${meses} mes${meses === 1 ? '' : 'es'}`;
        const anios = (d / 365).toFixed(1).replace(/\.0$/, '');
        return `${anios} a`;
    }

    function getEstadoFiltros() {
        return {
            hoy:               document.getElementById('check-filtro-hoy')?.checked,
            nuevas:            document.getElementById('check-filtro-nuevas')?.checked,
            tema:              document.getElementById('check-filtro-tema')?.checked,
            rango:             document.getElementById('check-filtro-rango')?.checked,
            tipo:              document.getElementById('check-filtro-tipo')?.checked,
            dificultad:        document.getElementById('check-filtro-dificultad')?.checked,
            temaVal:           document.getElementById('filtro-tema-val')?.value || '',
            rangoVal:          document.getElementById('filtro-rango-val')?.value || '',
            tiposSeleccionados: [...document.querySelectorAll('#filtro-tipo-grid input:checked')].map(cb => cb.value.toLowerCase()),
            difsActivas:       ['1','2','3','4'].filter(n => document.getElementById(`check-dif-${n}`)?.checked)
        };
    }

    function _renderActiveFilterChips(filtros, modoEstudio) {
        const bar = document.getElementById('active-filters-bar');
        if (!bar) return;
        const chips = [];

        if (modoEstudio === 'montecarlo') {
            chips.push({ key: 'mode', label: 'Modo: Máx. Utilidad' });
        } else {
            if (filtros.hoy) chips.push({ key: 'hoy', label: 'Pendientes hoy' });
            if (filtros.nuevas) chips.push({ key: 'nuevas', label: 'Nunca repasadas' });
            if (filtros.tema && filtros.temaVal) chips.push({ key: 'tema', label: `Temas: ${filtros.temaVal}` });
            if (filtros.rango && filtros.rangoVal) chips.push({ key: 'rango', label: `Rango: ${filtros.rangoVal}` });
            if (filtros.tipo && filtros.tiposSeleccionados?.length) chips.push({ key: 'tipo', label: `Tipos (${filtros.tiposSeleccionados.length})` });
            if (filtros.dificultad && filtros.difsActivas?.length) chips.push({ key: 'dificultad', label: `FSRS (${filtros.difsActivas.length})` });
        }

        if (!chips.length) {
            bar.hidden = true;
            bar.innerHTML = '';
            return;
        }
        bar.hidden = false;
        bar.innerHTML = chips.map(c => `
            <span class="filter-chip">
                <span>${escapeHtml(c.label)}</span>
                <button type="button" data-action="quitarFiltro" data-key="${escapeHtml(c.key)}" title="Quitar filtro" aria-label="Quitar ${escapeHtml(c.label)}">
                    <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                </button>
            </span>`).join('');
    }

    function renderEstadoFiltros(filtros, totalTarjetas, isSecuencial) {
        const icon  = document.getElementById('filtros-icon');
        const count = document.getElementById('contador-filtro');
        const modalCount = document.getElementById('contador-filtro-modal');
        if (modalCount) modalCount.innerText = `${totalTarjetas} tarjetas`;

        const modoEstudio = State.get('modoEstudio') || 'aleatorio';
        const modeLabel = document.getElementById('label-modo-estudio');
        if (modeLabel) modeLabel.textContent = modoEstudio === 'anki' && isSecuencial ? 'Anki · Sec. puro' : MODO_LABELS[modoEstudio] || 'Aleatorio';

        _renderActiveFilterChips(filtros || {}, modoEstudio);

        if (!icon || !count) return;
        const hayFiltros = !!(filtros?.hoy || filtros?.nuevas || filtros?.tema ||
                           filtros?.rango || filtros?.tipo || filtros?.dificultad);

        icon.style.color = hayFiltros ? 'var(--status-green-text)' : 'var(--status-red-text)';
        count.innerText  = `${totalTarjetas} tarjetas`;

        const btnFiltros = document.getElementById('btn-filtros-dropdown');
        if (btnFiltros) {
            btnFiltros.style.borderColor = hayFiltros ? 'var(--status-green)' : '';
            btnFiltros.style.color       = hayFiltros ? 'var(--status-green-text)' : '';
        }

        const btnSeq = document.getElementById('btn-modo-secuencial');
        if (btnSeq) {
            btnSeq.style.color       = isSecuencial ? 'var(--status-green-text)' : 'var(--text-muted)';
            btnSeq.style.borderColor = isSecuencial ? 'var(--status-green)' : 'var(--border)';
        }
    }

    function renderTest(cont, tarjeta) {
        cont.replaceChildren();
        const lista = document.createElement('div');
        lista.className = 'card-test';
        lista.setAttribute('role', 'group');
        lista.setAttribute('aria-labelledby', 'concepto-titulo');
        const estado = document.createElement('div');
        estado.setAttribute('role', 'status');
        cont.append(lista, estado);
        let opciones;
        try { opciones = TestBank.shuffled(tarjeta, Parser.opcionesTest(tarjeta.Contenido)); }
        catch (e) { estado.textContent = 'Revisa la tarjeta. ' + e.message; return; }
        const letra = i => String.fromCharCode(65 + i);
        const formato = raw => Parser.cleanLatexToHtml(Parser.sanearLatex(raw.replace(/</g,'&lt;').replace(/>/g,'&gt;')));
        const filas = opciones.map((op, i) => {
            const fila = document.createElement('div');
            const boton = document.createElement('button');
            boton.type = 'button';
            boton.className = 'btn-modern btn-reveal card-test-option';
            const indice = document.createElement('strong');
            indice.textContent = letra(i);
            const texto = document.createElement('span');
            texto.innerHTML = formato(op.texto);
            boton.append(indice, texto);
            boton.addEventListener('click', () => responder(i));
            fila.append(boton);
            lista.append(fila);
            return { fila, boton };
        });
        const previa = StudyEngine.respuestaTest(tarjeta);
        if (previa !== undefined) responder(previa);
        function responder(elegida) {
            if (filas[elegida].boton.disabled) return;
            StudyEngine.marcarTestRespondido(tarjeta, elegida);
            const correcta = opciones.findIndex(op => op.correcta);
            if (previa === undefined) TestBank.record(tarjeta, elegida, elegida === correcta);
            estado.textContent = elegida === correcta ? 'Respuesta correcta.' : 'La respuesta correcta es ' + letra(correcta) + '.';
            filas.forEach(({ fila, boton }, i) => {
                boton.disabled = true;
                fila.classList.add('card-test-reviewed');
                const op = opciones[i];
                if (op.correcta || i === elegida) {
                    fila.classList.add(op.correcta ? 'is-correct' : 'is-wrong');
                    const marca = document.createElement('strong');
                    marca.textContent = op.correcta ? (i === elegida ? '✓ Tu respuesta' : '✓ Correcta') : '✕ Tu respuesta';
                    boton.append(marca);
                }
                if (op.explicacion) {
                    const nota = document.createElement('div');
                    nota.className = 'card-test-note';
                    const etiqueta = document.createElement('strong');
                    etiqueta.textContent = 'Explicación: ';
                    const detalle = document.createElement('span');
                    detalle.innerHTML = formato(op.explicacion);
                    nota.append(etiqueta, detalle);
                    fila.append(nota);
                }
            });
            if (previa === undefined && window.MathJax?.typesetPromise) {
                MathJax.startup.promise = MathJax.startup.promise.then(() =>
                    MathJax.typesetPromise(Array.from(lista.querySelectorAll('.card-test-note')))
                ).catch(err => Logger.error('MathJax', err));
            }
        }
    }

    function renderizarConceptoActual(tarjeta, modoLec, tiposConfig = {}) {
        if (!tarjeta) return;

        const tipo      = tarjeta.Apartado || 'Concepto';
        const esTest = tipo === 'Tipo Test';
        const colorTipo = tiposConfig[tipo]?.color || 'var(--accent)';
        const tit       = document.getElementById('concepto-titulo');

        if (tit) {
            tit.style.color = colorTipo;
            tit.innerHTML   = `<span style="font-size:0.6em;opacity:0.85;text-transform:uppercase;display:block;margin-bottom:5px;">${escapeHtml(tipo)}</span>${escapeHtml(tarjeta.Titulo || '')}`;
        }

        const cont = document.getElementById('concepto-contenido');
        if (esTest && cont) {
            if (tit && tarjeta.Titulo) tit.lastChild.textContent = (tarjeta.Titulo || '').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
            renderTest(cont, tarjeta);
        } else if (cont) {
            const rawHtml = typeof Parser !== 'undefined'
                ? Parser.sanearLatex(tarjeta.Contenido)
                : tarjeta.Contenido;
            cont.innerHTML = typeof window.sanitizeStudyHtml === 'function'
                ? window.sanitizeStudyHtml(rawHtml)
                : rawHtml;
        }

        const metaTema = document.getElementById('meta-tema');
        if (metaTema) metaTema.innerText = `Tema ${tarjeta.Tema ?? '-'}`;

        const fElem   = document.getElementById('meta-fecha');
        const hoyVal  = fechaValor(getFechaHoy());
        const proxVal = tarjeta.ProximoRepaso ? fechaValor(tarjeta.ProximoRepaso) : 0;

        if (fElem) fElem.classList.toggle('hidden', esTest);
        if (fElem && !esTest) {
            if (!tarjeta.UltimoRepaso && (!tarjeta.ProximoRepaso || tarjeta.fsrs_state === 'new')) {
                fElem.innerText   = 'Nueva';
                fElem.style.color = 'var(--status-blue-text)';
            } else if (proxVal && proxVal < hoyVal) {
                fElem.innerText   = 'Retraso: ' + formatDateForUI(tarjeta.ProximoRepaso);
                fElem.style.color = 'var(--status-red-text)';
            } else if (!proxVal || proxVal === hoyVal) {
                fElem.innerText   = 'Hoy';
                fElem.style.color = 'var(--status-yellow-text)';
            } else {
                fElem.innerText   = 'Adelanto: ' + formatDateForUI(tarjeta.ProximoRepaso);
                fElem.style.color = 'var(--text-muted)';
            }
        }

        const btnOcultar = document.getElementById('btn-ocultar');
        if (esTest || modoLec) {
            cont?.classList.remove('hidden');
            document.getElementById('controles-respuesta')?.classList.toggle('hidden', esTest);
            document.getElementById('area-revelar')?.classList.add('hidden');
            btnOcultar?.classList.add('hidden');
        } else {
            cont?.classList.add('hidden');
            document.getElementById('controles-respuesta')?.classList.add('hidden');
            document.getElementById('area-revelar')?.classList.remove('hidden');
            btnOcultar?.classList.add('hidden');
        }

        if (!esTest) renderBotonesDificultad(State.get('modoEstudio') || 'aleatorio', tarjeta);

        if (typeof MathJax !== 'undefined' && MathJax.typesetPromise) {
            const target = document.getElementById('study-card');
            if (target) {
                MathJax.startup = MathJax.startup || {};
                MathJax.startup.promise = (MathJax.startup.promise || Promise.resolve())
                    .then(() => {
                        MathJax.typesetClear?.([target]);
                        return MathJax.typesetPromise([target]);
                    })
                    .catch(err => {
                        if (typeof Logger !== 'undefined') Logger.error('Fallo en cola de renderizado MathJax:', err);
                    });
            }
        }
    }

    function renderControlesModoEstudio(isSecuencial) {
        const btnPrev      = document.getElementById('btn-prev');
        const btnNextText  = document.getElementById('btn-next-text');
        const nextShortcut = document.getElementById('next-shortcut');

        if (State.get('modoEstudio') === 'anki') {
            btnPrev?.classList.add('hidden');
            if (btnNextText) btnNextText.innerText = 'Siguiente';
            if (nextShortcut) nextShortcut.innerText = '[→]';
        } else if (isSecuencial) {
            btnPrev?.classList.remove('hidden');
            if (btnNextText)  btnNextText.innerText  = 'Siguiente';
            if (nextShortcut) nextShortcut.innerText = '[→]';
        } else {
            btnPrev?.classList.add('hidden');
            if (btnNextText)  btnNextText.innerText  = 'Siguiente (Random)';
            if (nextShortcut) nextShortcut.innerText = '[→]';
        }
    }

    function renderBotonesDificultad(modoEstudio, tarjeta = null) {
        if (tarjeta?.Apartado === 'Tipo Test') return;
        const esAnki = modoEstudio === 'anki';
        let config = esAnki
            ? [['1', 'Graduar', 'FSRS'], ['2', '10 min', 'Paso'], ['3', '6 min', 'Paso'], ['4', '1 min', 'Paso']]
            : [['1', 'Fácil', ''], ['2', 'Bien', ''], ['3', 'Difícil', ''], ['4', 'Mal', '']];

        if (!esAnki && tarjeta && typeof Scheduler !== 'undefined' && typeof Scheduler.previstaIntervalos === 'function') {
            try {
                const prevs = Scheduler.previstaIntervalos(tarjeta);
                config = config.map((row, idx) => {
                    if (idx === 3) return [row[0], row[1], 'Hoy'];
                    const dias = prevs[idx]?.intervalDias;
                    return [row[0], row[1], dias != null ? _formatInterval(dias) : ''];
                });
            } catch (_) { /* Fallback sin intervalos */ }
        }

        const ids = ['btn-procesarrepaso', 'btn-procesarrepaso-2', 'btn-procesarrepaso-3', 'btn-procesarrepaso-4'];
        ids.forEach((id, i) => {
            const el = document.getElementById(id);
            if (!el) return;
            const [num, lbl, intv] = config[i];
            el.innerHTML = `<span class="dif-key">${num}</span><span class="dif-label">${escapeHtml(lbl)}</span><span class="dif-interval">${escapeHtml(intv)}</span>`;
        });
    }

    return {
        getEstadoFiltros,
        renderEstadoFiltros,
        renderizarConceptoActual,
        renderControlesModoEstudio,
        renderBotonesDificultad,
    };
})();
