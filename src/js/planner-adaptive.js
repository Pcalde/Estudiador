// Planificación móvil. Se construye un calendario testigo hasta el último examen.
// Sólo los primeros cinco días se publican. El resto verifica que el reparto puede continuar.
const PlannerAdaptive = (() => {
    const sum = (rows,fn)=>rows.reduce((s,x)=>s+fn(x),0);
    function move(day,n) {
        const d=Domain.parseDateSafe(day);
        if (!d || Domain.toISODateString(d)!==day) throw Error('Fecha inválida');
        d.setDate(d.getDate()+n);
        return Domain.toISODateString(d);
    }
    function generate(plan,today,library,options={}) {
        const stop=move(today,5);
        const exams=plan.examenes.filter(e=>e.fecha>=today).sort((a,b)=>a.fecha.localeCompare(b.fecha));
        const days=[];
        for(let d=today; d<=exams.at(-1)?.fecha; d=move(d,1)) {
            if(days.length>=730) throw Error('El horizonte adaptativo admite hasta 730 días.');
            days.push(d);
        }
        const observations=(plan.observations||[]).filter(o=>o.date<=today);
        const pace=PlannerWeights.computePace(observations,today);
        const ratings=PlannerWeights.indexRatings(plan.ratingEvents,today);
        const factor=options.durationFactor??1;
        const fixed={},issues=[],caps={},targets={},used={},done=[],pending=[];
        for(const [d,ts] of Object.entries(plan.schedule)) {
            const keep=ts.filter(t=>d<today || !t.isAuto || t.locked || t.status!=='pending');
            if(keep.length) fixed[d]=keep;
            for(const t of keep) {
                if(t.status==='completed' && d<=today) done.push({...t,d});
                if(t.status==='pending' && d>=today) pending.push({...t,d});
            }
        }
        for(const d of days) {
            caps[d]=PlannerEngine.capacidadMinutos(plan,d);
            targets[d]=PlannerEngine.capacidadMinutos(plan,d,true)*(1-plan.preferences.reserveFraction);
            const obs=observations.filter(o=>o.date===d);
            used[d]=sum(fixed[d]||[],t=>t.status==='failed'?0:
                Math.max(0,t.plannedMinutes-sum(obs.filter(o=>o.taskId===t.idTarea),o=>o.durationMinutes)))+
                sum(obs,o=>o.durationMinutes);
            if(used[d]>caps[d]+1e-6) issues.push(d+' · La carga fija o registrada supera la capacidad.');
        }
        const jobs=[],seen=new Set();
        if(!exams.length) issues.push('Falta una convocatoria vigente.');
        const rank=a=>exams.findIndex(e=>a.assessmentIds.includes(e.id));
        for(const a of plan.activities.filter(a=>!a.archived).sort((a,b)=>rank(a)-rank(b))) {
            const e=exams.find(e=>a.assessmentIds.includes(e.id)&&e.asigId===a.subjectId);
            if(!e) {
                if(!plan.examenes.some(x=>a.assessmentIds.includes(x.id)&&x.asigId===a.subjectId))
                    issues.push(a.id+' · Falta asociar una convocatoria.');
                continue;
            }
            const s=plan.asignaturasPlanificadas.find(x=>x.id===a.subjectId);
            const t=s?.temas.find(x=>x.id===a.topicId);
            if(!t) {issues.push(a.id+' · Falta el tema.');continue;}
            const src=t.source, groups=[];
            const review=a.type==='st_rev';
            const hard=PlannerEngine.capacidadMinutos(plan,e.fecha)>0 ? e.fecha : move(e.fecha,-1);
            const locked=pending.filter(x=>x.activityId===a.id).sort((x,y)=>x.d.localeCompare(y.d));
            const past=done.filter(x=>x.activityId===a.id && (!e.cycleStartDate || x.d>=e.cycleStartDate));
            const cardMode=a.type==='st_study' && src?.cardIds?.length;
            let total=a.estimateMinutes, remaining=null;
            if(cardMode && Array.isArray(library[src.libraryKey])) {
                const ids=new Set(src.cardIds.map(String));
                const cards=library[src.libraryKey].filter(c=>ids.has(String(c.id)));
                if(cards.length!==ids.size) issues.push(t.nombre+' · Revisa las tarjetas ausentes o repetidas.');
                const covered=new Set(observations.filter(o=>o.activityId===a.id && o.workType!=='first_look' &&
                    (!e.cycleStartDate || o.date>=e.cycleStartDate)).flatMap(o=>o.cardIdsCovered||[]));
                const complete=observations.some(o=>o.activityId===a.id && o.progress==='complete' &&
                    o.workType!=='first_look' && (!e.cycleStartDate || o.date>=e.cycleStartDate));
                const minutos = c => (typeof Aprendizaje === 'undefined' ? null : Aprendizaje.estimacion(c,today))
                    ?? PlannerWeights.cardWeight(c,t.id,ratings,undefined,s.id).w*pace.tau;
                total=0;
                for(const g of PlannerWeights.buildAtomicCardGroups(cards,t.id,ratings,e.cycleStartDate,undefined,s.id)) {
                    const members=g.cards.filter(c=>{
                        const key=JSON.stringify([src.libraryKey,String(c.id),e.cycleStartDate||'']);
                        if(seen.has(key)) return false;
                        seen.add(key);
                        total+=minutos(c);
                        return !complete && !covered.has(String(c.id)) && !PlannerWeights.isCardCovered(c,e.cycleStartDate,today);
                    });
                    if(members.length) groups.push({ids:members.map(c=>String(c.id)),
                        minutes:Math.ceil(factor*sum(members,minutos))});
                }
                // Restar sólo trabajo identificado. Una tarjeta larga puede ocupar varias sesiones.
                for(const task of past) consume(groups,task.plannedMinutes,task.cardIds);
                remaining=sum(groups,g=>g.minutes);
            } else if(total!=null) {
                const credit=PlannerObservations.credito({...plan,observations:observations.filter(o=>!e.cycleStartDate||o.date>=e.cycleStartDate)},a,today,null,e.id);
                remaining=Math.ceil(Math.max(0,total-credit-sum(past,x=>x.plannedMinutes))*factor);
                if(remaining) groups.push({ids:[],minutes:remaining});
            } else issues.push(t.nombre+' · Falta estimación o biblioteca.');
            for(const x of locked) {
                if(x.d>hard) issues.push(x.d+' · Sesión fijada fuera de plazo.');
                else consume(groups,x.plannedMinutes,x.cardIds);
            }
            jobs.push({a,e,s,t,groups,review,hard,remaining,total,locked,
                need:sum(groups,g=>g.minutes),last:locked.at(-1)?.d || past.map(p=>p.d).sort().at(-1) ||
                    observations.filter(o=>o.activityId===a.id && o.progress==='complete').map(o=>o.date).sort().at(-1)});
        }
        if(!jobs.length) issues.push('No hay actividades vigentes para planificar.');
        const byId=new Map(jobs.map(j=>[j.a.id,j]));
        for(const j of jobs) for(const id of j.a.dependsOn)
            if(!byId.has(id)) issues.push(j.t.nombre+' · Prerrequisito sin actividad vigente.');
        for(const x of pending) if(x.activityId && !byId.has(x.activityId)) issues.push(x.d+' · Revisa la actividad de la sesión fija.');

        function consume(groups,n,ids) {
            for(const g of groups) {
                if(ids?.length && g.ids.length && !g.ids.some(id=>ids.includes(id))) continue;
                const m=Math.min(n,g.minutes);
                g.minutes-=m; n-=m;
                if(n<=0) break;
            }
        }

        function attempt(level,balanced) {
            const free={},schedule=structuredClone(fixed),errors=[],reserved={},prefixSlacks=[];
            const rows=jobs.map(j=>({...j,left:j.need,queue:structuredClone(j.groups.filter(g=>g.minutes)),
                limit:j.review||level===2?j.hard:move(j.e.fecha,-3)}));
            const map=new Map(rows.map(j=>[j.a.id,j]));
            // Propagar los plazos hacia los prerrequisitos, incluida la separación mínima.
            function tighten(j,limit) {
                if(!j || j.tight && j.limit<=limit) return;
                j.tight=true;
                if(limit<j.limit) j.limit=limit;
                const first=j.locked[0]?.d;
                for(const id of j.a.dependsOn) tighten(map.get(id),move(first && first<j.limit?first:j.limit,-j.a.minGapDays));
            }
            for(const j of rows) if(j.need || j.locked.length) tighten(j,j.limit);
            for(const d of days) free[d]=Math.max(0,Math.floor((level?caps[d]:targets[d])-used[d]));
            // Reservas opcionales. Un repaso explícito ya figura como trabajo real.
            for(const e of exams) {
                const group=rows.filter(j=>j.e===e);
                if(!group.length || group.some(j=>j.review)) continue;
                let wanted=Math.max(0,Math.ceil(.30*sum(group,j=>j.total||0))-
                    sum([...done,...pending].filter(t=>t.reviewReserve&&t.examenId===e.id),t=>t.plannedMinutes));
                for(const offset of [1,2]) {
                    const d=move(e.fecha,-offset);
                    if(!free[d] || fixed[d]?.some(t=>t.reviewReserve&&t.examenId===e.id)) continue;
                    const m=Math.min(wanted,free[d],Math.floor(caps[d]*(offset===1?1:.8)));
                    if(m>0) (reserved[d]??=[]).push({e,m});
                    if(level<2) free[d]-=m;
                    wanted-=m;
                }
            }
            const mandatory=new Map(),quota=new Map();
            for(const e of exams) {
                const group=rows.filter(j=>j.e===e);
                const deadline=level===2||!group.some(j=>!j.review)?group[0]?.hard:move(e.fecha,-3);
                if(!deadline) continue;
                const until=rows.filter(j=>j.limit<=deadline);
                const demand=sum(until,j=>j.need);
                const available=sum(days.filter(d=>d<=deadline),d=>free[d]);
                prefixSlacks.push({examenId:e.id,cutoffDate:deadline,slack:available-demand});
                // Cota individual necesaria. Las restricciones conjuntas se verifican con el calendario completo.
                const minimum=Math.max(0,sum(group.filter(j=>j.limit<=deadline),j=>j.need)-
                    sum(days.filter(d=>d>=stop && d<=deadline),d=>free[d]));
                mandatory.set(e.id,minimum);
                quota.set(e.id,0);
            }
            function ready(j,d) {
                return j.a.dependsOn.every(id=>{
                    const p=map.get(id);
                    return p && p.remaining!==null && !p.left && (!p.last || move(p.last,j.a.minGapDays)<=d);
                });
            }
            const suffix=[0];
            for(const d of days.slice().reverse()) suffix.unshift(suffix[0]+free[d]);
            const pos=new Map(days.map((d,i)=>[d,i]));
            for(const [i,d] of days.entries()) {
                const tasks=[...(schedule[d]||[])],subjects=new Set(tasks.map(t=>t.asigId));
                const previous=new Set((plan.schedule[d]||[]).map(t=>t.activityId));
                while(free[d]>0) {
                    const candidates=rows.filter(j=>j.left>0 && d<=j.limit && ready(j,d));
                    if(!candidates.length) break;
                    for(const j of candidates) {
                        const capacity=suffix[i]-suffix[(pos.get(j.limit)??i)+1];
                        j.pressure=j.left/Math.max(1,capacity);
                        j.must=d<stop && mandatory.get(j.e.id)>quota.get(j.e.id);
                        j.switchCost=subjects.size>=2 && !subjects.has(j.s.id)?1:0;
                    }
                    candidates.sort((x,y)=>balanced &&
                        (Number(y.must)-Number(x.must)||x.switchCost-y.switchCost||
                         Number(previous.has(y.a.id))-Number(previous.has(x.a.id))||y.pressure-x.pressure)
                        ||x.limit.localeCompare(y.limit)||y.pressure-x.pressure);
                    const j=candidates[0], ids=[];
                    let n=0;
                    // Los minutos de una fracción conservan los mismos identificadores hasta agotar el grupo.
                    while(j.queue.length && n<Math.min(75,free[d])) {
                        const g=j.queue[0];
                        if(n && n+g.minutes>Math.min(75,free[d])) break;
                        const part=Math.min(g.minutes,75-n,free[d]-n);
                        ids.push(...g.ids);
                        n+=part; g.minutes-=part;
                        if(g.minutes<=0) j.queue.shift();
                    }
                    if(!n) throw Error('No se pudo conservar la cola de estudio.');
                    let id='mov_'+encodeURIComponent(JSON.stringify([d,j.a.id,tasks.length]));
                    while(tasks.some(t=>t.idTarea===id)) id+='+';
                    const reasons=[{code:'DEADLINE',text:'Plazo de trabajo '+j.limit}];
                    if(j.must) reasons.push({code:'QUOTA',text:'Faltan minutos que no caben después del quinto día.'});
                    if(j.a.dependsOn.length) reasons.push({code:'READY',text:'Los prerrequisitos están cubiertos o programados antes.'});
                    if(j.queue[0]?.ids.some(x=>ids.includes(x))) reasons.push({code:'CONTINUE',text:'El grupo continúa en otro bloque.'});
                    tasks.push({idTarea:id,activityId:j.a.id,asigId:j.s.id,asigNombre:j.s.nombre,temaId:j.t.id,
                        temaNombre:j.t.nombre,color:j.s.color,examenId:j.e.id,assessmentIds:j.a.assessmentIds,
                        studyTypeId:j.a.type,cardIds:ids,plannedMinutes:n,pomosAsignados:n/plan.pomodoroConversion.minutes,
                        appliedObservationIds:observations.filter(o=>o.activityId===j.a.id).map(o=>o.id),
                        status:'pending',isAuto:true,reasons});
                    subjects.add(j.s.id);
                    free[d]-=n; j.left-=n;
                    if(!j.last||j.last<d) j.last=d;
                    if(d<stop) quota.set(j.e.id,quota.get(j.e.id)+n);
                }
                for(const {e,m} of reserved[d]||[]) {
                    const minutes=level===2?Math.min(m,free[d]):m;
                    if(!minutes) continue;
                    if(level===2) free[d]-=minutes;
                    const j=rows.find(x=>x.e===e);
                    tasks.push({idTarea:'rev_'+encodeURIComponent(e.id)+'_'+d,asigId:j.s.id,asigNombre:j.s.nombre,examenId:e.id,
                        temaNombre:'Repaso general',studyTypeId:'st_rev',isAuto:true,reviewReserve:true,status:'pending',
                        plannedMinutes:minutes,pomosAsignados:minutes/plan.pomodoroConversion.minutes,
                        reasons:[{code:'REVIEW',text:'Reserva flexible antes del examen.'}]});
                }
                if(tasks.length) schedule[d]=tasks;
            }
            for(const j of rows) {
                for(const x of j.locked) if(!ready(j,x.d)) errors.push(x.d+' · Dependencia de sesión fija incumplida.');
                if(j.last && j.last>j.limit && j.locked.length && !j.review) errors.push('Revisa el plazo de '+j.t.nombre);
            }
            for(const [id,n] of mandatory) if(quota.get(id)<n) errors.push(id+' · Cuota mínima de cinco días sin cubrir.');
            return {schedule,rows,errors,level,quota,mandatory,prefixSlacks,missing:sum(rows,j=>j.left)};
        }
        let best;
        outer: for(const level of [0,1,2]) for(const balanced of [true,false]) {
            const r=attempt(level,balanced);
            if(!best || r.missing<best.missing || (r.missing===best.missing && r.errors.length<best.errors.length)) best=r;
            if(!r.missing && !r.errors.length) break outer;
        }
        const {schedule,rows,errors,quota,mandatory,prefixSlacks}=best;
        const witness=Object.entries(schedule).flatMap(([date,ts])=>ts.map(t=>({...t,date})));
        const auto=witness.filter(t=>t.isAuto&&!t.locked&&t.status==='pending'&&t.date>=today&&!t.reviewReserve);
        // Verificación independiente de la política de ordenación.
        for(const j of rows) {
            const ts=auto.filter(t=>t.activityId===j.a.id);
            if(Math.abs(sum(ts,t=>t.plannedMinutes)+j.left-j.need)>1e-6 ||
                ts.some(t=>t.date>j.hard || j.groups.some(g=>g.ids.length)&&!t.cardIds.length))
                errors.push('Inconsistencia de trabajo en '+j.t.nombre);
        }
        for(const d of days) {
            const added=sum(witness.filter(t=>t.date===d&&t.isAuto&&!t.locked&&t.status==='pending'),t=>t.plannedMinutes);
            if(added+used[d]>caps[d]+1e-6) errors.push('Exceso de capacidad el '+d);
        }
        const deficits=rows.filter(j=>j.left>0).map(j=>({activityId:j.a.id,examenId:j.e.id,asigId:j.s.id,
            temaId:j.t.id,nombre:j.t.nombre,minutes:j.left,pomos:j.left/plan.pomodoroConversion.minutes,
            cardIds:j.queue.flatMap(g=>g.ids),motivo:'Trabajo sin asignar'}));
        const conflicts=[...new Set([...issues,...errors])];
        const shortage=Math.max(0,...days.map(d=>sum(rows.filter(j=>j.hard<=d),j=>j.need)-
            sum(days.filter(x=>x<=d),x=>Math.max(0,caps[x]-used[x]))));
        const status=issues.length?'revisar':shortage?'capacidad_insuficiente':errors.length||deficits.length?'sin_solucion_encontrada':'viable';
        const level=shortage?3:best.level;
        const replanReasons=[level===0?'Se mantiene el margen diario.':level===1?'Se usa la capacidad máxima disponible.':
            level===2?'Se flexibilizan los repasos y el plazo de contenido nuevo.':'Faltan al menos '+Math.ceil(shortage)+' min según la carga estimada.'];
        const scheduleGenerado=Object.fromEntries(Object.entries(schedule).filter(([d])=>d<stop || fixed[d]).map(([d,ts])=>[d,d<stop?ts:fixed[d]]));
        const uniqueWorkByActivity=jobs.map(j=>({activityId:j.a.id,remainingMinutes:j.remaining}));
        return {scheduleGenerado,deficits,conflictos:conflicts,deficit:sum(deficits,d=>d.pomos),uniqueWorkByActivity,
            uniqueWorkRemainingMinutes:sum(jobs,j=>j.remaining||0),unknownActivityCount:jobs.filter(j=>j.remaining===null).length,
            excedido:status!=='viable',sinHolgura:level>=1,degradationLevel:level,status,pace,replanReasons,
            examMetrics:exams.map(e=>PlannerWeights.examMetrics(plan,e,library,today,pace)),
            horizonGlobal:{prefixSlacks,mandatory5d:Object.fromEntries(mandatory),quotas5d:Object.fromEntries(quota),
                projectedMinutes:Object.fromEntries(days.map(d=>[d,sum(schedule[d]||[],t=>t.plannedMinutes)])),
                deferredMinutes:sum(auto.filter(t=>t.date>=stop),t=>t.plannedMinutes),shortage},
            log:['Plan móvil de cinco días · '+status.replaceAll('_',' '),...replanReasons,...conflicts,
                ...deficits.map(x=>x.nombre+' · '+Math.ceil(x.minutes)+' min sin asignar')].join('\n')};
    }
    function shouldUpdate(plan,result,day,trigger) {
        if(trigger!=='intraday'||result.degradationLevel>(plan.lastDegradationLevel||0)) return true;
        const tasks=plan.schedule[day]||[], obs=(plan.observations||[]).filter(o=>o.date===day);
        const expected=sum(tasks,t=>t.plannedMinutes);
        const future=Object.entries(plan.schedule).filter(([date])=>date>=day).flatMap(([,ts])=>ts);
        const revisedTasks=Object.entries(result.scheduleGenerado).filter(([date])=>date>=day).flatMap(([,ts])=>ts);
        if(obs.some(o=>o.workType==='first_look') && future.some(t=>t.cardIds?.length &&
            !revisedTasks.some(x=>x.idTarea===t.idTarea&&x.plannedMinutes===t.plannedMinutes&&JSON.stringify(x.cardIds)===JSON.stringify(t.cardIds)))) return true;
        const revised=sum(result.scheduleGenerado[day]||[],t=>t.plannedMinutes);
        if(Math.abs(revised-expected)>expected*.25) return true;
        const completed=tasks.filter(t=>t.status==='completed'||obs.some(o=>o.taskId===t.idTarea&&o.progress==='complete'));
        const spent=sum(obs,o=>o.durationMinutes);
        const remaining=sum(tasks.filter(t=>!completed.includes(t)&&t.status==='pending'),
            t=>Math.max(0,t.plannedMinutes-sum(obs.filter(o=>o.taskId===t.idTarea),o=>o.durationMinutes)));
        return obs.some(o=>o.dayComplete||o.progress==='complete') || spent+remaining>expected*1.25;
    }
    return {generate,shouldUpdate};
})();
