// ════════════════════════════════════════════════════════════════
// EDITOR.JS — Controladores de edición, importación y creación
// Cargado después de: colors.js, asignaturas.js
// Dependencias globales: State, UI, Logger, EventBus, Parser (parser.js)
// ════════════════════════════════════════════════════════════════

const ORDEN_CLAVES_TARJETA = [
    "Titulo", "Contenido", "Tema", "Apartado", "Dificultad",
    "EtapaRepaso", "UltimoRepaso", "ProximoRepaso", "IndiceGlobal"
];

function _procesarContenido(c) {
    if (typeof Parser === 'undefined') return c;
    if (/\\begin\{|\\item\b|\\cajaeq/.test(c)) {
        try { return Parser.cleanLatexToHtml(c); }
        catch (e) { Logger.error('Conversión LaTeX falló:', e); }
    }
    return Parser.sanearLatex(c);
}

function ordenarTarjeta(obj) {
    const out = {};
    ORDEN_CLAVES_TARJETA.forEach(k => {
        if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = obj[k];
    });
    Object.keys(obj).forEach(k => {
        if (!ORDEN_CLAVES_TARJETA.includes(k)) out[k] = obj[k];
    });
    return out;
}

function modoImportar() {
    if (!State.get('nombreAsignaturaActual')) {
        Toast.show('Selecciona o crea una asignatura antes de importar apuntes.', 'info');
        return;
    }
    UI.ocultarTodo();
    State.set('currentContext', 'import');
    document.getElementById('import-card')?.classList.remove('hidden');
    const jsonArea = document.getElementById('import-area');
    const latexArea = document.getElementById('import-area-latex');
    if (jsonArea) jsonArea.value = '';
    if (latexArea) latexArea.value = '';
    setImportMode('json');
}

function modoEdicionJSON() {
    const asigActual = State.get('nombreAsignaturaActual');
    if (!asigActual) return;
    if (typeof UIEditor !== 'undefined' && UIEditor.isDirty?.() &&
        !confirm('Tienes cambios sin guardar en el editor visual. ¿Pasar al modo JSON sin guardarlos?')) {
        return;
    }
    const tarjetas = (State.get('biblioteca')[asigActual] || []).map(ordenarTarjeta);
    State.set('currentContext', 'editor');
    if (typeof UI !== 'undefined' && UI.abrirEditorJSON) UI.abrirEditorJSON(tarjetas);
}

let destinoEditor = null;

function cancelarEdicion(forzar = false) {
    if (!forzar && State.get('currentContext') === 'editor' &&
        typeof UIEditor !== 'undefined' && UIEditor.isDirty?.()) {
        if (!confirm('Hay cambios sin guardar en la tarjeta. ¿Descartarlos?')) return false;
    }
    destinoEditor = null;
    if (typeof UIEditor !== 'undefined' && UIEditor.resetDirty) UIEditor.resetDirty();
    const asigActual = State.get('nombreAsignaturaActual');

    if (typeof UI !== 'undefined' && UI.cancelarEdicion) {
        UI.cancelarEdicion(!!asigActual);
    }

    State.set('currentContext', asigActual ? 'study' : 'welcome');
    return true;
}

function abrirNuevaTarjeta() {
    const asigActual = State.get('nombreAsignaturaActual');
    if (!asigActual) {
        Toast.show('Selecciona una asignatura primero.', 'info');
        return;
    }
    destinoEditor = { mode: 'create', asignatura: asigActual };
    State.set('currentContext', 'editor');
    if (typeof UI !== 'undefined' && UI.abrirEditorNuevaTarjeta) {
        UI.abrirEditorNuevaTarjeta(asigActual);
    }
}

function abrirEditorAmigable() {
    const concepto = State.get('conceptoActual');
    const asigActual = State.get('nombreAsignaturaActual');
    if (!asigActual) return;
    if (!concepto) {
        abrirNuevaTarjeta();
        return;
    }
    const idx   = State.get('indiceNavegacion') || 0;
    const total = (State.get('colaEstudio') || []).length;
    if (typeof UI !== 'undefined' && UI.abrirEditorAmigable) {
        destinoEditor = { mode: 'edit', id: concepto.id, asignatura: asigActual };
        State.set('currentContext', 'editor');
        UI.abrirEditorAmigable(concepto, idx, total);
    } else {
        Logger.error("Arquitectura: UI.abrirEditorAmigable no implementado.");
    }
}

function validarTestEditor(form) {
    if (form.apartado !== 'Tipo Test') return true;
    try {
        if (!form.titulo) throw new Error('Escribe la pregunta en el título.');
        Parser.opcionesTest(form.contenido);
        return true;
    } catch (e) { Toast.show(e.message, 'warning'); return false; }
}

async function guardarDatosEditorAmigable(cerrar = true) {
    const destino = destinoEditor;
    if (destino?.mode === 'create') {
        return guardarNuevoConcepto();
    }
    if (!destino?.id) {
        Toast.show('Vuelve a abrir la tarjeta que quieres editar.', 'error');
        return false;
    }
    const asigActual = destino.asignatura;

    if (typeof UI === 'undefined' || !UI.getEditorData) {
        Logger.error("Arquitectura: UI.getEditorData no disponible.");
        return false;
    }

    const formData = UI.getEditorData();
    if (!validarTestEditor(formData)) return false;
    if (!formData.titulo || !formData.contenido) {
        Toast.show("El título y el contenido no pueden estar vacíos.", 'warning');
        return false;
    }

    const biblioteca = State.get('biblioteca');
    const tarjetas = biblioteca[asigActual] || [];
    const idx = tarjetas.findIndex(card => card.id === destino.id);
    if (idx < 0) {
        Toast.show('No se ha encontrado la tarjeta original.', 'error');
        return false;
    }
    const actualizada = {
        ...tarjetas[idx],
        Titulo: formData.titulo,
        Contenido: formData.apartado === 'Tipo Test' ? formData.contenido : _procesarContenido(formData.contenido),
        Tema: formData.tema,
        Apartado: formData.apartado
    };
    if (actualizada.Apartado === 'Tipo Test') actualizada.ProximoRepaso = null;
    const siguientes = tarjetas.map((card, i) => i === idx ? actualizada : card);
    try {
        await DataIO.guardarBiblioteca({ ...biblioteca, [asigActual]: siguientes });
    } catch (error) {
        Toast.show('No se pudo guardar la tarjeta.', 'error');
        return false;
    }
    if (typeof UIEditor !== 'undefined' && UIEditor.resetDirty) UIEditor.resetDirty();
    if (State.get('nombreAsignaturaActual') === asigActual) {
        State.batch(() => {
            if (State.get('conceptoActual')?.id === destino.id) {
                State.set('conceptoActual', structuredClone(actualizada));
            }
            State.set('colaEstudio', (State.get('colaEstudio') || []).map(card => card.id === destino.id ? actualizada : card));
        });
        if (cerrar && destinoEditor === destino) cancelarEdicion(true);
    }
    Toast.show('Tarjeta guardada.', 'success');
    return true;
}

async function navegarEditor(delta) {
    if (typeof UIEditor !== 'undefined' && UIEditor.isDirty?.()) {
        if (!await guardarDatosEditorAmigable(false)) return;
    }

    const cola = State.get('colaEstudio') || [];
    if (cola.length === 0) return;

    let idx = (State.get('indiceNavegacion') || 0) + delta;
    if (idx < 0) idx = cola.length - 1;
    if (idx >= cola.length) idx = 0;

    State.batch(() => {
        State.set('indiceNavegacion', idx);
        State.set('conceptoActual', structuredClone(cola[idx]));
    });

    abrirEditorAmigable();
}

async function guardarNuevoConcepto() {
    if (typeof UI === 'undefined' || !UI.getEditorData) return false;

    if (destinoEditor?.mode === 'edit' && destinoEditor.id) {
        return guardarDatosEditorAmigable(true);
    }

    const asigActual = destinoEditor?.asignatura || State.get('nombreAsignaturaActual');
    if (!asigActual) return false;
    const formData = UI.getEditorData();
    if (!validarTestEditor(formData)) return false;
    let t = formData.titulo;
    const c = formData.contenido;

    if (!c) { Toast.show("El contenido no puede estar vacío.", 'warning'); return false; }

    if (!t) {
        if (typeof UI.setBtnIAModo === 'function') UI.setBtnIAModo(true);
        try {
            t = await AI.generarTituloAutomatico(c);
        } catch (e) {
            t = `${formData.apartado || 'Concepto'} (Auto)`;
        } finally {
            if (typeof UI.setBtnIAModo === 'function') UI.setBtnIAModo(false);
        }
    }

    const biblioteca = State.get('biblioteca');
    if (!Object.hasOwn(biblioteca, asigActual)) {
        Toast.show('La asignatura de destino ya no existe.', 'error');
        return false;
    }
    const maxIdx = biblioteca[asigActual].reduce((max, card) => Math.max(max, card.IndiceGlobal || card._idx || 0), 0);

    const tarjeta = {
        id: DataIO.nuevoId(),
        "Titulo":       t,
        "Contenido":    formData.apartado === 'Tipo Test' ? c : _procesarContenido(c),
        "Tema":         formData.tema || 1,
        "Apartado":     formData.apartado || "Definición",
        "EtapaRepaso":  0,
        "Dificultad":   2,
        "UltimoRepaso": null,
        "ProximoRepaso": formData.apartado === "Tipo Test" ? null : typeof window.getFechaHoy === 'function' ? window.getFechaHoy() : new Date().toISOString().split('T')[0],
        "IndiceGlobal": maxIdx + 1,
        "_idx": maxIdx + 1
    };
    try {
        await DataIO.guardarBiblioteca({ ...biblioteca, [asigActual]: [...biblioteca[asigActual], tarjeta] });
    } catch (error) {
        Toast.show('No se pudo guardar la tarjeta.', 'error');
        return false;
    }
    if (typeof UIEditor !== 'undefined' && UIEditor.resetDirty) UIEditor.resetDirty();
    if (State.get('nombreAsignaturaActual') !== asigActual) {
        Toast.show('Tarjeta guardada en ' + asigActual, 'success');
        return true;
    }
    if (typeof UI.limpiarEditorData === 'function') UI.limpiarEditorData();
    Toast.show("Tarjeta guardada: " + t, "success");
    cancelarEdicion(true);
    if (typeof window.aplicarFiltros === 'function') window.aplicarFiltros();
    if (typeof window.updateDashboard === 'function') window.updateDashboard();
    return true;
}

function setImportMode(mode) {
    try {
        const pJson  = document.getElementById('panel-import-json');
        const pLatex = document.getElementById('panel-import-latex');
        const tJson  = document.getElementById('tab-import-json');
        const tLatex = document.getElementById('tab-import-latex');

        if (!pJson || !pLatex || !tJson || !tLatex) {
            Logger.warn("UI: Faltan nodos DOM en la vista de importación.");
            return;
        }

        if (mode === 'json') {
            pJson.classList.remove('hidden');
            pLatex.classList.add('hidden');
            tJson.style.color        = "var(--accent-text)";
            tJson.style.borderBottom = "2px solid var(--accent)";
            tLatex.style.color        = "var(--text-muted)";
            tLatex.style.borderBottom = "none";
        } else {
            pJson.classList.add('hidden');
            pLatex.classList.remove('hidden');
            tLatex.style.color        = "var(--accent-text)";
            tLatex.style.borderBottom = "2px solid var(--accent)";
            tJson.style.color        = "var(--text-muted)";
            tJson.style.borderBottom = "none";
        }
    } catch (error) {
        Logger.error("Error mutando DOM en setImportMode:", error);
    }
}

window.abrirNuevaTarjeta = abrirNuevaTarjeta;
