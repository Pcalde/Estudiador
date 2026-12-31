// ════════════════════════════════════════════════════════════════
// STATE.JS — Estado centralizado de la aplicación
// v2.1 — Estructura Estricta. Cero contaminación del objeto window.
// Las lecturas/escrituras DEBEN usar State.get(key) y State.set(key, val).
// ════════════════════════════════════════════════════════════════

const State = (() => {
    // ── Estado privado ────────────────────────────────────────────
    const _s = {
        // Biblioteca y estudio
        biblioteca:              {},
        bibliotecaConfig:        null, // { carpetas: {}, archivadas: [] }
        projects:                [],
        nombreAsignaturaActual:  null,
        colaEstudio:             [],
        conceptoActual:          null,
        indiceNavegacion:        0,
        ankiOrdenado: false,
        modoSecuencial:          false,
        modoEstudio:             'aleatorio',
        modoLectura:             false,

        // Variables dinámicas de UI del Controlador
        tiposTarjeta: {
            'Tipo Test':    { color: '#389ac5', comandoLatex: '\\tipotest' },
            'Definición':   { color: '#c40202', comandoLatex: '\\defi' },
            'Teorema':      { color: '#1e4fb2', comandoLatex: '\\teorema' },
            'Proposición':  { color: '#16a116', comandoLatex: '\\prop' },
            'Lema':         { color: '#20603D', comandoLatex: '\\lema' },
            'Corolario':    { color: '#3883c2', comandoLatex: '\\coro' },
            'Axioma':       { color: '#dabcfa', comandoLatex: '\\axioma' },
            'Observación':  { color: '#7242A3', comandoLatex: '\\obs' },
            'Nota':         { color: '#9e9e9e', comandoLatex: '\\nota' },
            'Ejemplo':      { color: '#3CAF6E', comandoLatex: '\\ejemplo' },
            'Ejercicio':    { color: '#ff8c00', comandoLatex: '\\ejercicio' },
            'Demot':        { color: '#1e4fb2', comandoLatex: '\\demot' },
            'Demop':        { color: '#16a116', comandoLatex: '\\demop' },
            'Demol':        { color: '#20603D', comandoLatex: '\\demol' },
            'Democ':        { color: '#3883c2', comandoLatex: '\\democ' }
        },
        currentContext:          null,
        filtrosActivos:          {},
        resultadosMonteCarlo:    {}, // Caché de simulaciones por asignatura

        // Apariencia
        currentVisualTheme:  'style-glass',
        currentClickEffect:  'click-skeuo',
        userColors:          {},

        // Pomodoro & Tareas
        pomoSettings:    { work: 35, short: 5, long: 15, autoStart: false },
        taskList:        [],
        timerInterval:   null,
        timeLeft:        1500,
        isRunning:       false,
        currentMode:     'work',
        pomoCycles:      0,
        dailyGoal:       6,
        pomoHistory:     [],
        isPomoProcessing: false,
        sessionData:     { tarjetas: 0, faciles: 0, dificiles: 0, criticas: 0, deudaInicial: 0 },
        iaModel:         'llama-3.3-70b-versatile',
        iaProveedor:     'groq',
        openRouterApiKey: null,

        // Calendario & Horario
        fechasClave:          null, 
        horarioGlobal:        {},
        calendarViewDate:     new Date(),
        weeklyViewMode:       '7d',
        diaSeleccionadoIndex: -1,

        // Firebase & Sync Flags
        db:                  null,
        auth:                null,
        currentUser:         null,
        unsubscribeSnapshot: null,
        primeraCarga:        true,
        isDirty:             false, 
        isInitialized:       false, 

        // Groq / IA
        groqApiKey:   null, 
        groqProxyUrl: null, 

        // Recursos / PDF
        recursosPorAsignatura: {},
        slotsMemoria:          {},
        slotEditando:          -1,

        // Examen
        examenActivo: false,

        // Widget layout
        widgetConfig: null,
        graphData: {},          // { [asig]: { nodes: [{id, x, y}], edges: [{id, source, target, label}] } }
        
        // Audio
        audioMuted: null,
        ambientTrack: null,  // Se carga lazily desde Perfil.local
        rewardTrack: null,   // Se carga lazily desde Perfil.local
        hardTrack: null,
        alarmTrack: null,    // Se carga lazily desde Perfil.local
        soundSettings: null,  // Se carga lazily desde Perfil.local via _lazyInits

        examenesProgramados: [],
        planificador: {
            studyTypes: [
                { id: 'st_read',  name: 'Lectura',   icon: 'fa-book-open',     color: 'var(--status-blue)' },
                { id: 'st_study', name: 'Estudio',   icon: 'fa-brain',         color: 'var(--status-yellow)' },
                { id: 'st_prac',  name: 'Práctica',  icon: 'fa-pen-to-square', color: 'var(--accent)' },
                { id: 'st_rev',   name: 'Repaso',    icon: 'fa-rotate-right',  color: 'var(--status-green)' }
            ],
            dailyCapacities: { 
                regularCourse: 4, 
                examSeason: 8, 
                weekend: 6, 
                crunchTime: 12 
            },
            examWeights: [
                { id: 'minor',  label: 'Prueba Menor',   multiplier: 0.5 },
                { id: 'mid',    label: 'Parcial',        multiplier: 1.0 },
                { id: 'final',  label: 'Examen Final',   multiplier: 2.0 },
                { id: 'proj',   label: 'Entrega Final',  multiplier: 1.5 }
            ],
            asignaturasPlanificadas: [],
            examenes: [],
            schedule: {}
            },
    };

    // ── Getters con lazy-init para valores de Perfil.local ────────
    const _lazyInits = {
        bibliotecaConfig: () => JSON.parse(Perfil.local.getItem('estudiador_biblioteca_config') || '{"carpetas":{},"archivadas":[]}'),
        fechasClave:  () => JSON.parse(Perfil.local.getItem('estudiador_fechas_clave') || '[]'),
        groqApiKey:   () => Perfil.sesion.getItem('estudiador_groq_key_session')
                            || Perfil.local.getItem('estudiador_groq_key') || '',
        groqProxyUrl: () => Perfil.local.getItem('estudiador_groq_proxy_url') || '',
        openRouterApiKey: () => Perfil.local.getItem('estudiador_openrouter_key') || '',
        iaProveedor:  () => Perfil.local.getItem('estudiador_ia_proveedor') || 'groq',
        widgetConfig: () => JSON.parse(Perfil.local.getItem('estudiador_widget_config') || 'null'),
        ambientTrack: () => Perfil.local.getItem('estudiador_ambient_track') || 'brownian',
        rewardTrack:  () => Perfil.local.getItem('estudiador_reward_track') || 'warning',
        hardTrack:    () => Perfil.local.getItem('estudiador_hard_track') || 'bump',
        alarmTrack:   () => Perfil.local.getItem('estudiador_alarm_track') || 'custom',
        audioMuted: () => Perfil.local.getItem('estudiador_audio_muted') !== 'false',
        soundSettings: () => {
            const saved = JSON.parse(Perfil.local.getItem('estudiador_sound_settings') || '{}') || {};
            const effect = {enabled: true, volume: 30, pitch: 0};
            const ambient = {enabled:false, volume:15, pitch:0, continuous:false, ...saved.ambient};
            if (Perfil.local.getItem('estudiador_audio_muted') === null && ambient.volume === 80 &&
                !ambient.continuous && (Perfil.local.getItem('estudiador_ambient_track') || 'brownian') === 'brownian') {
                ambient.enabled = false;
                ambient.volume = 15;
            }
            return {...saved, alarm:{...effect,...saved.alarm}, reward:{...effect,...saved.reward},
                hard:{...effect,enabled:false,...saved.hard}, ambient};
        },
    };

    // ── API pública de State ──────────────────────────────────────
    let _isBatching = false;
    let _pendingChanges = new Set();
    const _keys = Object.keys(_s);

    return {
        /** Lee un valor del estado centralizado */
        get(key) { 
            if (!(key in _s) && typeof Logger !== 'undefined') {
                Logger.warn(`STATE: Intento de lectura de clave inexistente o no registrada: ${key}`);
            }
            // Lazy initialization si el valor es null
            if (_s[key] === null && _lazyInits[key]) {
                _s[key] = _lazyInits[key]();
            }
            return _s[key];
        },
        
        /** Escribe un valor en el estado y notifica al bus */
        set(key, val) { 
            if (!(key in _s) && typeof Logger !== 'undefined') {
                Logger.info(`STATE: Registrando nueva clave dinámica en el estado: ${key}`);
            }
            
            _s[key] = val; 
            _s.isDirty = true; // Marca que hay cambios pendientes de sincronizar

            if (_isBatching) {
                _pendingChanges.add(key);
            } else if (typeof EventBus !== 'undefined') {
                EventBus.emit('STATE_CHANGED', { keys: [key] });
            }
        },

        /** Ejecuta múltiples mutaciones como una única transacción */
        batch(fn) {
            if (_isBatching) {
                fn(); 
                return;
            }
            
            _isBatching = true;
            _pendingChanges.clear();
            
            try { 
                fn(); 
            } catch(e) { 
                if (typeof Logger !== 'undefined') Logger.error("State Batch Error:", e); 
                throw e; 
            } finally {
                _isBatching = false;
                if (_pendingChanges.size > 0 && typeof EventBus !== 'undefined') {
                    EventBus.emit('STATE_BATCH_CHANGED', { keys: Array.from(_pendingChanges) });
                }
                _pendingChanges.clear();
            }
        },

        /** Bloqueo/Desbloqueo de seguridad para Firebase */
        setInitialized(status) {
            _s.isInitialized = status;
            _s.isDirty = false; // Al inicializar desde la nube, el estado arranca "limpio"
            if (typeof Logger !== 'undefined') Logger.info(`STATE: Inicializado=${status}. Sincronización permitida.`);
        },

        /** Snapshot inmutable para depuración */
        snapshot() {
            const snap = {};
            _keys.forEach(k => { snap[k] = _s[k]; });
            return JSON.parse(JSON.stringify(snap)); // Evita mutaciones por referencia
        }
    };

    
})();
