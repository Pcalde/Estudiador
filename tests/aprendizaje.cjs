const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
let now=0,tick;
const callbacks={},data=new Map(),eventos={};
const state={currentMode:'work',pomoSettings:{work:1,short:2},timeLeft:60,taskList:[],currentContext:'study',conceptoActual:{id:'A'}};
const ctx=vm.createContext({
    Date:{now:()=>now}, setInterval:f=>{tick=f;return 1},clearInterval(){},clearTimeout(){},setTimeout(){},
    document:{hidden:false,addEventListener:(k,f)=>callbacks[k]=f,getElementById:()=>null},
    window:{addEventListener:(k,f)=>callbacks[k]=f},
    Perfil:{local:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}},
    State:{get:k=>state[k],set(k,v){state[k]=v;eventos.STATE_CHANGED?.({keys:[k]})}},
    EventBus:{on:(k,f)=>eventos[k]=f,emit(){}},
    UI:new Proxy({},{get:()=>()=>{}}),Domain:{getFechaHoy:()=>'2026-12-27'}
});
function load(name){return vm.runInContext(fs.readFileSync('src/js/'+name+'.js','utf8'),ctx)}
load('aprendizaje');load('timer');
const a=vm.runInContext('Aprendizaje',ctx),t=vm.runInContext('Timer',ctx);
a.activar();
now=5000;assert.equal(a.tiempo('A'),0);
t.toggle();
now+=13000;ctx.State.set('conceptoActual',{id:'B'});
now+=2000;t.toggle();now+=70000;
assert.equal(a.tiempo('A'),13000);assert.equal(a.tiempo('B'),2000);
t.toggle();now+=5000;ctx.State.set('currentContext','exam');
now+=4000;ctx.State.set('currentContext','study');
ctx.document.hidden=true;callbacks.visibilitychange();now+=100000;tick();
assert.equal(a.tiempo('B'),43000);
assert.equal(state.currentMode,'short');
t.toggle();now+=7000;t.toggle();assert.equal(a.tiempo('B'),43000);
t.setMode('work');ctx.document.hidden=false;a.alternar();now+=12000;
ctx.document.hidden=true;callbacks.visibilitychange();now+=9000;
assert.equal(a.tiempo('B'),55000);a.corregir('B',42000);assert.equal(a.tiempo('B'),42000);
assert.throws(()=>a.corregir('B',-10));
const r=a.leer('A');
a.puntuar(r,1,0,'lunes');a.puntuar(r,1,899999,'lunes');assert.equal(r.puntos,1);
a.puntuar(r,2,900000,'lunes');a.puntuar(r,1,1800000,'lunes');
assert.equal(a.nivel(r),'Provisional');
a.puntuar(r,4,1800001,'lunes');assert.equal(r.puntos,2);
a.puntuar(r,3,86400000,'martes');assert.equal(r.puntos,2.75);assert.equal(a.nivel(r),'Consolidada');
const cards=[{id:'A',Titulo:'Límite'},{id:'B',Titulo:'Límite'}],lote=a.preparar(cards);
const importar=(ms,modo)=>a.importar(JSON.stringify(lote.map((c,i)=>({Título:c.titulo,minutos:ms[i]}))),lote,modo);
importar([1,75],'media');importar([3,85],'media');assert.equal(a.estimacion(cards[1]),80);
assert.throws(()=>importar([5,-2],'media'));assert.equal(a.estimacion(cards[0]),2);
importar([2,4],'faltan');assert.equal(a.estimacion(cards[1]),80);
importar([3,95],'sustituir');assert.equal(a.estimacion(cards[1]),95);
console.log('OK reparto y pausas, cambio de contexto, fin tardío, registro manual, puntuación e importaciones');
