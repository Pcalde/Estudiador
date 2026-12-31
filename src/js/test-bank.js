// Práctica local. Las referencias provienen del lote enviado, nunca de títulos aproximados.
const TestBank = (() => {
    const orders = new WeakMap();
    function shuffled(card, options) {
        if (!orders.has(card)) {
            const order = options.map((_, i) => i);
            for (let i = order.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [order[i], order[j]] = [order[j], order[i]];
            }
            orders.set(card, order);
        }
        return orders.get(card).map(i => options[i]);
    }

    function record(card, index, correct) {
        if (!card.id) return;
        try {
            const key = 'estudiador_test_historial_' + card.id;
            const log = JSON.parse(Perfil.local.getItem(key) || '[]');
            log.push({fecha: new Date().toISOString(), opcion: orders.get(card)[index], acierto: correct});
            Perfil.local.setItem(key, JSON.stringify(log));
        } catch {
            Toast.show('No se pudo guardar el intento de esta pregunta.', 'warning');
        }
    }

    function body(p) {
        if (!p?.pregunta?.trim() || !Array.isArray(p.opciones) || !Number.isInteger(p.correcta) ||
            p.correcta < 0 || p.correcta >= p.opciones.length) throw new Error('Pregunta incompleta.');
        const items = p.opciones.map((text, i) => {
            if (typeof text !== 'string' || !text.trim() || /^\s*\*/.test(text)) throw new Error('Opción inválida.');
            const note = p.explicaciones?.[i] || (i === p.correcta ? p.explicacion : '');
            if (/%%|\\item\b/.test(text + (note || ''))) throw new Error('Delimitador reservado.');
            return '\\item' + (i === p.correcta ? '* ' : ' ') + text + (note ? ' %% ' + note + ' %%' : '');
        });
        const content = '\\begin{enumerate}\n' + items.join('\n') + '\n\\end{enumerate}';
        Parser.opcionesTest(content);
        return content;
    }

    function open(test) {
        const lib = State.get('biblioteca');
        const names = Object.keys(lib);
        if (!names.length) return Toast.show('Crea una asignatura para guardar las preguntas.', 'info');
        const detail = test.ultimoIntento?.detalle;
        const known = Array.isArray(detail) && detail.length === test.preguntas.length;
        const dialog = document.createElement('dialog');
        dialog.className = 'test-bank';
        dialog.setAttribute('aria-labelledby','bank-title');
        dialog.innerHTML = '<h2 id="bank-title">Añadir al estudio</h2><p></p>' +
            '<label>Asignatura<select class="form-input" name="destino"></select></label>' +
            '<label>Preguntas<select class="form-input" name="modo"><option value="all">Todas</option>' +
            '<option value="wrong">Solo falladas del último intento</option><option value="manual">Selección manual</option></select></label>' +
            '<small></small><label hidden>Tema para las preguntas sin asignar <input type="number" min="1" class="form-input" name="fallback"></label><div class="bank-list"></div><footer><button class="btn-modern btn-neutral">Cancelar</button>' +
            '<button class="btn-modern btn-next">Añadir</button></footer>';
        const [dest, mode] = dialog.querySelectorAll('select');
        const [cancel, save] = dialog.querySelectorAll('button');
        const list = dialog.querySelector('.bank-list');
        const fallback = dialog.querySelector('[name=fallback]');
        dialog.querySelector('p').textContent = test.label;
        names.forEach(name => dest.add(new Option(name,name)));
        if (names.includes(test.asig)) dest.value = test.asig;
        else dest.add(new Option('Selecciona una asignatura','',true,true),0);
        mode.options[1].disabled = !known || !detail.includes(false);
        dialog.querySelector('small').textContent = !known ? 'Rehaz el test para identificar las falladas. Los intentos anteriores solo guardaban la nota.' :
            detail.filter(ok => !ok).length + ' falladas en el último intento.';
        let rows = [];
        let saving = false;
        const selected = () => rows.filter(r => !r.blocked && r.check.checked);
        function update() {
            const chosen = selected();
            save.textContent = 'Añadir (' + chosen.length + ')';
            save.disabled = saving || !dest.value || !chosen.length || chosen.some(r => !r.topic.checkValidity() && (r.topic.value || !fallback.value || !fallback.checkValidity()));
        }
        function select() {
            rows.forEach(({check,blocked}, i) => {
                check.disabled = blocked || mode.value !== 'manual';
                check.checked = !blocked && (mode.value === 'all' || (mode.value === 'wrong' && !detail[i]));
            });
            update();
        }
        function render() {
            const cards = lib[dest.value] || [];
            const sources = new Map(cards.filter(c => c.Apartado !== 'Tipo Test').map(c => [c.id,c]));
            list.replaceChildren();
            rows = test.preguntas.map((p,i) => {
                const refs = (p.fuentes || []).map(id => sources.get(id)).filter(Boolean);
                const duplicate = cards.some(c => c.origenTest?.id === test.id && c.origenTest.indice === i);
                let content;
                try { content = body(p); } catch { content = null; }
                const row = document.createElement('div');
                row.innerHTML = '<label><input type="checkbox"><span></span></label><small></small>' +
                    '<label>Tema <input class="form-input" type="number" min="1" required></label>';
                const [check,topic] = row.querySelectorAll('input');
                row.querySelector('span').textContent = (i+1) + '. ' + p.pregunta;
                topic.value = refs[0]?.Tema ?? (test.temas?.length === 1 ? test.temas[0] : '');
                topic.setAttribute('aria-label','Tema de la pregunta ' + (i+1));
                row.querySelector('small').textContent = duplicate ? 'Ya añadida' : !content ? 'Formato incompatible' :
                    refs.length ? 'Fuentes · ' + refs.map(c => c.Titulo).join(' · ') : 'Sin fuente vinculada';
                const blocked = duplicate || !content;
                topic.parentElement.hidden = blocked;
                list.append(row);
                return {check,topic,blocked,content,i,refs};
            });
            fallback.value = '';
            fallback.parentElement.hidden = !rows.some(r => !r.blocked && !r.topic.value);
            select();
        }
        dest.onchange = render;
        mode.onchange = select;
        list.oninput = update;
        fallback.oninput = () => {
            rows.forEach(r => { r.topic.placeholder = fallback.value; });
            update();
        };
        cancel.onclick = () => dialog.close();
        dialog.onclose = () => dialog.remove();
        save.onclick = async () => {
            const chosen = selected(), name = dest.value;
            if (save.disabled || !chosen.length) return;
            const current = State.get('biblioteca');
            if (current[name] !== lib[name]) return Toast.show('La asignatura ha cambiado. Vuelve a abrir la selección.', 'warning');
            const cards = current[name];
            let idx = cards.reduce((max,c) => Math.max(max, Number(c.IndiceGlobal)||0),cards.length);
            const added = chosen.map(({i,topic,content,refs}) => ({
                id:DataIO.nuevoId(), Titulo:test.preguntas[i].pregunta, Contenido:content,
                Tema:Number(topic.value || fallback.value), Apartado:'Tipo Test', IndiceGlobal:++idx,
                UltimoRepaso:null, ProximoRepaso:null, fuentes:refs.map(c=>c.id),
                origenTest:{id:test.id, indice:i, nombre:test.label}
            }));
            saving = true;
            save.disabled = true;
            try {
                await DataIO.guardarBiblioteca({...current, [name]:cards.concat(added)});
            } catch {
                saving = false;
                update();
                return Toast.show('No se pudieron guardar las tarjetas.', 'error');
            }
            dialog.close();
            if (name === State.get('nombreAsignaturaActual')) StudyEngine.aplicarFiltros({importadas:added.length});
            Toast.show(added.length + (added.length===1 ? ' pregunta añadida a ' : ' preguntas añadidas a ') + name, 'success');
        };
        document.body.append(dialog);
        render();
        dialog.showModal();
    }
    return {open, shuffled, record};
})();
