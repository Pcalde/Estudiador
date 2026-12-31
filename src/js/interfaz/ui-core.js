// ════════════════════════════════════════════════════════════════
// UI-CORE.JS — Funciones base de UI: visibilidad, sesión, chat
// Cargado antes de: todos los demás ui-*.js
// ════════════════════════════════════════════════════════════════

const UICore = (() => {

    function sanitizeStudyHtml(raw) {
        if (typeof Parser !== 'undefined' && typeof Parser.sanitizeHtmlFragment === 'function') {
            return Parser.sanitizeHtmlFragment(String(raw ?? ''));
        }
        const div = document.createElement('div');
        div.innerHTML = String(raw ?? '');
        div.querySelectorAll('script, style, iframe, object, embed, link, meta').forEach(n => n.remove());
        div.querySelectorAll('*').forEach(el => {
            [...el.attributes].forEach(attr => {
                if (/^on/i.test(attr.name) || /^\s*javascript:/i.test(attr.value)) {
                    el.removeAttribute(attr.name);
                }
            });
        });
        return div.innerHTML;
    }
    window.sanitizeStudyHtml = sanitizeStudyHtml;

    function ocultarTodo() {
        ['welcome-screen', 'study-card', 'editor-card', 'import-card', 'json-editor-card'].forEach(id => {
            document.getElementById(id)?.classList.add('hidden');
        });
    }

    function updateWelcomeScreen() {
        const bib = State.get('biblioteca') || {};
        const last = Perfil?.local?.getItem?.('estudiador_asig_actual');
        const continueBtn = document.getElementById('btn-welcome-continue');
        const continueLbl = document.getElementById('welcome-continue-label');
        const subtitle = document.getElementById('welcome-subtitle');
        const validLast = last && Object.hasOwn(bib, last) ? last : Object.keys(bib)[0];
        if (continueBtn) {
            if (validLast) {
                continueBtn.classList.remove('hidden');
                if (continueLbl) continueLbl.textContent = `Continuar: ${validLast}`;
                continueBtn.dataset.asignatura = validLast;
                if (subtitle) subtitle.textContent = 'Retoma tu última asignatura o crea una nueva para empezar.';
            } else {
                continueBtn.classList.add('hidden');
                if (subtitle) subtitle.textContent = 'Crea una asignatura o importa tus apuntes para empezar a estudiar.';
            }
        }
    }

    function revelar() {
        if (State.get('conceptoActual')?.Apartado === 'Tipo Test') return;
        document.getElementById('area-revelar')?.classList.add('hidden');
        document.getElementById('concepto-contenido')?.classList.remove('hidden');
        document.getElementById('controles-respuesta')?.classList.remove('hidden');
        document.getElementById('btn-ocultar')?.classList.remove('hidden');
    }

    function ocultarRespuesta() {
        if (State.get('conceptoActual')?.Apartado === 'Tipo Test') return;
        document.getElementById('concepto-contenido')?.classList.add('hidden');
        document.getElementById('controles-respuesta')?.classList.add('hidden');
        document.getElementById('btn-ocultar')?.classList.add('hidden');
        document.getElementById('area-revelar')?.classList.remove('hidden');
        const mainContent = document.getElementById('main-content');
        if (mainContent) mainContent.scrollTop = 0;
    }

    function renderTarjetaVacia(estado = 'auto') {
        const asigActual = State.get('nombreAsignaturaActual');
        const bib = State.get('biblioteca') || {};
        const totalAsig = (asigActual && Array.isArray(bib[asigActual])) ? bib[asigActual].length : 0;

        let resolved = estado;
        if (resolved === 'auto') {
            if (!asigActual || !bib[asigActual]) resolved = 'no-subject';
            else if (totalAsig === 0) resolved = 'empty-subject';
            else resolved = 'no-filter-matches';
        }

        const tit = document.getElementById('concepto-titulo');
        const cont = document.getElementById('concepto-contenido');
        const metaTema = document.getElementById('meta-tema');
        const metaFecha = document.getElementById('meta-fecha');
        if (metaTema) metaTema.innerText = asigActual || '-';
        if (metaFecha) {
            metaFecha.classList.remove('hidden');
            metaFecha.innerText = resolved === 'session-complete' ? 'Completado' : '-';
            metaFecha.style.color = resolved === 'session-complete' ? 'var(--status-green-text)' : 'var(--text-muted)';
        }

        document.getElementById('area-revelar')?.classList.add('hidden');
        document.getElementById('controles-respuesta')?.classList.add('hidden');
        document.getElementById('btn-ocultar')?.classList.add('hidden');

        if (resolved === 'no-subject') {
            if (tit) { tit.className = ''; tit.style.color = ''; tit.innerText = 'Selecciona una asignatura'; }
            if (cont) {
                cont.innerHTML = `
                    <div class="empty-study-state">
                        <div class="empty-study-icon"><i class="fa-solid fa-book-open" aria-hidden="true"></i></div>
                        <p>Elige una asignatura en el menú lateral o crea una nueva para comenzar.</p>
                        <div class="empty-study-actions">
                            <button type="button" class="btn-modern btn-next" onclick="gestionarNuevaAsignatura()"><i class="fa-solid fa-folder-plus" aria-hidden="true"></i> Nueva asignatura</button>
                        </div>
                    </div>`;
                cont.classList.remove('hidden');
            }
            return;
        }

        if (resolved === 'empty-subject') {
            if (tit) { tit.className = ''; tit.style.color = ''; tit.innerText = 'Asignatura sin tarjetas'; }
            if (cont) {
                cont.innerHTML = `
                    <div class="empty-study-state">
                        <div class="empty-study-icon"><i class="fa-solid fa-layer-group" aria-hidden="true"></i></div>
                        <p><strong>${escapeHtml(asigActual)}</strong> todavía no tiene tarjetas. Crea la primera o pega tus apuntes.</p>
                        <div class="empty-study-actions">
                            <button type="button" class="btn-modern btn-next" onclick="abrirNuevaTarjeta()"><i class="fa-solid fa-plus" aria-hidden="true"></i> Nueva tarjeta</button>
                            <button type="button" class="btn-modern btn-reveal" onclick="modoImportar()"><i class="fa-regular fa-paste" aria-hidden="true"></i> Pegar apuntes</button>
                        </div>
                    </div>`;
                cont.classList.remove('hidden');
            }
            return;
        }

        if (resolved === 'session-complete') {
            if (tit) { tit.className = ''; tit.style.color = 'var(--status-green-text)'; tit.innerText = 'Sesión completada'; }
            if (cont) {
                cont.innerHTML = `
                    <div class="empty-study-state">
                        <div class="empty-study-icon"><i class="fa-solid fa-circle-check" aria-hidden="true"></i></div>
                        <p>Has terminado todas las tarjetas pendientes de esta cola en <strong>${escapeHtml(asigActual)}</strong>.</p>
                        <div class="empty-study-actions">
                            <button type="button" class="btn-modern btn-next" onclick="limpiarFiltros()"><i class="fa-solid fa-rotate" aria-hidden="true"></i> Repasar toda la asignatura</button>
                            <button type="button" class="btn-modern btn-reveal" onclick="abrirExamen()"><i class="fa-solid fa-skull-crossbones" aria-hidden="true"></i> Modo Examen</button>
                        </div>
                    </div>`;
                cont.classList.remove('hidden');
            }
            return;
        }

        if (tit) { tit.className = ''; tit.style.color = ''; tit.innerText = 'Sin coincidencias'; }
        if (cont) {
            cont.innerHTML = `
                <div class="empty-study-state">
                    <div class="empty-study-icon"><i class="fa-solid fa-filter-circle-xmark" aria-hidden="true"></i></div>
                    <p>No hay tarjetas en <strong>${escapeHtml(asigActual)}</strong> que cumplan los filtros activos.</p>
                    <div class="empty-study-actions">
                        <button type="button" class="btn-modern btn-next" onclick="limpiarFiltros()"><i class="fa-solid fa-eraser" aria-hidden="true"></i> Limpiar filtros</button>
                        <button type="button" class="btn-modern btn-reveal" onclick="abrirModalFiltros()"><i class="fa-solid fa-sliders" aria-hidden="true"></i> Ajustar filtros</button>
                    </div>
                </div>`;
            cont.classList.remove('hidden');
        }
    }

    function toggleDashboardVisibility(isVisible) {
        const col = document.getElementById('dashboard-col');
        if (col) col.classList.toggle('hidden', !isVisible);
    }

    function agregarMensajeChat(role, text) {
        const container = document.getElementById('chat-messages');
        if (!container) return;
        const div = document.createElement('div');
        div.className = `chat-msg ${role}`;
        let html = escapeHtml(text).replace(/\n/g, '<br>');
        html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        div.innerHTML = html;
        container.appendChild(div);
        container.scrollTop = container.scrollHeight;
        if (typeof MathJax !== 'undefined') MathJax.typesetPromise([div]).catch(() => null);
    }

    function showResumenSesion(sesion, deudaAhora) {
        const tarjetas   = Number(sesion.tarjetas) || 0;
        const pctFacil   = tarjetas > 0 ? Math.round((Number(sesion.faciles) / tarjetas) * 100) : 0;
        const deltaDeuda = Number(sesion.deudaInicial) - Number(deudaAhora);

        const elTarjetas = document.getElementById('rsm-tarjetas');
        const elFacil    = document.getElementById('rsm-facilidad');
        const deudaEl    = document.getElementById('rsm-deuda');

        if (elTarjetas) elTarjetas.innerText = String(tarjetas);
        if (elFacil)    elFacil.innerText    = tarjetas > 0 ? String(pctFacil) + '%' : '-';

        if (deudaEl) {
            if (deltaDeuda > 0) {
                deudaEl.innerText   = '-' + String(deltaDeuda);
                deudaEl.style.color = 'var(--status-green-text)';
            } else if (deltaDeuda < 0) {
                deudaEl.innerText   = '+' + String(Math.abs(deltaDeuda));
                deudaEl.style.color = 'var(--status-red-text)';
            } else {
                deudaEl.innerText   = '=';
                deudaEl.style.color = 'var(--text-muted)';
            }
        }

        let breakdownHtml = '';
        if (tarjetas > 0) {
            const parts = [];
            const f = Number(sesion.faciles)   || 0;
            const d = Number(sesion.dificiles) || 0;
            const c = Number(sesion.criticas)  || 0;
            const b = Math.max(0, tarjetas - f - d - c);
            if (f > 0) parts.push(`<span style="color:var(--status-blue-text)"><i class="fa-solid fa-circle" aria-hidden="true"></i></span> Fáciles: <strong>${f}</strong>`);
            if (b > 0) parts.push(`<span style="color:var(--status-green-text)"><i class="fa-solid fa-circle" aria-hidden="true"></i></span> Bien: <strong>${b}</strong>`);
            if (d > 0) parts.push(`<span style="color:var(--status-yellow-text)"><i class="fa-solid fa-circle" aria-hidden="true"></i></span> Difíciles: <strong>${d}</strong>`);
            if (c > 0) parts.push(`<span style="color:var(--status-red-text)"><i class="fa-solid fa-circle" aria-hidden="true"></i></span> Críticas: <strong>${c}</strong>`);
            breakdownHtml = parts.join(' &nbsp;·&nbsp; ');
        }
        const bkEl = document.getElementById('rsm-breakdown');
        if (bkEl) bkEl.innerHTML = breakdownHtml;

        const mensajes = [
            [0,        'Pomodoro completado. ¡Descansa!'],
            [5,        'Sesión ligera. Cada tarjeta cuenta.'],
            [15,       'Buena sesión. ¡Sigue el ritmo!'],
            [30,       'Sesión intensa. Mereces el descanso.'],
            [Infinity, '¡Excelente ritmo! Sesión muy productiva.']
        ];
        const msg = mensajes.find(([limit]) => tarjetas <= limit);
        const msgEl = document.getElementById('rsm-mensaje');
        if (msgEl && msg) msgEl.innerText = msg[1];

        const modal = document.getElementById('resumen-sesion-modal');
        if (modal) modal.classList.add('visible');
    }

    function cerrarResumenSesion() {
        document.getElementById('resumen-sesion-modal')?.classList.remove('visible');
    }

    async function renderizarMatematicas(nodo) {
        if (!nodo) return;
        if (typeof MathJax !== 'undefined' && typeof MathJax.typesetPromise === 'function') {
            try {
                if (typeof MathJax.typesetClear === 'function') {
                    MathJax.typesetClear([nodo]);
                }
                await MathJax.typesetPromise([nodo]);
            } catch (err) {
                if (typeof Logger !== 'undefined') Logger.warn('UI MathJax Render Error:', err);
            }
        }
    }

    return {
        sanitizeStudyHtml,
        ocultarTodo,
        updateWelcomeScreen,
        revelar,
        ocultarRespuesta,
        renderTarjetaVacia,
        toggleDashboardVisibility,
        agregarMensajeChat,
        showResumenSesion,
        cerrarResumenSesion,
        renderizarMatematicas,
    };
})();
