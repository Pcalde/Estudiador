// Mediciones locales por perfil y por ID estable. El planificador registra sus sesiones aparte.
const Aprendizaje = (() => {
    const key = id => 'estudiador_aprendizaje_1_' + id;
    const cache = new Map();
    const empty = () => ({ms:0, puntos:0, dias:[], estimaciones:[], respuestas:[0,0,0,0]});
    let fallo = false;
    function leer(id) {
        id = String(id);
        if (!cache.has(id)) {
            try {
                const raw = Perfil.local.getItem(key(id));
                cache.set(id, raw ? JSON.parse(raw) : empty());
            } catch {
                if (!fallo) Toast.show('No se pudo leer el registro de aprendizaje.','warning');
                fallo=true;
                cache.set(id,{...empty(), bloqueado:true});
            }
        }
        return cache.get(id);
    }
    function guardar(id,r) {
        if(r.bloqueado) return false;
        cache.set(String(id),r);
        try {
            Perfil.local.setItem(key(id), JSON.stringify(r));
            return true;
        } catch {
            if (!fallo) Toast.show('Sin espacio para guardar el seguimiento. Los últimos cambios solo están en memoria.','warning');
            fallo=true;
            return false;
        }
    }
    const media = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
    function estimacion(c,fecha) {
        if(c?.id == null) return null;
        const r=leer(c.id);
        return fecha && r.actualizada > fecha ? null : media(r.estimaciones);
    }
    function nivel(r) {
        if (r.puntos >= 2 && r.dias.length >= 2) return 'Consolidada';
        if (r.puntos >= 3) return 'Provisional';
        return r.respuestas.some(Boolean) || r.ms ? 'En aprendizaje' : 'Sin mediciones';
    }
    function puntuar(r,nota,ahora,dia) {
        r.respuestas[nota-1]++;
        if (nota===4) {
            r.puntos=Math.max(0,r.puntos-1);
            if (!r.puntos) r.dias=[];
        } else if (r.ultimoPositivo == null || ahora-r.ultimoPositivo>=900000) {
            r.puntos=Math.min(3,r.puntos+(nota===3 ? 0.75 : 1));
            if (!r.dias.includes(dia) && r.dias.length<2) r.dias.push(dia);
            r.ultimoPositivo=ahora;
        }
        if (nivel(r)==='Consolidada' && !r.consolidada) {
            r.consolidada={fecha:dia,ms:r.ms,estimacion:media(r.estimaciones)};
        }
    }

    // Los límites son instantes absolutos. Un callback tardío nunca añade tiempo de descanso.
    let limite=null, tramo=null, manual=false;
    const tarjeta = () => State.get('conceptoActual');
    function cortar(now=Date.now()) {
        if (!tramo) return;
        const ms=Math.max(0,Math.min(now,tramo.fin)-tramo.inicio);
        const id=tramo.id;
        tramo=null;
        if (ms>0) {
            const r=leer(id);
            r.ms+=ms;
            guardar(id,r);
        }
    }
    function sincronizar(now=Date.now()) {
        cortar(now);
        const id=tarjeta()?.id, context=State.get('currentContext');
        const trabajo=limite!==null && limite>now;
        if (id==null || (context && context!=='study') || (!trabajo && !(manual && !document.hidden))) return;
        tramo={id,inicio:now,fin:trabajo ? limite : Infinity};
    }
    function reloj(fin) {
        manual=false;
        limite=fin;
        sincronizar();
        pintar();
    }
    function tiempo(id) {
        return leer(id).ms+(tramo?.id===id ? Math.max(0,Math.min(Date.now(),tramo.fin)-tramo.inicio) : 0);
    }
    function calificar(id,nota) {
        if (id==null) return;
        const ahora=Date.now();
        sincronizar(ahora);
        const r=leer(id);
        puntuar(r,nota,ahora,Domain.getFechaHoy());
        guardar(id,r);
    }
    function corregir(id,ms) {
        if (!Number.isSafeInteger(ms) || ms<0) throw Error('Tiempo no válido.');
        sincronizar();
        const r=leer(id);
        r.ms=ms;
        r.corregido=true;
        guardar(id,r);
    }
    function preparar(cards) {
        const usados=new Set();
        return cards.map((c,i)=>{
            if(c.id==null) throw Error('Hay tarjetas sin identificador. Guarda la asignatura antes de continuar.');
            const base=String(c.Titulo||'Sin título').trim()||'Sin título';
            let titulo=base;
            for(let n=2;usados.has(titulo);n++) titulo=base+' ['+n+']';
            usados.add(titulo);
            return {id:c.id,titulo,contenido:c.Contenido||''};
        });
    }
    function importar(texto,seleccion,modo) {
        let datos;
        try { datos=JSON.parse(texto.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'')); }
        catch { throw Error('JSON no válido. Copia el array completo.'); }
        if(!Array.isArray(datos)||!datos.length) throw Error('Se esperaba una lista de estimaciones.');
        const ids=new Map(seleccion.map(c=>[c.titulo,c.id]));
        const cambios=new Map();
        for(const v of datos) {
            const id=ids.get(v?.Título);
            if(id==null || cambios.has(id) || !Number.isFinite(v.minutos) || v.minutos<=0)
                throw Error('Hay un título desconocido, repetido o sin minutos positivos. No se ha importado nada.');
            cambios.set(id,v.minutos);
        }
        let total=0;
        for(const [id,m] of cambios) {
            const r=leer(id);
            if(modo==='faltan' && r.estimaciones.length) continue;
            const prev=r.estimaciones, anterior=r.actualizada;
            r.actualizada=Domain.getFechaHoy();
            r.estimaciones=modo==='sustituir' ? [m] : [...prev,m];
            if(!guardar(id,r)) {r.estimaciones=prev; r.actualizada=anterior; throw Error('Falta espacio. Se guardaron '+total+' estimaciones.');}
            total++;
        }
        return total;
    }
    const fmt = ms => Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
    const el = id=>document.getElementById('apr-'+id);
    function pintar() {
        const display=el('resumen');
        if(!display) return;
        const id=tarjeta()?.id;
        display.textContent=id==null ? 'Aprendizaje' :
            (tramo?.id===id?'● ':'')+fmt(tiempo(id))+' · '+nivel(leer(id));
    }
    function activar() {
        const evento=({keys})=>{
            if(keys.some(k=>['conceptoActual','nombreAsignaturaActual','currentContext'].includes(k))) {
                sincronizar(); pintar();
            }
        };
        EventBus.on('STATE_CHANGED',evento);
        EventBus.on('STATE_BATCH_CHANGED',evento);
        document.addEventListener('visibilitychange',()=>sincronizar());
        window.addEventListener('pagehide',()=>cortar());
        window.addEventListener('pageshow',()=>sincronizar());
        setInterval(()=>{if(tramo) sincronizar();},15000);
        setInterval(()=>{if(tramo) pintar();},1000);
        pintar();
    }
    return {leer, guardar, nivel, estimacion, calificar, puntuar, reloj, sincronizar, tiempo, corregir,
        preparar, importar, activar, pintar, manual:()=>manual, alternar(){
            if(State.get('isRunning') || State.get('currentMode')!=='work') return;
            manual=!manual; sincronizar(); pintar();
        }};
})();
