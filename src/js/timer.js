// ════════════════════════════════════════════════════════════════
// TIMER.JS — Motor del temporizador Pomodoro
// Responsabilidad única: gestión del ciclo work/break y el reloj.
// Comunicación con tasks.js exclusivamente vía EventBus.
// ════════════════════════════════════════════════════════════════

const Timer = (() => {

    let iniciado = false;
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

    if (typeof window !== 'undefined' && window.addEventListener) {
        let pending = false;
        const refresh = () => {
            if (pending) return;
            pending = true;
            window.requestAnimationFrame(() => { pending = false; _syncFloatingPill(); });
        };
        window.addEventListener('scroll', refresh, true);
        window.addEventListener('resize', refresh);
        window.addEventListener('click', refresh, true);
        window.addEventListener('transitionend', refresh, true);
    }

    function _syncFloatingPill() {
        if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
        const pill = document.getElementById('floating-pomo-pill');
        if (!pill) return;
        const isRunning = !!State.get('isRunning');
        const modo = State.get('currentMode') || 'work';
        const timeLeft = State.get('timeLeft') || 0;
        const widget = document.getElementById('mini-timer-display');
        const rect = widget?.getBoundingClientRect?.();
        let visible = false;
        if (rect?.width && rect.height) {
            const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
            const top = document.elementFromPoint(x, y);
            visible = !!top && (widget.contains(top) || pill.contains(top));
        }
        const modal = document.getElementById('pomodoro-modal');
        const partial = timeLeft > 0 && iniciado;
        const show = (isRunning || partial) && !visible && !modal?.getClientRects?.().length;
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
        iniciado = false;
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
        iniciado = true;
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
        if (typeof Aprendizaje !== 'undefined') Aprendizaje.reloj(modo === 'work' ? venceEn : null);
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
        if (typeof Aprendizaje !== 'undefined') Aprendizaje.reloj(null);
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

    function ajustarIntervalo(minutos) {
        if (![-5,-1,1,5].includes(minutos)) return;
        const now = Date.now();
        const restante = venceEn === null ? State.get('timeLeft') * 1000 : venceEn - now;
        if (restante <= 0) return;
        // No alargar un intervalo de menos de un minuto al pulsar restar.
        const nuevo = Math.max(Math.min(restante, 60000), restante + minutos * 60000);
        if (venceEn !== null) {
            venceEn = now + nuevo;
            if (typeof Aprendizaje !== 'undefined' && State.get('currentMode') === 'work') Aprendizaje.reloj(venceEn);
        }
        const segundos = Math.ceil(nuevo / 1000);
        State.set('timeLeft', segundos);
        UI.updateTimerDisplay(segundos, State.get('currentMode'));
        _syncFloatingPill();
        window.updateFinishTime?.();
    }

    return { ajustarIntervalo, setMode, toggle, saltar, sincronizarContextoActivo, syncFloatingPill: _syncFloatingPill };
})();

window.setPomoMode    = (m) => Timer.setMode(m);
window.toggleTimer    = ()  => Timer.toggle();
window.finishPomodoro = ()  => Timer.saltar();
