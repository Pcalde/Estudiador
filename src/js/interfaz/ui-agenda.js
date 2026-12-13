// ════════════════════════════════════════════════════════════════
// UI-AGENDA.JS — Fechas clave y eventos próximos
// ════════════════════════════════════════════════════════════════

const UIAgenda = (() => {

    function cerrarFechasModal() {
        document.getElementById('fechas-modal')?.classList.remove('visible');
    }

    function abrirFechasModal(bib, asigActual) {
        const sel = document.getElementById('fk-asig');
        if (sel) {
            sel.innerHTML = '';
            const allOpt     = document.createElement('option');
            allOpt.value     = '';
            allOpt.textContent = '— Todas las asignaturas —';
            sel.appendChild(allOpt);
            Object.keys(bib || {}).forEach(a => {
                const opt       = document.createElement('option');
                opt.value       = a;
                opt.textContent = a;
                sel.appendChild(opt);
            });
            if (asigActual) sel.value = asigActual;
        }
        document.getElementById('fechas-modal')?.classList.add('visible');
    }

    function renderFechasList(fechas) {
        const list     = document.getElementById('fechas-list-container');
        const emptyMsg = document.getElementById('fechas-empty-msg');
        if (!list || !emptyMsg) return;

        list.querySelectorAll('.fechas-item-row').forEach(el => el.remove());
        if (!fechas || fechas.length === 0) {
            emptyMsg.style.display = 'block';
            return;
        }
        emptyMsg.style.display = 'none';

        const fragment = document.createDocumentFragment();
        fechas.forEach((fc) => {
            const row = document.createElement('div');
            row.className = 'fechas-item-row';
            row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:8px;border-bottom:1px solid var(--border);gap:8px;';

            const safeFecha  = escapeHtml(formatDateForUI(fc.fecha));
            const safeNombre = escapeHtml(fc.nombre);
            const metaTipo   = (typeof TIPOS_EVENTO !== 'undefined' && TIPOS_EVENTO[fc.tipo]) ? TIPOS_EVENTO[fc.tipo] : null;
            const safeTipo   = escapeHtml(metaTipo?.label || fc.tipo);
            const colorTipo  = metaTipo?.color || 'var(--text-muted)';
            const asigTag    = fc.asig ? `<span style="font-size:0.78em;color:var(--text-muted);margin-left:6px;">(${escapeHtml(fc.asig)})</span>` : '';

            row.innerHTML = `
                <div style="min-width:0;flex:1;">
                    <strong>${safeFecha}</strong> - ${safeNombre}${asigTag}
                    <span style="font-size:0.78em;color:${colorTipo};border:1px solid ${colorTipo};padding:1px 5px;border-radius:4px;margin-left:6px;">${safeTipo}</span>
                </div>
                <button type="button" class="btn-icon" data-action="eliminarFechaClave" data-id="${escapeHtml(String(fc.id))}" title="Eliminar evento" aria-label="Eliminar evento" style="color:var(--status-red-text);background:transparent;border:none;cursor:pointer;">
                    <i class="fa-solid fa-trash" aria-hidden="true"></i>
                </button>`;
            fragment.appendChild(row);
        });
        list.appendChild(fragment);
    }

    function renderUpcomingEvents(fechas) {
        const section   = document.getElementById('upcoming-events-section');
        const container = document.getElementById('upcoming-events-list');
        if (!container) return;

        container.innerHTML = '';
        const hoyTs = parseDateSafe(new Date()).getTime();

        let futuros = (fechas || []).filter(fc => {
            const fv = parseDateSafe(fc.fecha);
            return fv && fv.getTime() >= hoyTs;
        });
        futuros.sort((a, b) => parseDateSafe(a.fecha).getTime() - parseDateSafe(b.fecha).getTime());

        if (section) section.style.display = futuros.length ? 'block' : 'none';
        if (futuros.length === 0) return;

        futuros.slice(0, 5).forEach(ev => {
            const el = document.createElement('li');
            el.style.cssText = 'display:flex;align-items:center;margin-bottom:8px;gap:10px;';

            let iconHtml = '<i class="fa-solid fa-calendar-day" style="color:var(--accent-text);" aria-hidden="true"></i>';
            if (ev.tipo === 'examen' || ev.tipo === 'prueba') iconHtml = '<i class="fa-solid fa-file-lines" style="color:var(--status-red-text);" aria-hidden="true"></i>';
            if (ev.tipo === 'entrega') iconHtml = '<i class="fa-solid fa-list-check" style="color:var(--status-green-text);" aria-hidden="true"></i>';

            const safeNombre = escapeHtml(String(ev.nombre || ''));
            const fechaUI    = escapeHtml(formatDateForUI(ev.fecha));
            const diasFaltantes = diffDiasCalendario(new Date(), ev.fecha);

            let badgeHtml = '';
            if      (diasFaltantes === 0) badgeHtml = `<span style="background:var(--status-red);padding:2px 6px;border-radius:4px;font-size:0.8em;color:var(--on-status-red);">HOY</span>`;
            else if (diasFaltantes === 1) badgeHtml = `<span style="background:var(--status-yellow);padding:2px 6px;border-radius:4px;font-size:0.8em;color:var(--on-status-yellow);">Mañana</span>`;
            else                          badgeHtml = `<span style="background:var(--status-blue);padding:2px 6px;border-radius:4px;font-size:0.8em;color:var(--on-status-blue);">Faltan ${escapeHtml(String(diasFaltantes))}d</span>`;

            el.innerHTML = `
                <div style="font-size:1.1em;flex-shrink:0;">${iconHtml}</div>
                <div style="flex:1;min-width:0;">
                    <div style="font-weight:bold;color:var(--text-main);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${safeNombre}</div>
                    <div style="font-size:0.82em;color:var(--text-muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span>${fechaUI}</span> ${badgeHtml}</div>
                </div>`;
            container.appendChild(el);
        });
    }

    return {
        cerrarFechasModal,
        abrirFechasModal,
        renderFechasList,
        renderUpcomingEvents,
    };
})();
