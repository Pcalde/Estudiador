const UIPlannerForecast = (() => {
    const esc=v=>String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const num=v=>Math.round(v*10)/10;
    function semanaHTML(plan,inicio,impresa=Domain.getFechaHoy()) {
        PlannerForecast.mover(inicio,0);
        const days=Array.from({length:7},(_,i)=>PlannerForecast.mover(inicio,i));
        return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ficha semanal</title><style>
            @page{size:A4 portrait;margin:12mm}body{font:12px sans-serif;color:#111}h1{font-size:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #888;padding:6px;text-align:left}section{break-inside:avoid;margin-bottom:12px}.notes{height:28px;border-bottom:1px solid #aaa}
            </style></head><body><h1>Plan de trabajo semanal</h1><p>${esc(inicio)} — ${esc(days[6])} · Revisión ${esc(plan.revision)} · Impreso ${esc(impresa)}</p>
            <p>Marca el progreso y anota los minutos reales. Transcribe después las sesiones en Registros.</p>
            ${days.map(date=>`<section><h2>${esc(date)}</h2><table><thead><tr><th>Tarea / actividad</th><th>Min previstos</th><th>Progreso</th><th>Min reales</th></tr></thead><tbody>${(plan.schedule[date] || []).map(t=>`<tr><td>${esc(t.asigNombre)} · ${esc(t.temaNombre)}<br>${esc(t.typeName)} · ${esc(t.activityId || t.idTarea)} (${esc(t.status)})</td><td>${num(t.plannedMinutes ?? t.pomosAsignados*plan.pomodoroConversion.minutes)}</td><td>□ Parcial □ Completa</td><td>_____</td></tr>`).join('') || '<tr><td colspan="4">Sin tareas previstas</td></tr>'}</tbody></table><div class="notes">Notas:</div></section>`).join('')}</body></html>`;
    }
    function imprimir(plan,inicio) {
        const html=semanaHTML(plan,inicio);
        const popup=window.open('','_blank');
        if(!popup) throw new Error('Permite la ventana de impresión para generar la ficha.');
        popup.document.write(html);popup.document.close();popup.focus();popup.print();
    }
    function render(main,plan) {
        const hoy=Domain.getFechaHoy(),defaults=PlannerForecast.defaults;
        main.innerHTML=`<div class="ep-academic"><h2>Viabilidad del trabajo</h2>
            <p>Revisión confirmada ${esc(plan.revision)} · ${esc(hoy)}. El análisis no modifica el calendario ni predice notas o dominio.</p>
            <form id="ep-forecast-form" class="ep-card"><p>Rangos de sensibilidad propuestos para explorar, sin calibración histórica. Ajusta estos factores según tu experiencia: 1 equivale a la estimación actual. Se varía el trabajo pendiente y la capacidad disponible, conservando las restricciones.</p>
            ${[['durationMin','Duración mínima',defaults.durationMin],['durationMax','Duración máxima',defaults.durationMax],['capacityMin','Capacidad mínima',defaults.capacityMin],['capacityMax','Capacidad máxima',defaults.capacityMax]].map(([name,label,value])=>`<label>${label}<input class="ep-inp" name="${name}" type="number" step="0.05" min="${name.startsWith('duration')?'0.05':'0'}" max="${name.startsWith('duration')?'4':'1'}" value="${value}" required></label>`).join('')}
            <label>Escenarios (1–200)<input class="ep-inp" name="samples" type="number" min="1" max="200" value="${defaults.samples}" required></label>
            <label>Semilla reproducible<input class="ep-inp" name="seed" type="number" min="0" max="4294967295" value="${defaults.seed}" required></label>
            <button class="ep-btn acc" type="submit">Analizar escenarios</button></form>
            <div id="ep-forecast-result" aria-live="polite">Pulsa Analizar para calcular con estos supuestos.</div>
            <h3>Ficha semanal</h3><label>Primer día<input class="ep-inp" id="ep-print-week-start" type="date" value="${hoy}"></label><button class="ep-btn" id="ep-print-week">Imprimir semana</button>
            <p id="ep-forecast-error" role="alert"></p></div>`;
        const form=main.querySelector('form'),result=main.querySelector('#ep-forecast-result'),error=main.querySelector('#ep-forecast-error');
        main.querySelector('#ep-print-week').onclick=()=>{try{imprimir(plan,main.querySelector('#ep-print-week-start').value);}catch(e){error.textContent=e.message;}};
        form.onsubmit=async event=>{
            event.preventDefault();error.textContent='';
            const button=form.querySelector('button');button.disabled=true;
            result.textContent='Calculando escenarios…';
            try {
                const options=Object.fromEntries(Object.keys(defaults).map(k=>[k,Number(form.elements[k].value)]));
                const revisions=await PlannerRepository.historialRevisiones();
                if(!main.contains(result)) return;
                const forecast=PlannerForecast.simular(plan,hoy,options);
                const history=PlannerForecast.backtest(revisions,plan.observations || [],hoy,options);
                const load=forecast.load;
                result.innerHTML=`<h3>${esc(forecast.status)}</h3><p>${forecast.viableCount} de ${options.samples} escenarios viables bajo los rangos elegidos. <strong>${esc(forecast.confidence)}</strong>: esta frecuencia no es una probabilidad real de aprobar ni de completar el plan.</p>
                    <p>Método: factores uniformes independientes de duración y capacidad, comunes a todo el horizonte dentro de cada escenario. Semilla ${options.seed}. ${esc(forecast.provenance)} El error de muestreo no incluye la incertidumbre de estos supuestos; todos los escenarios pueden coincidir y aun así equivocarse.</p>
                    <p>Plan base: ${num(load.total)} min programados; margen agregado ${num(load.margin)} min; el día con más carga concentra ${num(load.peakShare*100)} % del trabajo. Un margen positivo global no garantiza cumplir cada plazo.</p>
                    <h3>Riesgos y plazos</h3><pre class="ep-preview-log">${esc(forecast.base.log)}</pre>
                    <ul>${plan.examenes.map(e=>{const deficits=forecast.scenarios.map(s=>s.deficits.filter(d=>d.examenId===e.id).reduce((n,d)=>n+d.minutes,0));const affected=deficits.filter(n=>n>0).length;const label=e.nombre || e.asigNombre || plan.asignaturasPlanificadas.find(a=>a.id===e.asigId)?.nombre || e.id;return `<li>${esc(label)} · ${esc(e.fecha)}: déficit en ${affected} escenarios; máximo ${num(Math.max(0,...deficits))} min en este plazo. Los déficits entre convocatorias no se suman como trabajo único.</li>`;}).join('')}</ul>
                    <details><summary>Carga y margen diario del plan base</summary><table><thead><tr><th>Día</th><th>Trabajo (min)</th><th>Máximo (min)</th><th>Margen (min)</th></tr></thead><tbody>${load.days.map(d=>`<tr><td>${esc(d.date)}</td><td>${num(d.planned)}</td><td>${num(d.maximum)}</td><td>${num(d.margin)}</td></tr>`).join('')}</tbody></table></details>
                    <h3>Validación temporal</h3><p>${esc(history.calibrationStatus)}. Corte: siete días antes de cada examen, usando la última revisión disponible anterior al corte y sesiones conocidas entonces.</p>
                    <p>${history.knownOutcomes} resultados contrastables; ${history.unknownOutcomes} sin evidencia suficiente. Diferencia absoluta media entre estimación y duración registrada: ${history.durationMAE===null?'sin datos':num(history.durationMAE)+' min ('+history.durationSampleCount+' actividades completas)'}. Las sesiones omitidas sesgan esta comparación. ${history.brier===null?'La puntuación requiere al menos 20 resultados conocidos y ejemplos de cumplimiento e incumplimiento.':'Brier descriptivo: '+num(history.brier)+'. No certifica fiabilidad futura.'}</p>
                    <details><summary>Casos históricos</summary>${history.cases.map(c=>`<p>${esc(c.assessmentId)} · corte ${esc(c.cutoff)} · revisión ${esc(c.revision)} · ${c.outcome===null?'Resultado desconocido':c.outcome?'Trabajo acreditado antes del examen':'Trabajo insuficiente con días registrados'}</p>`).join('') || '<p>No hay revisiones anteriores al corte de exámenes pasados.</p>'}</details>
                    <details><summary>Tiempo realizado y estabilidad</summary><p>Solo días transcurridos declarados completamente registrados y con una revisión previa. Cumplimiento de tiempo no equivale a dominio ni a tareas terminadas.</p>
                    ${history.daily.map(d=>`<p>${esc(d.date)}: ${num(d.observed)} / ${num(d.planned)} min; margen frente al máximo ${num(d.realMargin)} min; cumplimiento de tiempo ${d.timeFulfilment===null?'no aplicable':num(d.timeFulfilment*100)+' %'}.</p>`).join('') || '<p>Sin días comparables.</p>'}
                    ${history.stability.map(s=>`<p>Revisión ${esc(s.revision)}: ${s.changed} de ${s.total} tareas automáticas futuras cambiadas.</p>`).join('')}</details>`;
            } catch(e){error.textContent=e.message;result.textContent='No se ha podido completar el análisis.';}
            finally{button.disabled=false;}
        };
    }
    return {render,semanaHTML};
})();
