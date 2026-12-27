import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({structuredClone,window:{}});
for(const f of ['domain','planner-model','planner-estimator','planner-observations','planner-weights','planner-adaptive','planner-engine','planner-forecast'])
    vm.runInContext(readFileSync(new URL('../src/js/'+f+'.js',import.meta.url),'utf8'),ctx);
const [E,W,A,F]=vm.runInContext('[PlannerEngine,PlannerWeights,PlannerAdaptive,PlannerForecast]',ctx);
const day='2026-05-01', date=i=>'2026-05-'+String(i).padStart(2,'0');
function fixture(demands,deadlines,capacity=60) {
    return {preferences:{adaptive:true,reserveFraction:0},pomodoroConversion:{minutes:60},
        dailyCapacities:{regularCourse:capacity/60,weekend:capacity/60,examSeason:capacity/60},
        asignaturasPlanificadas:demands.map((m,i)=>({id:'s'+i,nombre:'S'+i,temas:[{id:'t'+i,nombre:'T',pomosEstimados:m/60}]})),
        examenes:deadlines.map((d,i)=>({id:'e'+i,asigId:'s'+i,fecha:date(d)})),
        activities:demands.map((m,i)=>({id:'a'+i,subjectId:'s'+i,topicId:'t'+i,type:'st_study',estimateMinutes:m,assessmentIds:['e'+i],dependsOn:[]})),
        schedule:{},observations:[]};
}
const tasks=r=>Object.values(r.scheduleGenerado).flat().filter(t=>!t.reviewReserve);
const run=(p,b={})=>E.generar(p,day,b);
const p=fixture([60],[12],45);
p.asignaturasPlanificadas[0].temas[0].source={libraryKey:'x',cardIds:['c','d']};
const b={x:[{id:'c',Apartado:'Teorema'},{id:'d',Apartado:'Demot'}]};
const ev=(id,phase,value,d,ids=['c'])=>W.validarRatingEvent({id,phase,value,timestamp:date(d),scope:'topic',cardIds:ids,topicId:'t0',subjectId:'s0'});
p.ratingEvents=[ev('1','pre',5,1)];
const r=run(p,b);
assert.equal(r.status,'viable',r.log);
assert(tasks(r).length>=2);
assert(tasks(r).every(t=>t.cardIds.includes('c')&&t.cardIds.includes('d')));
assert.equal(tasks(r).reduce((s,t)=>s+t.plannedMinutes,0),r.uniqueWorkRemainingMinutes);
assert.equal(W.resolveCardDifficulty(b.x[1],'t0',W.indexRatings(p.ratingEvents),undefined,'s0').value,null);
assert.equal(W.extractCalibrationPairs([...p.ratingEvents,ev('2','post',3,2),ev('3','pre',2,3),ev('4','post',1,4)]).length,2);
assert.equal(W.computePace([{workType:'first_look',durationMinutes:5,workUnitsCompleted:3}]).tau,15);
assert.equal(W.computePace([{date:day,durationMinutes:5,workUnitsCompleted:0}],date(20)).bufferedMinutes,5);
const f=F.simular(p,day,{library:b,samples:1,durationMin:4,durationMax:4,capacityMin:0.2,capacityMax:0.2});
assert.equal(f.viableCount,0);
const fixed=fixture([120],[9]);
fixed.schedule[date(6)]=[{idTarea:'fixed',activityId:'a0',asigId:'s0',temaId:'t0',plannedMinutes:60,locked:true,status:'pending'}];
assert.equal(tasks(run(fixed)).reduce((n,t)=>n+t.plannedMinutes,0),120);
assert.equal(run(fixed).scheduleGenerado[date(6)].length,1);
const same=fixture([50,65],[3,3]);
assert.equal(run(same).degradationLevel,2);
assert.equal(run(same).status,'viable');
const dep=fixture([50,65],[3,4]);
dep.activities[1].dependsOn=['a0'];dep.activities[1].minGapDays=2;
assert.notEqual(run(dep).status,'viable');
const huge=fixture([500],[12]);
assert(run(huge).horizonGlobal.mandatory5d.e0>0);
assert(Object.keys(run(huge).scheduleGenerado).every(d=>d<date(6)));
assert(!A.shouldUpdate({schedule:{[day]:[{plannedMinutes:200,status:'pending',idTarea:'t'}]},observations:[{date:day,taskId:'t',durationMinutes:20}]},{degradationLevel:0,scheduleGenerado:{[day]:[{plannedMinutes:180}]}},day,'intraday'));
// Oráculo exhaustivo: repartir unidades de 30 minutos entre dos asignaturas en cada día útil.
function exact(a,b,x,y,d=1) {
    if(!a&&!b) return true;
    if((a&&d>=x)||(b&&d>=y)) return false;
    if(d===x||d===y) return exact(a,b,x,y,d+1);
    return !!((a&&exact(a-1,b,x,y,d+1))||(b&&exact(a,b-1,x,y,d+1)));
}
let count=0;
for(let a=1;a<=4;a++) for(let b=1;b<=4;b++) for(let x=2;x<=7;x++) for(let y=2;y<=7;y++) {
    const z=run(fixture([30*a,30*b],[x,y],30));
    assert.equal(z.status==='viable',exact(a,b,x,y),JSON.stringify({a,b,x,y,log:z.log}));
    count++;
}
console.log('OK adaptativo, comparación exacta en',count,'casos divisibles');
// Adaptador de almacenamiento en memoria para probar la cola y la lógica del repositorio.
const values=new Map();
let rev=0;
ctx.DB={init:async()=>({transaction(){
    const tx={objectStore:()=>({
        get(key){const req={result:structuredClone(values.get(key))};queueMicrotask(()=>req.onsuccess?.());return req;},
        put(entry){values.set(entry.key,structuredClone(entry));}
    }),abort(){tx.cancelled=true;tx.onabort();}};
    setImmediate(()=>{if(!tx.cancelled) tx.oncomplete();});
    return tx;
}})};
ctx.Perfil={local:{getItem:()=>null}};
ctx.State={get:()=>b,set(){}};
ctx.DataIO={nuevoId:()=>String(++rev)};
ctx.EventBus={emit(){}};
for(const name of ['planner-import','planner-repository'])
    vm.runInContext(readFileSync(new URL('../src/js/'+name+'.js',import.meta.url),'utf8'),ctx);
const [repo,imp,D]=vm.runInContext('[PlannerRepository,PlannerImport,Domain]',ctx);
const parsed=imp.desdeBiblioteca(await repo.abrir(),b,'x');
const today=D.getFechaHoy();
const after=D.parseDateSafe(today);after.setDate(after.getDate()+9);
parsed.preferences.adaptive=true;
parsed.examenes=[{id:'ex',asigId:parsed.asignaturasPlanificadas[0].id,fecha:D.toISODateString(after)}];
parsed.activities[0].assessmentIds=['ex'];
await repo.guardar(parsed).confirmacion;
const first=await repo.replanificar(today);
assert(first.schedule[today][0].cardIds.includes('c'));
const event={id:'rating',phase:'pre',scope:'topic',cardIds:['c'],topicId:parsed.activities[0].topicId,subjectId:parsed.activities[0].subjectId,value:5};
await repo.registrarValoracion(event);
await repo.registrarSesion({id:'s',source:'manual',sourceEventId:'s',date:today,durationMinutes:5,
    progress:'none',workType:'first_look',activityId:parsed.activities[0].id});
const second=await repo.replanificar(today);
const opened=await repo.abrir();
assert.equal(opened.ratingEvents.length,1);
assert.equal(opened.observations[0].workType,'first_look');
assert.equal(opened.revision,second.revision);
assert.equal(W.computePace(opened.observations).tau,15);
assert.equal(JSON.stringify(opened.schedule),JSON.stringify(second.schedule));
assert.equal(E.generar(opened,today,b).status,'viable');
console.log('OK repositorio, importación, valoración, guardado y reapertura con almacenamiento simulado');

ctx.Aprendizaje={estimacion:c=>c.id==='c'?10:75};
const estimado=run(p,b);
assert.equal(estimado.uniqueWorkRemainingMinutes,85);
assert.ok(Math.abs(W.examMetrics(p,p.examenes[0],b,day).pendingMinutes-85)<1e-6);
console.log('OK previsión externa de 10 + 75 minutos en calendario y métricas');
