// Escenarios condicionados a hipótesis explícitas; no predice notas ni dominio.
const PlannerForecast = (() => {
    const defaults = {seed:2026,samples:40,durationMin:1,durationMax:1.25,capacityMin:0.75,capacityMax:1};
    function fecha(value) {
        const d=Domain.parseDateSafe(value);
        if (!d || Domain.toISODateString(d)!==value) throw new Error('Fecha de referencia inválida.');
        return d;
    }
    function mover(value,n) { const d=fecha(value);d.setDate(d.getDate()+n);return Domain.toISODateString(d); }
    function opciones(input={}) {
        const o={...defaults,...input};
        if (!Number.isInteger(o.seed) || o.seed<0 || o.seed>4294967295 || !Number.isInteger(o.samples) || o.samples<1 || o.samples>200) throw new Error('Semilla o número de escenarios inválido.');
        if (![o.durationMin,o.durationMax,o.capacityMin,o.capacityMax].every(Number.isFinite) || o.durationMin<=0 || o.durationMin>o.durationMax || o.durationMax>4 || o.capacityMin<0 || o.capacityMin>o.capacityMax || o.capacityMax>1) throw new Error('Rangos inválidos: duración positiva hasta 4 y capacidad entre 0 y 1.');
        return o;
    }
    function rng(seed) { let s=seed>>>0;return ()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296;}; }
    function dias(plan,hoy) {
        const fin=plan.examenes.map(e=>e.fecha).sort().at(-1) || hoy;
        const result=[];
        for(let d=hoy;d<=fin;d=mover(d,1)) {
            if(result.length>=730) throw new Error('El análisis admite un horizonte máximo de 730 días.');
            result.push(d);
        }
        return result;
    }
    function carga(plan,schedule,hoy) {
        const days=dias(plan,hoy).map(date=>{
            const planned=(schedule[date] || []).reduce((n,t)=>n+(t.plannedMinutes ?? t.pomosAsignados*plan.pomodoroConversion.minutes),0);
            const maximum=PlannerEngine.capacidadMinutos(plan,date);
            return {date,planned,maximum,margin:maximum-planned};
        });
        const total=days.reduce((n,d)=>n+d.planned,0);
        return {days,total,margin:days.reduce((n,d)=>n+d.margin,0),peakShare:total ? Math.max(0,...days.map(d=>d.planned))/total : 0};
    }
    function simular(original,hoy,input={}) {
        fecha(hoy);
        const config=opciones(input),plan=PlannerModel.migrar(original);
        // No usar evidencia futura al reproducir una fecha anterior.
        plan.observations=(plan.observations || []).filter(o=>o.date<=hoy);
        const fechas=dias(plan,hoy),random=rng(config.seed);
        const cards=input.library;
        const base=PlannerEngine.generar(plan,hoy,cards);
        const pendientes=new Map(base.uniqueWorkByActivity.map(a=>[a.activityId,a.remainingMinutes]));
        const escenarios=[];
        for(let i=0;i<config.samples;i++) {
            const copia=structuredClone(plan);
            copia.dayOverrides ??= {};
            const durationFactor=config.durationMin+random()*(config.durationMax-config.durationMin);
            const capacityFactor=config.capacityMin+random()*(config.capacityMax-config.capacityMin);
            // La variación afecta solo al trabajo todavía pendiente, nunca al historial real.
            if(!plan.preferences.adaptive) for(const a of copia.activities) {
                const pendiente=pendientes.get(a.id);
                if(pendiente!=null) {
                    a.estimateMinutes+=pendiente*(durationFactor-1);
                    // La migración legacy no debe restablecer la estimación del escenario.
                    a.source='scenario';
                }
            }
            for(const d of fechas) copia.dayOverrides[d]=PlannerEngine.capacidadMinutos(plan,d)*capacityFactor/plan.pomodoroConversion.minutes;
            const result=PlannerEngine.generar(copia,hoy,cards,{durationFactor});
            escenarios.push({index:i,durationFactor,capacityFactor,viable:!result.excedido && result.unknownActivityCount===0,
                deficits:result.deficits,conflicts:result.conflictos,withoutReserve:result.sinHolgura});
        }
        const viableCount=escenarios.filter(s=>s.viable).length;
        const unknown=base.unknownActivityCount>0;
        return {referenceDate:hoy,revision:plan.revision,config,method:'uniform-independent-global-factors',
            provenance:'Rangos de sensibilidad declarados; no distribuciones ajustadas a datos.',
            confidence:'Sin calibración predictiva',status:unknown ? 'Estimaciones incompletas' : viableCount===config.samples ? 'Viable en los escenarios ensayados' : viableCount===0 ? 'Ningún escenario viable' : 'Viabilidad sensible a los supuestos',
            viableCount,scenarios:escenarios,base,load:carga(plan,base.horizonGlobal ? Object.fromEntries(Object.entries(base.horizonGlobal.projectedMinutes).map(([d,m])=>[d,[{plannedMinutes:m}]])) : base.scheduleGenerado,hoy),
            // Error de muestreo condicional; no mide error de los supuestos ni del modelo.
            samplingStandardError:Math.sqrt((viableCount/config.samples)*(1-viableCount/config.samples)/config.samples)};
    }
    function fechaRegistro(iso) {
        const d=new Date(iso);
        return Number.isFinite(d.getTime()) ? Domain.toISODateString(d) : null;
    }
    function backtest(revisiones,observaciones,hoy,input={}) {
        fecha(hoy);opciones(input);
        const casos=[],vistas=new Set();
        const ordered=[...revisiones].sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
        for(const actual of ordered) for(const examen of actual.examenes || []) {
            if(examen.fecha>=hoy || vistas.has(examen.id)) continue;
            const corte=mover(examen.fecha,-7);
            const snapshot=ordered.find(p=>fechaRegistro(p.updatedAt) && fechaRegistro(p.updatedAt)<=corte && p.examenes?.some(e=>e.id===examen.id && e.fecha===examen.fecha));
            if(!snapshot) continue;
            vistas.add(examen.id);
            const conocidas=observaciones.filter(o=>o.date<=corte && fechaRegistro(o.recordedAt) && fechaRegistro(o.recordedAt)<=corte);
            const plan={...structuredClone(snapshot),observations:conocidas};
            // Sin instantánea histórica de tarjetas, usar el estado actual filtraría información futura.
            if(plan.preferences?.adaptive && plan.asignaturasPlanificadas.some(s=>s.temas.some(t=>t.source?.cardIds?.length))) continue;
            const forecast=simular(plan,corte,input);
            const activities=plan.activities.filter(a=>!a.archived && a.assessmentIds.includes(examen.id));
            const posteriores=observaciones.filter(o=>o.date<examen.fecha && o.date<=hoy && o.assessmentIds?.includes(examen.id));
            const completas=activities.filter(a=>posteriores.some(o=>o.activityId===a.id && o.progress==='complete'));
            const estimables=activities.length && activities.every(a=>a.estimateMinutes!==null);
            // Silencio no demuestra incumplimiento: solo días explícitamente completos permiten un resultado negativo.
            const completos=new Set(observaciones.filter(o=>o.dayComplete).map(o=>o.date));
            let cobertura=true;
            for(let d=corte;d<examen.fecha;d=mover(d,1)) if(!completos.has(d)) cobertura=false;
            const logrado=estimables && activities.every(a=>{
                const legacy=Object.entries(plan.schedule).filter(([date])=>date<=corte && date<examen.fecha).flatMap(([,ts])=>ts)
                    .filter(t=>t.activityId===a.id && t.status==='completed' && (!t.examenId || a.assessmentIds.includes(t.examenId)))
                    .reduce((n,t)=>n+(t.plannedMinutes ?? t.pomosAsignados*plan.pomodoroConversion.minutes),0);
                return legacy+PlannerObservations.credito({...plan,observations:posteriores},a,hoy,examen.fecha,examen.id)>=a.estimateMinutes;
            });
            const outcome=logrado ? true : cobertura && estimables ? false : null;
            const errors=completas.filter(a=>a.estimateMinutes!==null).map(a=>Math.abs(posteriores.filter(o=>o.activityId===a.id).reduce((n,o)=>n+o.durationMinutes,0)-a.estimateMinutes));
            const success=forecast.scenarios.filter(s=>estimables && !s.conflicts.length && !s.deficits.some(d=>d.examenId===examen.id)).length/forecast.config.samples;
            casos.push({assessmentId:examen.id,examDate:examen.fecha,cutoff:corte,revision:plan.revision,outcome,scenarioFraction:success,
                durationErrors:errors,completedActivities:completas.length});
        }
        const known=casos.filter(c=>c.outcome!==null),errors=casos.flatMap(c=>c.durationErrors);
        const buckets=[[0,0.34],[0.34,0.67],[0.67,1.01]].map(([from,to])=>{
            const rows=known.filter(c=>c.scenarioFraction>=from && c.scenarioFraction<to);
            return {from,to,count:rows.length,meanScenarioFraction:rows.length ? rows.reduce((n,c)=>n+c.scenarioFraction,0)/rows.length : null,
                observedCompletion:rows.length ? rows.filter(c=>c.outcome).length/rows.length : null};
        });
        const completeDays=[...new Set(observaciones.filter(o=>o.dayComplete && o.date<hoy).map(o=>o.date))].sort();
        const daily=completeDays.flatMap(date=>{
            const previous=ordered.find(p=>fechaRegistro(p.updatedAt) && fechaRegistro(p.updatedAt)<date);
            if(!previous) return [];
            const planned=(previous.schedule[date] || []).reduce((n,t)=>n+(t.plannedMinutes ?? t.pomosAsignados*previous.pomodoroConversion.minutes),0);
            const observed=observaciones.filter(o=>o.date===date).reduce((n,o)=>n+o.durationMinutes,0);
            return [{date,planned,observed,realMargin:PlannerEngine.capacidadMinutos(previous,date)-observed,
                timeFulfilment:planned>0 ? Math.min(1,observed/planned) : null}];
        });
        const stability=ordered.slice(0,-1).map((p,i)=>{
            const cutoff=fechaRegistro(p.updatedAt);
            const tasks=q=>new Map(Object.entries(q.schedule || {}).filter(([d])=>d>=cutoff).flatMap(([date,ts])=>ts.filter(t=>t.isAuto && t.status==='pending').map(t=>[t.idTarea,JSON.stringify([date,t.plannedMinutes])])));
            const before=tasks(ordered[i+1]),after=tasks(p),ids=new Set([...before.keys(),...after.keys()]);
            return {revision:p.revision,changed:[...ids].filter(id=>before.get(id)!==after.get(id)).length,total:ids.size};
        });
        return {cases:casos,daily,stability,knownOutcomes:known.length,unknownOutcomes:casos.length-known.length,
            durationMAE:errors.length ? errors.reduce((n,e)=>n+e,0)/errors.length : null,durationSampleCount:errors.length,
            calibrationStatus:known.length>=20 && known.some(c=>c.outcome) && known.some(c=>!c.outcome) ? 'Contraste descriptivo disponible; no garantiza calibración' : 'Evidencia insuficiente para calibración',
            brier:known.length>=20 && known.some(c=>c.outcome) && known.some(c=>!c.outcome) ? known.reduce((n,c)=>n+(c.scenarioFraction-Number(c.outcome))**2,0)/known.length : null,buckets};
    }
    return {defaults,opciones,simular,backtest,carga,mover};
})();
