// ════════════════════════════════════════════════════════════════
// UI-POMO.JS — Widgets del Pomodoro: timer, tareas, finish time
// ════════════════════════════════════════════════════════════════

const UIPomo = (() => {
    // Conserva <svg class="pomo-control-icon"> para tests/themes-browser.js
    const iconoControl = (pausado, doble = false) => {
        const path = pausado
            ? 'M5 3h5v18H5zM14 3h5v18h-5z'
            : (doble ? 'M2 4l10 8L2 20zM12 4l10 8-10 8z' : 'M6 3l15 9-15 9z');
        return `<svg class="pomo-control-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
    };

    function updateTimerDisplay(segsLeft, mode) {
        const m       = Math.floor(segsLeft / 60).toString().padStart(2, '0');
        const s       = (segsLeft % 60).toString().padStart(2, '0');
        const timeStr = `${m}:${s}`;

        const bigTimer  = document.getElementById('timer-display');
        const miniTimer = document.getElementById('mini-timer-display');
        if (bigTimer)  bigTimer.innerText  = timeStr;
        if (miniTimer) miniTimer.innerText = timeStr;

        document.title = `${timeStr} - ${mode === 'work' ? 'Work' : 'Break'}`;
    }

    function updateFinishTime(remainingPomos, horaStr, tiempoStr) {
        const emptyMsg      = document.getElementById('pomo-empty-msg');
        const statusContent = document.getElementById('pomo-status-content');
        const remainCount   = document.getElementById('pomo-remain-count');
        const tiempoEl      = document.getElementById('pomo-remain-time');
        const etaValue      = document.getElementById('pomo-eta-value');
        const faltan        = Number(remainingPomos) || 0;

        if (faltan <= 0) {
            if (emptyMsg)      emptyMsg.style.display      = 'block';
            if (statusContent) statusContent.style.display = 'none';
        } else {
            if (emptyMsg)      emptyMsg.style.display      = 'none';
            if (statusContent) statusContent.style.display = 'block';
            if (remainCount)   remainCount.innerHTML       = `${faltan} <i class="fa-solid fa-stopwatch" aria-hidden="true"></i>`;
            if (tiempoEl)      tiempoEl.textContent        = tiempoStr || '--';
            if (etaValue)      etaValue.textContent        = horaStr   || '--:--';
        }
    }

    function renderContextoPomodoro(tarea, asignatura) {
        const taskLabel = tarea ? (tarea.title || String(tarea.text || '').replace(/\s*\[[^\]]+\]$/, '')) : null;
        const txt = taskLabel ? `${taskLabel} · ${asignatura}` : (asignatura || 'General');
        const miniEl = document.getElementById('mini-context-label');
        if (miniEl) miniEl.textContent = `Destino: ${txt}`;
        const modalEl = document.getElementById('pomo-active-context');
        if (modalEl) modalEl.innerHTML = `Destino actual: <strong>${escapeHtml(txt)}</strong>`;
    }

    function renderPomoModo(modo) {
        const colors = { work: 'var(--pomo-work)', short: 'var(--pomo-short)', long: 'var(--pomo-long)' };
        const labels = { work: 'POMODORO', short: 'DESCANSO CORTO', long: 'DESCANSO LARGO' };
        const activeColor = colors[modo] || colors.work;

        const bigBtn = document.getElementById('btn-pomo-action');
        if (bigBtn) {
            bigBtn.style.color       = activeColor;
            bigBtn.style.borderColor = activeColor;
            bigBtn.innerHTML         = iconoControl(false, false);
        }

        document.querySelectorAll('.pomo-btn-mode').forEach(btn => btn.classList.remove('active'));
        document.getElementById('btn-mode-' + modo)?.classList.add('active');

        const miniWidget = document.getElementById('mini-pomo-widget');
        const miniLabel  = document.getElementById('mini-mode-label');
        const miniBtn    = document.getElementById('mini-btn-toggle');
        const pomoIcon   = document.querySelector('#btn-abrirmodalpomodoro .pomo-control-icon');

        if (miniWidget) miniWidget.style.borderTopColor = activeColor;
        if (miniLabel)  { miniLabel.innerText = labels[modo] || ''; miniLabel.style.color = activeColor; }
        if (miniBtn)    { miniBtn.style.color = activeColor; miniBtn.innerHTML = iconoControl(false); }
        if (pomoIcon)   { pomoIcon.style.color = activeColor; pomoIcon.style.transition = 'color 0.3s ease'; }
    }

    function renderTimerEstado(isRunning) {
        const bigBtn  = document.getElementById('btn-pomo-action');
        const miniBtn = document.getElementById('mini-btn-toggle');
        if (bigBtn)  {
            bigBtn.innerHTML = iconoControl(isRunning, false);
            bigBtn.setAttribute('aria-label', isRunning ? 'Pausar temporizador' : 'Iniciar o reanudar temporizador');
        }
        if (miniBtn) {
            miniBtn.innerHTML = iconoControl(isRunning, false);
            miniBtn.setAttribute('aria-label', isRunning ? 'Pausar temporizador' : 'Iniciar o reanudar temporizador');
        }
    }

    function renderCycleInfo(ciclos, ciclosMax, modo) {
        const el = document.getElementById('mini-cycle-info');
        if (!el) return;
        const faltan = ciclosMax - (ciclos % ciclosMax);
        if (modo !== 'work') {
            el.innerHTML   = 'En descanso';
            el.style.color = 'var(--text-muted)';
        } else if (faltan === 1) {
            el.innerHTML   = 'Siguiente: <strong>LARGO</strong>';
            el.style.color = 'var(--accent-text)';
        } else {
            el.innerHTML   = `Largo en: <strong>${faltan}</strong> pomos`;
            el.style.color = 'var(--text-subtle)';
        }
    }

    function renderTaskForm(visible, taskData = null, opts = {}) {
        const trigger = document.getElementById('add-task-trigger');
        const panel   = document.getElementById('task-form-panel');
        if (!trigger || !panel) return;

        if (!visible) {
            trigger.classList.remove('hidden');
            panel.classList.add('hidden');
            return;
        }

        trigger.classList.add('hidden');
        panel.classList.remove('hidden');

        const inputTitle = document.getElementById('new-task-title');
        const inputEst   = document.getElementById('new-task-est');
        const projSelect = document.getElementById('new-task-project');
        const subjSelect = document.getElementById('new-task-subject');

        if (subjSelect) {
            const bib = opts.biblioteca || State.get('biblioteca') || {};
            subjSelect.innerHTML = '<option value="">Automática / Actual</option>';
            Object.keys(bib).forEach(a => {
                const o = document.createElement('option');
                o.value = a;
                o.textContent = a;
                subjSelect.appendChild(o);
            });
        }

        if (taskData) {
            let rawText = taskData.title || taskData.text || taskData.name || '';
            const matchTag = rawText.match(/\[([^\]]+)\]$/);
            if (matchTag) rawText = rawText.replace(/\[([^\]]+)\]$/, '').trim();
            if (inputTitle) inputTitle.value = rawText;
            if (inputEst)   inputEst.value   = taskData.est || 1;
            if (projSelect) {
                if (taskData.projectId && [...projSelect.options].some(o => o.value === taskData.projectId)) {
                    projSelect.value = taskData.projectId;
                } else if (matchTag) {
                    const tagName = matchTag[1].split(':')[0].trim();
                    const found = [...projSelect.options].find(o => o.textContent.startsWith(tagName));
                    projSelect.value = found ? found.value : '';
                } else {
                    projSelect.value = '';
                }
            }
            if (subjSelect) subjSelect.value = taskData.asignatura || '';
        } else {
            if (inputTitle) inputTitle.value = '';
            if (inputEst)   inputEst.value   = 1;
            if (projSelect) projSelect.value = opts.presetProjectId || '';
            if (subjSelect) subjSelect.value = '';
        }

        if (inputTitle) inputTitle.focus();
    }

    function renderMiniWidget(pomosRestantes, horaFin) {
        const miniCount = document.getElementById('mini-pomo-count');
        const miniTime  = document.getElementById('mini-finish-time');

        if (miniCount) {
            miniCount.innerHTML = pomosRestantes > 0
                ? `${pomosRestantes} <i class="fa-solid fa-stopwatch" aria-hidden="true"></i>`
                : '';
        }
        if (!miniTime) return;

        if (pomosRestantes > 0 && horaFin && horaFin !== 'ERROR') {
            miniTime.innerHTML = `
                <div style="display:flex;align-items:center;gap:4px;background:color-mix(in srgb, var(--text-main) 5%, transparent);padding:2px 6px;border-radius:12px;">
                    <div class="pomo-eta-badge-icon" style="width:16px;height:16px;border-radius:4px;">
                        <i class="fa-solid fa-plane-arrival" style="font-size:10px;" aria-hidden="true"></i>
                    </div>
                    <span style="color:var(--accent-text);font-weight:bold;">${escapeHtml(horaFin)}</span>
                </div>`;
        } else {
            miniTime.innerHTML = '';
        }
    }

    function actualizarDesplegableMini(lista) {
        const select = document.getElementById('mini-task-select');
        if (!select) return;

        const currentActive = lista.findIndex(t => t && t.active && !t.done);
        select.innerHTML    = '<option value="-1">-- Sin tarea activa --</option>';

        lista.forEach((t, index) => {
            if (!t || t.done) return;
            const label = t.title || t.text || t.name || 'Sin título';
            const opt   = document.createElement('option');
            opt.value   = index;
            opt.text    = label.length > 40 ? label.substring(0, 38) + '...' : label;
            if (t.active) {
                opt.selected             = true;
                select.style.borderColor = 'var(--accent)';
                select.style.color       = 'var(--text-main)';
            }
            select.appendChild(opt);
        });

        if (currentActive === -1) {
            select.style.borderColor = 'var(--border)';
            select.style.color       = 'var(--text-muted)';
            select.value             = '-1';
        }
    }

    function renderTasks(tasks, opts = {}) {
        try {
            const list = document.getElementById('task-list');
            if (!list) return;

            const callbacks = opts;
            const filterStatus  = opts.filterStatus || 'pending';
            const filterProject = opts.filterProject || '';
            const projects      = opts.projects || [];

            list.innerHTML = '';
            const indexed = (tasks || []).map((t, i) => ({ t, i })).filter(({ t }) => !!t);
            const filtered = indexed.filter(({ t }) => {
                if (filterStatus === 'pending' && t.done) return false;
                if (filterStatus === 'done' && !t.done) return false;
                if (filterProject) {
                    const matchId = t.projectId === filterProject;
                    const projObj = projects.find(p => typeof p === 'object' && p.id === filterProject);
                    const matchLegacy = projObj && (t.text || '').includes(`[${projObj.nombre}`);
                    if (!matchId && !matchLegacy) return false;
                }
                return true;
            });

            if (filtered.length === 0) {
                const msg = indexed.length === 0
                    ? 'Sin tareas aún. Crea la primera abajo.'
                    : 'No hay tareas en este filtro.';
                list.innerHTML = `<li style="text-align:center;color:var(--text-muted);padding:12px;font-size:0.88em;">${msg}</li>`;
                return;
            }

            const fragment = document.createDocumentFragment();

            filtered.forEach(({ t, i }) => {
                const projObj = t.projectId
                    ? projects.find(p => typeof p === 'object' && p.id === t.projectId)
                    : null;

                let colorTema = projObj?.color || 'var(--text-muted)';
                if (!projObj?.color) {
                    if (t.asignatura && typeof window.getColorAsignatura === 'function') {
                        colorTema = window.getColorAsignatura(t.asignatura);
                    } else {
                        const match = String(t.text || '').match(/\[(.*?)\]/);
                        if (match) {
                            let rawTag = match[1].replace(/#/g, '').trim();
                            if (rawTag.includes(':')) rawTag = rawTag.split(':').pop().trim();
                            if (typeof window.getColorAsignatura === 'function') colorTema = window.getColorAsignatura(rawTag);
                        }
                    }
                }

                const li = document.createElement('li');
                li.style.setProperty('--task-color', colorTema);
                li.className = `task-item ${t.active ? 'active-task' : ''} ${t.done ? 'done' : ''}`;

                const displayTitle = t.title
                    || String(t.text || t.name || 'Sin título').replace(/\s*\[[^\]]+\]$/, '')
                    || 'Sin título';
                const safeText = escapeHtml(displayTitle);
                const comp     = Number(t.completed) || 0;
                const est      = Number(t.est)       || 1;

                const badges = [];
                if (projObj?.nombre) badges.push(`<span class="task-badge"><i class="fa-solid fa-diagram-project" aria-hidden="true"></i> ${escapeHtml(projObj.nombre)}</span>`);
                const asigBadge = t.asignatura || projObj?.asignatura;
                if (asigBadge) badges.push(`<span class="task-badge">${escapeHtml(asigBadge)}</span>`);

                li.innerHTML = `
                    <div style="flex-grow:1;display:flex;flex-direction:column;min-width:0;pointer-events:none;">
                        <span style="color:${t.done ? 'var(--text-muted)' : 'var(--text-main)'};font-weight:500;overflow-wrap:anywhere;">${safeText}</span>
                        ${badges.length ? `<div class="task-item-badges">${badges.join('')}</div>` : ''}
                        <div style="width:100%;height:4px;background:color-mix(in srgb, var(--text-main) 10%, transparent);margin-top:6px;border-radius:2px;overflow:hidden;">
                            <div style="height:100%;background:${colorTema};width:${Math.min(100, (comp / est) * 100)}%;transition:width 0.3s;"></div>
                        </div>
                    </div>
                    <div style="display:flex;flex-direction:column;align-items:flex-end;margin-left:12px;z-index:2;flex-shrink:0;">
                        <span style="color:${colorTema};font-weight:bold;font-size:0.9em;">${comp}/${est}</span>
                        <div class="task-actions-row">
                            <button type="button" data-action="editTask" data-idx="${i}" title="Editar tarea" aria-label="Editar tarea"><i class="fa-regular fa-pen-to-square" aria-hidden="true"></i></button>
                            <button type="button" data-action="toggleDone" data-idx="${i}" title="${t.done ? 'Marcar pendiente' : 'Completar tarea'}" aria-label="Completar tarea" style="color:${t.done ? 'var(--status-green-text)' : 'var(--text-muted)'};"><i class="fa-solid fa-check" aria-hidden="true"></i></button>
                            <button type="button" data-action="deleteTask" data-idx="${i}" title="Eliminar tarea" aria-label="Eliminar tarea" style="color:var(--status-red-text);"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>
                        </div>
                    </div>`;

                li.onclick = (e) => {
                    const btn = e.target.closest('button');
                    if (btn) {
                        e.stopPropagation();
                        const action = btn.dataset.action;
                        if      (action === 'deleteTask' && callbacks.onDelete)     callbacks.onDelete(i);
                        else if (action === 'toggleDone' && callbacks.onToggleDone) callbacks.onToggleDone(i);
                        else if (action === 'editTask'   && callbacks.onEdit)       callbacks.onEdit(i);
                    } else {
                        if (callbacks.onToggleActive) callbacks.onToggleActive(i);
                    }
                };

                fragment.appendChild(li);
            });

            list.appendChild(fragment);
        } catch (error) {
            Logger.error('UIPomo.renderTasks:', error);
        }
    }

    return {
        updateTimerDisplay,
        updateFinishTime,
        renderContextoPomodoro,
        renderPomoModo,
        renderTimerEstado,
        renderCycleInfo,
        renderTaskForm,
        renderMiniWidget,
        actualizarDesplegableMini,
        renderTasks,
    };
})();
