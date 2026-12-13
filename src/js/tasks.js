// ════════════════════════════════════════════════════════════════
// TASKS.JS — Gestión de tareas del Pomodoro
// Responsabilidad única: CRUD de tareas, filtros y renderizado de la lista.
// Se comunica con timer.js vía EventBus.
// ════════════════════════════════════════════════════════════════

const Tasks = (() => {
    let _filterStatus  = 'pending'; // 'pending' | 'all' | 'done'
    let _filterProject = '';

    function _nuevoTaskId() {
        return typeof crypto !== 'undefined' && crypto.randomUUID
            ? 'task_' + crypto.randomUUID()
            : 'task_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    }

    function _bindFilterControls() {
        const bar = document.querySelector('.task-filter-bar');
        if (!bar || bar.dataset.bound) return;
        bar.dataset.bound = '1';

        bar.querySelectorAll('.task-filter-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                _filterStatus = btn.dataset.taskFilter || 'pending';
                bar.querySelectorAll('.task-filter-pill').forEach(b => b.classList.toggle('active', b === btn));
                render();
            });
        });

        const sel = document.getElementById('task-filter-project');
        sel?.addEventListener('change', () => {
            _filterProject = sel.value;
            render();
        });
    }

    function setFilterProject(projectId) {
        _filterProject = projectId || '';
        const sel = document.getElementById('task-filter-project');
        if (sel) sel.value = _filterProject;
        render();
    }

    // ── Formulario ────────────────────────────────────────────────

    function mostrarFormulario(editIdx = -1, presetProjectId = '') {
        State.set('editingTaskIndex', editIdx);
        const list = State.get('taskList') || [];
        const taskData = editIdx >= 0 ? list[editIdx] : null;
        UI.renderTaskForm(true, taskData, {
            projects: State.get('projects') || [],
            biblioteca: State.get('biblioteca') || {},
            presetProjectId
        });
    }

    function ocultarFormulario() {
        State.set('editingTaskIndex', -1);
        UI.renderTaskForm(false);
    }

    function ajustarPomo(delta) {
        const inp = document.getElementById('new-task-est');
        if (!inp) return;
        inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) + delta);
    }

    // ── CRUD ──────────────────────────────────────────────────────

    function guardarNueva() {
        const titulo    = document.getElementById('new-task-title')?.value.trim();
        const est       = Math.max(1, parseInt(document.getElementById('new-task-est')?.value, 10) || 1);
        const projVal   = document.getElementById('new-task-project')?.value.trim() || '';
        const subjVal   = document.getElementById('new-task-subject')?.value.trim() || '';

        if (!titulo) return;

        const projects = State.get('projects') || [];
        const projObj  = projects.find(p => typeof p === 'object' && (p.id === projVal || p.nombre === projVal));
        const projectId  = projObj?.id || '';
        const proyectoNombre = projObj?.nombre || projVal;
        const asignatura = subjVal || projObj?.asignatura || '';

        const tag      = proyectoNombre ? `[${proyectoNombre}${asignatura ? ' : ' + asignatura : ''}]` : (asignatura ? `[${asignatura}]` : '');
        const taskText = tag ? `${titulo} ${tag}` : titulo;

        const list    = State.get('taskList') || [];
        const editIdx = State.get('editingTaskIndex');

        if (editIdx >= 0 && editIdx < list.length) {
            list[editIdx] = {
                ...list[editIdx],
                id: list[editIdx].id || _nuevoTaskId(),
                title: titulo,
                text: taskText,
                projectId,
                asignatura,
                est
            };
        } else {
            list.push({
                id:        _nuevoTaskId(),
                title:     titulo,
                text:      taskText,
                projectId,
                asignatura,
                est,
                completed: 0,
                active:    false,
                done:      false
            });
        }

        State.set('taskList', list);
        _persistir();
        render();
        if (typeof actualizarListaProyectos === 'function') actualizarListaProyectos();
        ocultarFormulario();
    }

    function toggleActiva(idx) {
        const list = State.get('taskList') || [];
        if (!list[idx]) return;
        if (list[idx].done) list[idx].done = false;
        const prevIdx = list.findIndex(t => t.active);

        if (prevIdx !== -1 && prevIdx !== idx) list[prevIdx].active = false;
        list[idx].active = !list[idx].active;

        State.set('taskList', list);
        _persistir();
        render();
        if (typeof Timer !== 'undefined' && typeof Timer.sincronizarContextoActivo === 'function') {
            Timer.sincronizarContextoActivo();
        }
    }

    function toggleHecha(idx) {
        const list = State.get('taskList') || [];
        if (list[idx]) {
            list[idx].done = !list[idx].done;
            if (list[idx].done) list[idx].active = false;
        }
        State.set('taskList', list);
        _persistir();
        render();
        if (typeof actualizarListaProyectos === 'function') actualizarListaProyectos();
        if (typeof Timer !== 'undefined' && typeof Timer.sincronizarContextoActivo === 'function') {
            Timer.sincronizarContextoActivo();
        }
    }

    function editar(idx, ev) {
        if (ev) ev.stopPropagation();
        mostrarFormulario(idx);
    }

    function eliminar(idx) {
        const list = State.get('taskList') || [];
        list.splice(idx, 1);
        State.set('taskList', list);
        _persistir();
        render();
        if (typeof actualizarListaProyectos === 'function') actualizarListaProyectos();
    }

    function activarDesdeMini(indexStr) {
        const idx  = parseInt(indexStr, 10);
        const list = State.get('taskList') || [];

        if (idx === -1) {
            list.forEach(t => { t.active = false; });
            State.set('taskList', list);
            _persistir();
            render();
            if (typeof Timer !== 'undefined' && typeof Timer.sincronizarContextoActivo === 'function') {
                Timer.sincronizarContextoActivo();
            }
        } else if (list[idx]) {
            toggleActiva(idx);
        }
    }

    // ── Renderizado ───────────────────────────────────────────────

    function render() {
        _bindFilterControls();
        const tasks = State.get('taskList') || [];
        const projects = State.get('projects') || [];

        UI.renderTasks(tasks, {
            filterStatus: _filterStatus,
            filterProject: _filterProject,
            projects,
            onToggleActive: (idx) => {
                toggleActiva(idx);
                if (typeof window.updatePomoStats === 'function') window.updatePomoStats();
            },
            onToggleDone: (idx) => toggleHecha(idx),
            onDelete:     (idx) => eliminar(idx),
            onEdit:       (idx) => editar(idx)
        });

        _actualizarFinishTime();
        UI.actualizarDesplegableMini(tasks);
        if (typeof Timer !== 'undefined' && typeof Timer.sincronizarContextoActivo === 'function') {
            Timer.sincronizarContextoActivo();
        }
    }

    // ── Estimación de fin de sesión ───────────────────────────────

    function _actualizarFinishTime() {
        try {
            const tasks       = State.get('taskList') || [];
            const config      = State.get('pomoSettings') || {};
            const ciclos      = State.get('pomoCycles') || 0;
            const currentMode = State.get('currentMode') || 'work';
            const timeLeft    = State.get('timeLeft') ?? (Number(config.work) || 35) * 60;

            let pomosRestantes = 0;
            tasks.forEach(t => {
                if (!t.done) {
                    pomosRestantes += Math.max(0, (Number(t.est) || 1) - (Number(t.completed) || 0));
                }
            });

            const horaFin = Domain.calcularHoraFinPomodoro(
                tasks, config, ciclos, currentMode, timeLeft
            );

            const totalSegs = Domain.calcularSegundosRestantesPomodoro(
                tasks, config, ciclos, currentMode, timeLeft
            );
            const totalMin = Math.ceil(totalSegs / 60);
            const h        = Math.floor(totalMin / 60);
            const m        = totalMin % 60;
            const tiempoStr = pomosRestantes > 0
                ? (h > 0 ? `~${h}h ${m}m` : `${m}min`)
                : null;

            UI.updateFinishTime(pomosRestantes, horaFin, tiempoStr);
            UI.renderMiniWidget(pomosRestantes, horaFin);
        } catch (e) {
            Logger.error('Tasks: fallo en _actualizarFinishTime:', e);
        }
    }

    // ── Persistencia ──────────────────────────────────────────────

    function _persistir() {
        Perfil.local.setItem('pomo_tasks', JSON.stringify(State.get('taskList')));
        EventBus.emit('STATE_CHANGED', { keys: ['taskList'] });
    }

    // ── Listener: timer completó un ciclo work ────────────────────

    EventBus.on('TIMER_POMO_WORK_DONE', ({ activeIdx, taskId }) => {
        const list = State.get('taskList') || [];
        let idx = taskId ? list.findIndex(t => t && t.id === taskId) : -1;
        if (idx === -1 && Number.isInteger(activeIdx) && list[activeIdx]) idx = activeIdx;
        if (idx === -1) return;
        list[idx].completed = (Number(list[idx].completed) || 0) + 1;
        State.set('taskList', list);
        _persistir();
        render();
        if (typeof actualizarListaProyectos === 'function') actualizarListaProyectos();
    });

    return {
        mostrarFormulario,
        ocultarFormulario,
        ajustarPomo,
        guardarNueva,
        toggleActiva,
        toggleHecha,
        editar,
        eliminar,
        activarDesdeMini,
        setFilterProject,
        render,
        actualizarFinishTime: _actualizarFinishTime
    };
})();

window.showTaskForm          = (idx, presetProj) => Tasks.mostrarFormulario(idx, presetProj);
window.hideTaskForm          = ()                => Tasks.ocultarFormulario();
window.adjPomo               = (d)               => Tasks.ajustarPomo(d);
window.saveNewTask           = ()                => Tasks.guardarNueva();
window.renderTasks           = ()                => Tasks.render();
window.updateFinishTime      = ()                => Tasks.actualizarFinishTime();
window.toggleActive          = (i)               => Tasks.toggleActiva(i);
window.toggleDone            = (i)               => Tasks.toggleHecha(i);
window.editTask              = (i, e)            => Tasks.editar(i, e);
window.deleteTask            = (i)               => Tasks.eliminar(i);
window.activarTareaDesdeMini = (s)               => Tasks.activarDesdeMini(s);
window.setTaskFilterProject  = (pid)             => Tasks.setFilterProject(pid);

CommandRegistry.register('editTask',   ({idx}) => Tasks.editar(Number(idx)));
CommandRegistry.register('toggleDone', ({idx}) => Tasks.toggleHecha(Number(idx)));
CommandRegistry.register('deleteTask', ({idx}) => Tasks.eliminar(Number(idx)));
