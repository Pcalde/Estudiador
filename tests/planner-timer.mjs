import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

let now=0, tick;
const values={currentMode:'work',pomoSettings:{work:1,short:5},timeLeft:60,taskList:[]};
const events=[];
const ctx=vm.createContext({
    window:{},document:{title:''},Date:{now:()=>now},
    State:{get:key=>values[key],set:(key,value)=>values[key]=value},
    UI:new Proxy({},{get:()=>()=>{}}),
    EventBus:{emit:(name,payload)=>events.push({name,payload})},
    Domain:{resolverAsignaturaDeTarea:()=> 'Curso',getFechaHoy:()=> '2026-11-24'},
    PlannerTracking:{selectorPomodoro(){},contextoPomodoro:()=>({id:'session',activityId:'activity'})},
    setInterval:fn=>{tick=fn;return 1;},clearInterval(){},clearTimeout(){},setTimeout(){}
});
vm.runInContext(readFileSync(new URL('../src/js/timer.js',import.meta.url),'utf8'),ctx);
const timer=vm.runInContext('Timer',ctx);
timer.toggle();
now=20000;timer.toggle(); // 20 segundos de trabajo.
now=120000;timer.toggle(); // La pausa de 100 segundos no cuenta.
now=300000;tick(); // Callback retrasado después de los 40 segundos restantes.
const finished=events.filter(e=>e.name==='pomodoro:finished');
assert.equal(finished.length,1);
assert.equal(finished[0].payload.plannerSession.durationMinutes,1);
assert.equal(finished[0].payload.plannerSession.activityId,'activity');
timer.setMode('work');timer.toggle();now+=10000;timer.saltar();
assert.equal(events.filter(e=>e.name==='pomodoro:finished').length,1);
console.log('OK E3: Pomodoro excluye pausas y retrasos del callback; saltar no registra un ciclo completo.');


timer.setMode('work');
timer.ajustarIntervalo(-5);assert.equal(values.timeLeft,60);
timer.ajustarIntervalo(5);assert.equal(values.timeLeft,360);
timer.toggle();now+=3250;tick();
timer.ajustarIntervalo(-1);assert.equal(values.timeLeft,297);
now+=750;tick();assert.equal(values.timeLeft,296);
timer.toggle();timer.ajustarIntervalo(1);assert.equal(values.timeLeft,356);
timer.toggle();now+=1000;tick();assert.equal(values.timeLeft,355);
timer.ajustarIntervalo(-5);assert.equal(values.timeLeft,60);
now+=20000;tick();timer.ajustarIntervalo(-1);assert.equal(values.timeLeft,40);
timer.setMode('short');timer.ajustarIntervalo(1);assert.equal(values.timeLeft,360);
timer.setMode('work');assert.equal(values.timeLeft,60);
assert.equal(values.pomoSettings.short,5);
console.log('OK ajustes en marcha, pausa y descanso sin cambiar los valores predeterminados');
