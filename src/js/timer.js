// ════════════════════════════════════════════════════════════════
// TIMER.JS — Motor del temporizador Pomodoro
// Responsabilidad única: gestión del ciclo work/break y el reloj.
// Comunicación con tasks.js exclusivamente vía EventBus.
// ════════════════════════════════════════════════════════════════

const Timer = (() => {

    let venceEn = null;
    let autoInicio;
    let contexto = null;

    function _resolverDestinoActual() {
        const list = State.get('taskList') || [];
        const activeIdx = list.findIndex(t => t && t.active && !t.done);
        const tarea = activeIdx !== -1 ? list[activeIdx] : null;
        const fallback = State.get('nombreAsignaturaActual') || 'General';
        const asignatura = typeof Domain !== 'undefined' && Domain.resolverAsignaturaDeTarea
            ? Domain.resolverAsignaturaDeTarea(tarea || '', fallback)
            : fallback;
        return { tarea, activeIdx, taskId: tarea?.id || null, asignatura };
    }

    function sincronizarContextoActivo() {
        const dest = _resolverDestinoActual();
        if (contexto && State.get('currentMode') === 'work') {
            contexto.tarea = dest.tarea;
            contexto.taskId = dest.taskId;
            contexto.asignatura = dest.asignatura;
            if (typeof PlannerTracking !== 'undefined') {
                contexto.planner = PlannerTracking.contextoPomodoro();
            }
        }
        if (typeof UI !== 'undefined' && UI.renderContextoPomodoro) {
            UI.renderContextoPomodoro(dest.tarea, dest.asignatura);
        }
    }

    function _syncFloatingPill() {
        if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
        const pill = document.getElementById('floating-pomo-pill');
        if (!pill) return;
        const isRunning = !!State.get('isRunning');
        const modo = State.get('currentMode') || 'work';
        const timeLeft = State.get('timeLeft') || 0;
        const fullSecs = ((State.get('pomoSettings') || {})[modo] || 35) * 60;
        const overlayOpen = !!(
            document.getElementById('examen-modal')?.style.display === 'flex' ||
            document.getElementById('examplanner-workspace') ||
            !document.getElementById('modal-graph')?.classList.contains('hidden') ||
            !document.getElementById('atlas-modal')?.hidden ||
            (typeof window !== 'undefined' && window.innerWidth <= 950)
        );
        const partial = timeLeft > 0 && timeLeft < fullSecs;
        const show = isRunning || (overlayOpen && partial);
        pill.classList.toggle('hidden', !show);
        if (!show) return;

        const m = Math.floor(timeLeft / 60).toString().padStart(2, '0');
        const s = (timeLeft % 60).toString().padStart(2, '0');
        const timeEl = document.getElementById('floating-pomo-time');
        const modeEl = document.getElementById('floating-pomo-mode');
        const toggleBtn = document.getElementById('floating-pomo-toggle');
        if (timeEl) timeEl.textContent = `${m}:${s}`;
        if (modeEl) {
            modeEl.textContent = modo === 'work' ? 'WORK' : (modo === 'long' ? 'LARGO' : 'DESCANSO');
            modeEl.style.color = modo === 'work' ? 'var(--pomo-work)' : (modo === 'long' ? 'var(--pomo-long)' : 'var(--pomo-short)');
        }
        if (toggleBtn) {
            toggleBtn.innerHTML = isRunning
                ? '<i class="fa-solid fa-pause" aria-hidden="true"></i>'
                : '<i class="fa-solid fa-play" aria-hidden="true"></i>';
        }
    }

    // ── Modo ──────────────────────────────────────────────────────

    function setMode(modo) {
        State.set('currentMode', modo);
        _pausar();
        contexto = null;
        const settings = State.get('pomoSettings') || {};
        const defaults = { work: 35, short: 5, long: 15 };
        const timeLeft = (Number(settings[modo]) || defaults[modo] || 25) * 60;
        State.set('timeLeft', timeLeft);
        UI.renderPomoModo(modo);
        UI.updateTimerDisplay(timeLeft, modo);
        _renderCycleInfo();
        sincronizarContextoActivo();
        _syncFloatingPill();
        if (typeof PlannerTracking !== 'undefined') PlannerTracking.selectorPomodoro();
    }

    function _renderCycleInfo() {
        const ciclos    = State.get('pomoCycles') || 0;
        const modo      = State.get('currentMode');
        const settings  = State.get('pomoSettings') || {};
        const ciclosMax = settings.cyclesBeforeLong || 4;
        UI.renderCycleInfo(ciclos, ciclosMax, modo);
    }

    // ── Reloj ─────────────────────────────────────────────────────

    function toggle() {
        if (State.get('isRunning')) _pausar();
        else _iniciar();
    }

    function _iniciar() {
        const intervalPrevio = State.get('timerInterval');
        if (intervalPrevio) clearInterval(intervalPrevio);

        clearTimeout(autoInicio);
        const modo = State.get('currentMode');
        if (modo === 'work' && !contexto) {
            const dest = _resolverDestinoActual();
            contexto = {
                tarea: dest.tarea,
                taskId: dest.taskId,
                asignatura: dest.asignatura,
                activeMilliseconds: 0,
                activeSince: null,
                planner: typeof PlannerTracking !== 'undefined' ? PlannerTracking.contextoPomodoro() : null
            };
        }
        if (modo === 'work' && contexto) contexto.activeSince = Date.now();
        venceEn = Date.now() + State.get('timeLeft') * 1000;
        State.set('isRunning', true);
        EventBus.emit('POMO_STARTED', { mode: modo });
        UI.renderTimerEstado(true);
        _syncFloatingPill();
        if (typeof PlannerTracking !== 'undefined') PlannerTracking.selectorPomodoro();

        if (typeof window.updateFinishTime === 'function') window.updateFinishTime();

        const interval = setInterval(() => {
            const left = Math.max(0, Math.ceil((venceEn - Date.now()) / 1000));
            State.set('timeLeft', left);
            UI.updateTimerDisplay(left, State.get('currentMode'));
            _syncFloatingPill();
            if (typeof window.updateFinishTime === 'function') window.updateFinishTime();
            if (left <= 0) _finalizarCiclo();
        }, 1000);

        State.set('timerInterval', interval);
    }

    function _pausar() {
        if (contexto?.activeSince != null) {
            contexto.activeMilliseconds += Math.max(0, Math.min(Date.now(), venceEn ?? Date.now()) - contexto.activeSince);
            contexto.activeSince = null;
        }
        clearTimeout(autoInicio);
        if (venceEn !== null) State.set('timeLeft', Math.max(0, Math.ceil((venceEn - Date.now()) / 1000)));
        venceEn = null;
        State.set('isRunning', false);
        const interval = State.get('timerInterval');
        if (interval) clearInterval(interval);
        UI.renderTimerEstado(false);
        _syncFloatingPill();
    }

    // ── Fin de ciclo ──────────────────────────────────────────────

    function _finalizarCiclo() {
        _pausar();

        const modoActual = State.get('currentMode');
        const settings   = State.get('pomoSettings') || {};
        const ciclosMax  = settings.cyclesBeforeLong || 4;

        if (modoActual === 'work') {
            _procesarCicloTrabajo(ciclosMax, settings);
        } else {
            _procesarFinDescanso(modoActual, settings);
        }
    }

    function _procesarCicloTrabajo(ciclosMax, settings) {
        const list = State.get('taskList') || [];
        let activeIdx = contexto?.taskId ? list.findIndex(t => t && t.id === contexto.taskId) : -1;
        if (activeIdx === -1 && contexto?.tarea) activeIdx = list.indexOf(contexto.tarea);
        if (activeIdx !== -1) EventBus.emit('TIMER_POMO_WORK_DONE', { activeIdx, taskId: contexto?.taskId });

        const plannerSession = contexto?.planner ? {
            ...contexto.planner,
            date: Domain.getFechaHoy(),
            durationMinutes: contexto.activeMilliseconds / 60000
        } : null;
        EventBus.emit('pomodoro:finished', { asignatura: contexto?.asignatura || 'General', plannerSession });

        const ciclos = (State.get('pomoCycles') || 0) + 1;
        State.set('pomoCycles', ciclos);

        const nextMode = (ciclos % ciclosMax === 0) ? 'long' : 'short';
        setMode(nextMode);
        document.title = `[FIN] ${nextMode === 'long' ? 'DESCANSO LARGO' : 'DESCANSO'}`;

        if (settings.autoStart === true) {
            autoInicio = setTimeout(_iniciar, 1500);
        }
    }

    function _procesarFinDescanso(prevMode, settings) {
        EventBus.emit('pomodoro:break-finished', { prevMode });
        setMode('work');
        document.title = '[FIN] VUELTA AL ESTUDIO';
        if (typeof Toast !== 'undefined') Toast.show('Descanso finalizado. Listo para otro Pomodoro.', 'info');
        if (settings.autoStart === true) {
            autoInicio = setTimeout(_iniciar, 1500);
        }
    }

    // ── API pública ───────────────────────────────────────────────

    function saltar() {
        const modo = State.get('currentMode');
        const settings = State.get('pomoSettings') || {};
        const ciclosMax = settings.cyclesBeforeLong || 4;
        const ciclos = State.get('pomoCycles') || 0;
        const nextBreak = ((ciclos + 1) % ciclosMax === 0) ? 'long' : 'short';
        EventBus.emit('POMO_STOPPED', { mode: modo, skipped: true });
        setMode(modo === 'work' ? nextBreak : 'work');
    }

    return { setMode, toggle, saltar, sincronizarContextoActivo, syncFloatingPill: _syncFloatingPill };
})();

window.setPomoMode    = (m) => Timer.setMode(m);
window.toggleTimer    = ()  => Timer.toggle();
window.finishPomodoro = ()  => Timer.saltar();
