const PlannerTracking = (() => {
    let pendientes = [];
    let cargado = false;
    let enviando = null;
    function cargar() {
        if (cargado) return;
        const texto = Perfil.local.getItem('planner_session_outbox');
        pendientes = texto ? JSON.parse(texto) : [];
        if (!Array.isArray(pendientes)) throw new Error('Respaldo de sesiones inválido.');
        cargado = true;
    }
    function respaldar() {
        try { Perfil.local.setItem('planner_session_outbox',JSON.stringify(pendientes)); }
        catch { Toast.show('La sesión permanece en memoria. Mantén la página abierta y reintenta el registro.','warning'); }
    }
    async function enviar() {
        cargar();
        if (enviando) return enviando;
        enviando = (async () => {
            await PlannerRepository.abrir();
            while (pendientes.length) {
                await PlannerRepository.registrarSesion(pendientes[0]);
                pendientes.shift();
                respaldar();
            }
            if (Perfil.local.getItem('estudiador_planner_borrador')) return PlannerRepository.abrir();
            return PlannerRepository.replanificar(Domain.getFechaHoy(),'Sesiones observadas','intraday');
        })();
        try {
            const plan=await enviando;
            if (plan?.replanNotice) Toast.show('Sesión guardada. Revisa los datos del planificador.','warning');
            EventBus.emit('PLANNER_UPDATED',{plan});
            return plan;
        }
        finally { enviando = null; }
    }
    async function registrar(registro) {
        cargar();
        const anterior=pendientes.find(p=>PlannerObservations.identidad(p)===PlannerObservations.identidad(registro));
        if (anterior && ['id','activityId','taskId','date','durationMinutes','progress','note','dayComplete'].some(key=>(anterior[key] ?? null)!==(registro[key] ?? null))) throw new Error('La sesión pendiente ya tiene otros datos.');
        if (!anterior) {
            pendientes.push(structuredClone(registro));
            respaldar();
        }
        return enviar();
    }
    function pendientesActuales() { cargar(); return structuredClone(pendientes); }
    function selectorPomodoro() {
        let selector=document.getElementById('pomo-planner-task');
        if (!selector) {
            const contenedor=document.getElementById('pomodoro-card-content');
            if (!contenedor) return;
            const label=document.createElement('label');
            label.textContent='Sesión del planificador';
            selector=document.createElement('select');
            selector.id='pomo-planner-task';
            selector.className='ep-inp';
            label.appendChild(selector);
            contenedor.prepend(label);
        }
        const anterior=selector.value;
        selector.replaceChildren(new Option('Sin tarea asignada',''));
        const plan=State.get('planificador');
        for (const [fecha,tareas] of Object.entries(plan?.schedule || {})) {
            for (const tarea of tareas.filter(t=>t.status==='pending' && t.activityId)) {
                const opcion=new Option(fecha+' · '+tarea.asigNombre+' · '+tarea.temaNombre,tarea.idTarea);
                opcion.dataset.activityId=tarea.activityId;
                selector.appendChild(opcion);
            }
        }
        selector.value=anterior;
        selector.disabled=!!State.get('isRunning');
    }
    // Congelar la predicción al inicio. Sólo entra carga con calificación observada durante el ciclo.
    let activo=null;
    function calificada(key,id) {
        if(!activo || !State.get('isRunning') || activo.library!==key) return;
        const pid=String(id);
        if(activo.weights.has(pid)) activo.ids.add(pid);
    }
    function cerrarCarga(session) {
        if(!activo || session.id!==activo.id) return;
        session.cardIdsCovered=[...activo.ids];
        session.workUnitsCompleted=session.cardIdsCovered.reduce((n,id)=>n+activo.weights.get(id),0);
        activo=null;
    }
    function contextoPomodoro() {
        const selector=document.getElementById('pomo-planner-task');
        const opcion=selector?.selectedOptions[0];
        const id=DataIO.nuevoId();
        activo=null;
        const plan=State.get('planificador');
        if(plan?.preferences?.adaptive && selector?.value) {
            const t=Object.values(plan.schedule).flat().find(x=>x.idTarea===selector.value);
            const src=plan.asignaturasPlanificadas.find(s=>s.id===t?.asigId)?.temas.find(x=>x.id===t.temaId)?.source;
            if(src && t.cardIds?.length && t.studyTypeId==='st_study') {
                const index=PlannerWeights.indexRatings(plan.ratingEvents);
                const weights=new Map();
                const start=plan.examenes.find(e=>e.id===t.examenId)?.cycleStartDate;
                for(const c of State.get('biblioteca')?.[src.libraryKey]||[]) {
                    if(t.cardIds.includes(String(c.id)) && !PlannerWeights.isCardCovered(c,start))
                        weights.set(String(c.id),PlannerWeights.cardWeight(c,t.temaId,index,undefined,t.asigId).w);
                }
                if(weights.size) activo={id,library:src.libraryKey,weights,ids:new Set()};
            }
        }
        return {id,sourceEventId:id,source:'pomodoro',date:Domain.getFechaHoy(),
            activityId:opcion?.dataset.activityId || null,taskId:selector?.value || null,
            progress:'partial',note:'',dayComplete:false};
    }
    let ultimaFecha=null;
    async function revisar(motivo, forzar=false) {
        const hoy=Domain.getFechaHoy();
        if (!forzar && ultimaFecha===hoy) return;
        if (Perfil.local.getItem('estudiador_planner_borrador')) return;
        const plan=await PlannerRepository.replanificar(hoy,motivo);
        ultimaFecha=hoy;
        if (plan) EventBus.emit('PLANNER_UPDATED',{plan});
        if (plan?.replanNotice && motivo === 'Apertura del planificador') Toast.show('No se pudo actualizar el plan. Revisa los temas, las fechas y las estimaciones.', 'warning');
    }
    function iniciar() {
        try {
            cargar();
            if (pendientes.length) enviar().catch(error=>Toast.show('Hay sesiones pendientes de guardar. '+error.message,'error'));
        } catch(error) { Toast.show(error.message,'error'); }
        revisar('Apertura de la aplicación').catch(error=>Toast.show(error.message,'error'));
        setInterval(()=>{ if (!document.hidden) revisar('Cambio de día').catch(error=>Toast.show(error.message,'error')); },60000);
        document.addEventListener('visibilitychange',()=>{
            if (!document.hidden) revisar('Reanudación de la aplicación').catch(error=>Toast.show(error.message,'error'));
        });
    }
    EventBus.on('pomodoro:finished', payload => {
        if (!payload.plannerSession || payload.plannerSession.durationMinutes <= 0) return;
        cerrarCarga(payload.plannerSession);
        registrar(payload.plannerSession).catch(error=>Toast.show('Sesión pendiente de guardar. Abre Registros para reintentar. '+error.message,'error'));
    });
    return {calificada,registrar,enviar,pendientesActuales,selectorPomodoro,contextoPomodoro,iniciar,revisar};
})();
