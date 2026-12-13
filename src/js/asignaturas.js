// ════════════════════════════════════════════════════════════════
// ASIGNATURAS.JS — Gestión de asignaturas y proyectos
// ════════════════════════════════════════════════════════════════

function _nuevoProyectoId() {
    return typeof crypto !== 'undefined' && crypto.randomUUID
        ? 'proj_' + crypto.randomUUID()
        : 'proj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

function normalizarProyectos(rawList) {
    if (!Array.isArray(rawList)) return [];
    let changed = false;
    const list = rawList.map(p => {
        if (typeof p === 'string') {
            changed = true;
            return { id: _nuevoProyectoId(), nombre: p, asignatura: '', objetivoPomos: 0, color: '', archivado: false };
        }
        if (!p || typeof p !== 'object') return null;
        const copy = { ...p };
        if (!copy.id) { copy.id = _nuevoProyectoId(); changed = true; }
        if (copy.nombre === undefined && copy.name !== undefined) { copy.nombre = copy.name; changed = true; }
        copy.asignatura = copy.asignatura || '';
        copy.objetivoPomos = Number(copy.objetivoPomos) || 0;
        copy.color = copy.color || '';
        copy.archivado = !!copy.archivado;
        return copy;
    }).filter(Boolean);
    if (changed) State.set('projects', list);
    return list;
}

function guardarProyectos() {
    Perfil.local.setItem('estudiador_proyectos', JSON.stringify(State.get('projects') || []));
}

function actualizarMenuLateral() {
    UI.actualizarMenuLateral(State.get('biblioteca') || {}, State.get('nombreAsignaturaActual'));
}

function actualizarListaProyectos() {
    const projects = normalizarProyectos(State.get('projects') || []);
    UI.actualizarListaProyectos(projects, State.get('taskList') || []);
}

function borrarProyecto(i) {
    const p = normalizarProyectos(State.get('projects') || []);
    if (!Number.isInteger(i) || i < 0 || i >= p.length) return;
    const proyecto = p[i];
    if (!confirm(`¿Eliminar el proyecto «${proyecto.nombre}»? Las tareas asociadas se conservarán como tareas independientes.`)) return;

    const tasks = State.get('taskList') || [];
    let tasksChanged = false;
    const updatedTasks = tasks.map(t => {
        if (t && proyecto.id && t.projectId === proyecto.id) {
            tasksChanged = true;
            const copy = { ...t };
            delete copy.projectId;
            return copy;
        }
        return t;
    });

    p.splice(i, 1);
    State.batch(() => {
        State.set('projects', p);
        if (tasksChanged) State.set('taskList', updatedTasks);
    });
    guardarProyectos();
    if (tasksChanged) Perfil.local.setItem('pomo_tasks', JSON.stringify(updatedTasks));
    actualizarListaProyectos();
    if (typeof window.renderTasks === 'function') window.renderTasks();
    if (typeof Toast !== 'undefined') Toast.show(`Proyecto «${proyecto.nombre}» eliminado.`, 'info');
}

function archivarProyecto(i) {
    const p = normalizarProyectos(State.get('projects') || []);
    if (!Number.isInteger(i) || i < 0 || i >= p.length) return;
    p[i].archivado = !p[i].archivado;
    State.set('projects', p);
    guardarProyectos();
    actualizarListaProyectos();
    if (typeof Toast !== 'undefined') {
        Toast.show(p[i].archivado ? `Proyecto «${p[i].nombre}» archivado.` : `Proyecto «${p[i].nombre}» reactivado.`, 'info');
    }
}

function _migrarReferenciasAsignatura(oldName, newName = null) {
    // 1. Carpetas y archivadas
    const cfg = State.get('bibliotecaConfig') || { carpetas: {}, archivadas: [] };
    let cfgChanged = false;
    if (cfg.carpetas) {
        Object.keys(cfg.carpetas).forEach(carpeta => {
            const arr = cfg.carpetas[carpeta] || [];
            if (arr.includes(oldName)) {
                cfg.carpetas[carpeta] = newName
                    ? arr.map(a => a === oldName ? newName : a)
                    : arr.filter(a => a !== oldName);
                cfgChanged = true;
            }
        });
    }
    if (Array.isArray(cfg.archivadas) && cfg.archivadas.includes(oldName)) {
        cfg.archivadas = newName
            ? cfg.archivadas.map(a => a === oldName ? newName : a)
            : cfg.archivadas.filter(a => a !== oldName);
        cfgChanged = true;
    }
    if (cfgChanged) {
        State.set('bibliotecaConfig', cfg);
        Perfil.local.setItem('estudiador_biblioteca_config', JSON.stringify(cfg));
    }

    // 2. Proyectos vinculados
    const projs = normalizarProyectos(State.get('projects') || []);
    let projChanged = false;
    projs.forEach(pr => {
        if (pr.asignatura === oldName) {
            pr.asignatura = newName || '';
            projChanged = true;
        }
    });
    if (projChanged) {
        State.set('projects', projs);
        guardarProyectos();
        actualizarListaProyectos();
    }

    // 3. Colores personalizados
    const colors = State.get('userColors') || {};
    if (Object.hasOwn(colors, oldName)) {
        if (newName) colors[newName] = colors[oldName];
        delete colors[oldName];
        State.set('userColors', colors);
        Perfil.local.setItem('estudiador_colores', JSON.stringify(colors));
    }

    // 4. Horario global
    const horario = State.get('horarioGlobal') || {};
    if (Object.hasOwn(horario, oldName)) {
        if (newName) horario[newName] = horario[oldName];
        delete horario[oldName];
        State.set('horarioGlobal', horario);
        if (typeof DB !== 'undefined') DB.setVar('horarioGlobal', horario).catch(() => null);
    }

    // 5. Mapa conceptual (graphData)
    const graphData = State.get('graphData') || {};
    if (Object.hasOwn(graphData, oldName)) {
        if (newName) graphData[newName] = graphData[oldName];
        delete graphData[oldName];
        State.set('graphData', graphData);
    }

    // 6. Recursos PDF
    const recursos = State.get('recursosPorAsignatura') || {};
    if (Object.hasOwn(recursos, oldName)) {
        if (newName) recursos[newName] = recursos[oldName];
        delete recursos[oldName];
        State.set('recursosPorAsignatura', recursos);
        Perfil.local.setItem('estudiador_recursos', JSON.stringify(recursos));
    }
}

function renombrarAsignatura(oldName, ev) {
    if (ev) { ev.stopPropagation(); ev.preventDefault(); }

    const dialog = document.getElementById('sidebar-folder-dialog');
    if (dialog && typeof dialog.showModal === 'function') {
        const form = dialog.querySelector('form');
        const error = form.querySelector('[role="alert"]');
        form.querySelector('h2').textContent = 'Renombrar asignatura';
        form.querySelector('label').textContent = 'Nuevo nombre';
        const input = document.createElement('input');
        input.id = 'sidebar-folder-field';
        input.type = 'text';
        input.maxLength = 80;
        input.value = oldName;
        form.querySelector('#sidebar-folder-field').replaceWith(input);
        error.textContent = '';
        const extra = form.querySelector('.sidebar-dialog-extra');
        if (extra) extra.hidden = true;
        form.onsubmit = event => {
            event.preventDefault();
            const newName = input.value.trim();
            if (!newName) { error.textContent = 'Escribe un nombre.'; input.focus(); return; }
            if (newName === oldName) { dialog.close(); return; }
            const biblio = State.get('biblioteca') || {};
            if (Object.hasOwn(biblio, newName)) { error.textContent = 'Ya existe una asignatura con ese nombre.'; input.focus(); return; }
            dialog.close();
            _ejecutarRenombrarAsignatura(oldName, newName);
        };
        dialog.showModal();
        input.focus();
        input.select();
        return;
    }

    const newName = prompt(`Nuevo nombre para ${oldName}:`, oldName);
    if (!newName || newName.trim() === "" || newName.trim() === oldName) return;
    _ejecutarRenombrarAsignatura(oldName, newName.trim());
}

function _ejecutarRenombrarAsignatura(oldName, newName) {
    const biblio = State.get('biblioteca') || {};
    if (biblio[newName]) { Toast.show("Ese nombre ya existe.", 'error'); return; }

    State.batch(() => {
        biblio[newName] = biblio[oldName];
        delete biblio[oldName];
        State.set('biblioteca', biblio);
        if (State.get('nombreAsignaturaActual') === oldName) {
            State.set('nombreAsignaturaActual', newName);
        }
    });
    _migrarReferenciasAsignatura(oldName, newName);

    if (typeof EventBus !== 'undefined') EventBus.emit('DATA_REQUIRES_SAVE');
    actualizarMenuLateral();
    if (State.get('nombreAsignaturaActual') === newName) cargarAsignatura(newName);
    if (typeof Toast !== 'undefined') Toast.show(`Asignatura renombrada a «${newName}».`, 'success');
}

function borrarAsignatura(nombre, ev) {
    if (ev) ev.stopPropagation();
    if (!confirm(`¿Eliminar "${nombre}"? Toda su información se perderá.`)) return;

    State.batch(() => {
        const biblio = State.get('biblioteca');
        delete biblio[nombre];
        State.set('biblioteca', biblio);

        if (State.get('nombreAsignaturaActual') === nombre) {
            State.set('nombreAsignaturaActual', null);
            if (typeof UI !== 'undefined' && UI.cancelarEdicion) UI.cancelarEdicion(false);
        }
    });
    _migrarReferenciasAsignatura(nombre, null);

    if (typeof EventBus !== 'undefined') EventBus.emit('DATA_REQUIRES_SAVE');
    actualizarMenuLateral();
    if (typeof window.sincronizar === 'function') window.sincronizar();
}

function cargarAsignatura(nombre) {
    if (typeof Logger !== 'undefined') Logger.info("Cargando asignatura:", nombre);

    State.batch(() => {
        State.set('nombreAsignaturaActual', nombre);
        State.set('indiceNavegacion', 0);
        State.set('conceptoActual', null);
        State.set('currentContext', 'study');
    });

    actualizarMenuLateral();

    if (typeof UI !== 'undefined') {
        UI.ocultarTodo();
        const studyCard = document.getElementById('study-card');
        if (studyCard) studyCard.classList.remove('hidden');

        try {
            const color = typeof getColorAsignatura === 'function' ? getColorAsignatura(nombre) : '#4a90e2';
            UI.aplicarColorAsignaturaActiva(color);

            const modPdf = document.getElementById('modulo-pdf');
            if (modPdf) modPdf.classList.add('pdf-collapsed');
            document.querySelector('.left-col')?.classList.remove('pdf-split-active');

            const frame = document.getElementById('pdf-frame');
            if (frame) { frame.src = ""; frame.style.display = "none"; }

            const ph = document.getElementById('pdf-placeholder');
            if (ph) ph.style.display = "block";

            const arrowIcon = document.getElementById('pdf-arrow-icon');
            if (arrowIcon) arrowIcon.innerHTML = '<i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';

            const statusText = document.getElementById('pdf-status-text');
            if (statusText) statusText.innerText = "Desplegar";

            if (typeof window.renderRecursos === 'function') window.renderRecursos();
        } catch (e) {
            if (typeof Logger !== 'undefined') Logger.error("Error silenciado en UI PDF:", e);
        }
    }

    if (typeof window.aplicarFiltros === 'function') window.aplicarFiltros();
    if (typeof window.updateDashboard === 'function') window.updateDashboard();
    if (typeof window.renderTasks === 'function') window.renderTasks();
}

function abrirDialogoProyecto(editIdx = -1) {
    const dialog = document.getElementById('project-dialog');
    const form = document.getElementById('project-dialog-form');
    if (!dialog || !form || typeof dialog.showModal !== 'function') return;

    const projs = normalizarProyectos(State.get('projects') || []);
    const editing = editIdx >= 0 && projs[editIdx] ? projs[editIdx] : null;

    const titleEl = document.getElementById('project-dialog-title');
    const nameIn  = document.getElementById('project-field-name');
    const subjSel = document.getElementById('project-field-subject');
    const goalIn  = document.getElementById('project-field-goal');
    const colorIn = document.getElementById('project-field-color');
    const errEl   = document.getElementById('project-dialog-error');

    if (titleEl) titleEl.textContent = editing ? 'Editar proyecto' : 'Nuevo proyecto';
    if (errEl)   errEl.textContent = '';

    const bib = State.get('biblioteca') || {};
    const asigActual = State.get('nombreAsignaturaActual') || '';
    if (subjSel) {
        subjSel.innerHTML = '<option value="">Ninguna (Proyecto independiente)</option>';
        Object.keys(bib).forEach(a => {
            const opt = document.createElement('option');
            opt.value = a;
            opt.textContent = a;
            subjSel.appendChild(opt);
        });
        subjSel.value = editing ? (editing.asignatura || '') : (bib[asigActual] ? asigActual : '');
    }

    if (nameIn)  nameIn.value  = editing ? editing.nombre : '';
    if (goalIn)  goalIn.value  = editing ? (editing.objetivoPomos || 0) : 0;
    if (colorIn) {
        const fallbackColor = typeof window.rgbToHex === 'function'
            ? window.rgbToHex(window.getColorAsignatura(subjSel?.value || editing?.nombre || 'Proyecto'))
            : '#4CAF50';
        colorIn.value = (editing && /^#[0-9a-f]{6}$/i.test(editing.color)) ? editing.color : fallbackColor;
    }

    document.getElementById('btn-cancelar-proyecto').onclick = () => dialog.close();
    form.onsubmit = (e) => {
        e.preventDefault();
        const nombre = nameIn.value.trim();
        if (!nombre) {
            errEl.textContent = 'Escribe un nombre para el proyecto.';
            nameIn.focus();
            return;
        }
        const asignatura = subjSel ? subjSel.value : '';
        const objetivoPomos = Math.max(0, parseInt(goalIn?.value, 10) || 0);
        const color = colorIn?.value || '';

        const list = normalizarProyectos(State.get('projects') || []);
        if (editing && list[editIdx]) {
            list[editIdx] = { ...list[editIdx], nombre, asignatura, objetivoPomos, color };
        } else {
            list.push({ id: _nuevoProyectoId(), nombre, asignatura, objetivoPomos, color, archivado: false });
        }
        State.set('projects', list);
        guardarProyectos();
        actualizarListaProyectos();
        if (typeof window.renderTasks === 'function') window.renderTasks();
        dialog.close();
        if (typeof Toast !== 'undefined') {
            Toast.show(editing ? `Proyecto «${nombre}» actualizado.` : `Proyecto «${nombre}» creado.`, 'success');
        }
    };

    dialog.showModal();
    nameIn?.focus();
}

function crearProyecto() {
    abrirDialogoProyecto(-1);
}

function abrirProyectoEnPomo(idx) {
    const projs = normalizarProyectos(State.get('projects') || []);
    const proj = projs[idx];
    if (!proj) return;
    if (typeof window.setTaskFilterProject === 'function') window.setTaskFilterProject(proj.id);
    if (typeof window.abrirModalPomodoro === 'function') window.abrirModalPomodoro();
}

function nuevaTareaEnProyecto(idx) {
    const projs = normalizarProyectos(State.get('projects') || []);
    const proj = projs[idx];
    if (!proj) return;
    if (typeof window.abrirModalPomodoro === 'function') window.abrirModalPomodoro();
    if (typeof window.showTaskForm === 'function') window.showTaskForm(-1, proj.id);
}

function actualizarDesplegableMini() {
    if (typeof UI !== 'undefined' && UI.actualizarDesplegableMini) {
        UI.actualizarDesplegableMini(State.get('taskList') || [], State.get('userColors') || {});
    }
}

if (typeof CommandRegistry !== 'undefined') {
    CommandRegistry.register('borrarProyecto',      ({idx}) => borrarProyecto(Number.parseInt(idx, 10)));
    CommandRegistry.register('editarProyecto',      ({idx}) => abrirDialogoProyecto(Number.parseInt(idx, 10)));
    CommandRegistry.register('archivarProyecto',    ({idx}) => archivarProyecto(Number.parseInt(idx, 10)));
    CommandRegistry.register('abrirProyectoPomo',   ({idx}) => abrirProyectoEnPomo(Number.parseInt(idx, 10)));
    CommandRegistry.register('nuevaTareaProyecto',  ({idx}) => nuevaTareaEnProyecto(Number.parseInt(idx, 10)));
    CommandRegistry.register('renombrarAsignatura', ({nombre}) => renombrarAsignatura(nombre));
    CommandRegistry.register('borrarAsignatura',    ({nombre}) => borrarAsignatura(nombre));
    CommandRegistry.register('archivarAsignatura',  ({nombre}) => UI.archivarAsignatura(nombre));
    CommandRegistry.register('desarchivarAsignatura', ({nombre}) => UI.desarchivarAsignatura(nombre));
    CommandRegistry.register('organizarAsignatura', ({nombre}) => UI.organizarAsignatura(nombre));
    CommandRegistry.register('editarCarpeta',       ({carpeta}) => UI.editarCarpeta(carpeta));
    CommandRegistry.register('borrarCarpeta',       ({carpeta}) => UI.borrarCarpeta(carpeta));
}
