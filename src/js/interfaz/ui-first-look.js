// Lectura aislada del evaluador FSRS. El diálogo no sustituye ni califica la cola de estudio.
const UIFirstLook=(()=>{
    async function open(task=null,post=false) {
        if(document.getElementById('ep-look')) return;
        if(Perfil.local.getItem('estudiador_planner_borrador')) throw Error('Guarda o recupera el borrador antes de valorar.');
        if(State.get('isRunning')) throw Error('Pausa el temporizador para contabilizar la lectura por separado.');
        const plan=await PlannerRepository.abrir();
        const key=task ? plan.asignaturasPlanificadas.find(s=>s.id===task.asigId)?.temas.find(t=>t.id===task.temaId)?.source?.libraryKey
            :State.get('nombreAsignaturaActual');
        const cards=State.get('biblioteca')?.[key]||[];
        const ids=task?.cardIds || cards.map(c=>String(c.id));
        const pool=cards.filter(c=>ids.includes(String(c.id))).sort((a,b)=>a.IndiceGlobal-b.IndiceGlobal);
        if(!pool.length) throw Error('No hay tarjetas disponibles para esta selección.');
        const d=document.createElement('dialog');
        d.id='ep-look';
        d.style.cssText='max-width:min(580px,90vw);max-height:85vh;background:var(--card-bg);color:var(--text-main);border:1px solid var(--border);border-radius:14px;padding:24px';
        d.innerHTML=`<h2>${post?'Dificultad tras el estudio':'Primera Vista'}</h2><p></p><h3></h3>
            <article style="white-space:pre-wrap;max-height:35vh;overflow:auto"></article>
            <p>1 · Muy fácil &nbsp; 3 · Normal &nbsp; 5 · Muy difícil</p>
            <label><input type="checkbox"> Aplicar al resto del tema en la selección</label>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin:15px 0"></div>
            <small role="status"></small><footer><button class="ep-btn">Terminar</button></footer>`;
        document.body.append(d);
        const status=d.querySelector('small'),all=d.querySelector('input');
        const sessionId=DataIO.nuevoId();
        let recorded=false;
        let queue=pool.slice(),busy=false,started=performance.now(),elapsed=0;
        function tick() {
            if(started!=null) elapsed+=performance.now()-started;
            started=document.hidden?null:performance.now();
        }
        document.addEventListener('visibilitychange',tick);
        function show() {
            const c=queue[0];
            d.querySelector('p').textContent=key+' · '+c.Tema+' · Quedan '+queue.length;
            d.querySelector('h3').textContent=c.Titulo||c.Apartado;
            const body=d.querySelector('article');
            body.textContent=String(c.Contenido||'').replace(/<[^>]+>/g,' ');
            body.scrollTop=0;
            window.MathJax?.typesetPromise?.([body]).catch(()=>{});
        }
        async function finish() {
            if(busy) return;
            busy=true;
            try {
                tick();
                const id=sessionId;
                if(!post && elapsed>0 && !recorded) await PlannerTracking.registrar({id,source:'manual',sourceEventId:id,
                    workType:'first_look',progress:'none',durationMinutes:elapsed/60000,date:Domain.getFechaHoy(),
                    activityId:task?.activityId||null,dayComplete:false,note:'Primera Vista'});
                recorded=true;
                document.removeEventListener('visibilitychange',tick);
                d.close(); d.remove();
            } catch(e) {status.textContent=e.message;} finally {busy=false;}
        }
        async function rate(value) {
            if(busy||!queue.length) return;
            busy=true;
            try {
                const c=queue[0], batch=all.checked?queue.filter(x=>x.Tema===c.Tema):[c];
                if(value!=='skip') {
                    const subject=plan.asignaturasPlanificadas.find(s=>task?s.id===task.asigId:s.libraryKey===key);
                    const topic=subject?.temas.find(t=>t.source?.cardIds?.includes(String(c.id)));
                    const topicId=topic?.id||'library_topic_'+encodeURIComponent(JSON.stringify([key,String(c.Tema||'Sin tema').trim()]));
                    await PlannerRepository.registrarValoracion({id:DataIO.nuevoId(),phase:post?'post':'pre',
                        scope:all.checked?'topic':'card',subjectId:subject?.id||'library_'+encodeURIComponent(key),topicId,
                        targetId:all.checked?topicId:String(c.id),cardIds:batch.map(x=>String(x.id)),value});
                }
                queue=queue.filter(x=>!batch.includes(x));
                all.checked=false;
                if(queue.length) show();
            } catch(e) {status.textContent=e.message;} finally {busy=false;}
            if(!queue.length) await finish();
        }
        for(const v of [1,2,3,4,5,null,'skip']) {
            const button=document.createElement('button');
            button.className='ep-btn';
            button.textContent=v==='skip'?'Saltar':v??'No lo sé';
            button.onclick=()=>rate(v);
            d.querySelector('div').append(button);
        }
        d.oncancel=e=>{e.preventDefault();finish();};
        d.querySelector('footer button').onclick=finish;
        d.onkeydown=e=>{
            e.stopPropagation();
            if(!e.repeat && /^[1-5]$/.test(e.key)) {e.preventDefault(); rate(Number(e.key));}
        };
        d.showModal();show();
    }
    function launch(task,post) {open(task,post).catch(e=>Toast.show(e.message,'warning'));}
    document.getElementById('open-first-look').onclick=()=>launch();
    return {launch};
})();
