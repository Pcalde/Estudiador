// ════════════════════════════════════════════════════════════════
// PDF-MANAGER.JS — Módulo de Visor de Recursos
// Encapsula la gestión de memoria RAM, blobs y UI del visor PDF.
// ════════════════════════════════════════════════════════════════

const PDFManager = (() => {

    // 1. GESTIÓN VISUAL (ACORDEÓN)
    function toggleAcordeon() {
        const mod = document.getElementById('modulo-pdf');
        if (!mod) return;
        const arrowIcon = document.getElementById('pdf-arrow-icon');
        const statusText = document.getElementById('pdf-status-text');
        
        if (mod.classList.contains('pdf-collapsed')) {
            mod.classList.remove('pdf-collapsed');
            if (arrowIcon) arrowIcon.innerText = "▲";
            if (statusText) statusText.innerText = "Ocultar";
        } else {
            mod.classList.add('pdf-collapsed');
            if (arrowIcon) arrowIcon.innerText = "▼";
            if (statusText) statusText.innerText = "Desplegar";
        }
    }

    function _normalizarLista(asig, recursos) {
        const raw = Array.isArray(recursos[asig]) ? recursos[asig] : [];
        let changed = false;
        const norm = raw.map(item => {
            if (typeof item === 'string') {
                changed = true;
                return { id: 'pdf_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6), nombre: item };
            }
            if (item && typeof item === 'object') {
                if (!item.id) {
                    changed = true;
                    return { ...item, id: 'pdf_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6) };
                }
                return item;
            }
            return null;
        }).filter(Boolean);
        if (changed) {
            recursos[asig] = norm;
            Perfil.local.setItem('estudiador_recursos', JSON.stringify(recursos));
            State.set('recursosPorAsignatura', recursos);
        }
        return norm;
    }

    // 2. RENDERIZADO DE CHIPS (SLOTS)
    /**
     * Renderizado seguro de slots de recursos.
     * Elimina vulnerabilidades XSS y minimiza reflows mediante DocumentFragment.
     */
    function render() {
        const asigActual = State.get('nombreAsignaturaActual');
        const recursos = State.get('recursosPorAsignatura') || {};
        const slots = State.get('slotsMemoria') || {};
        const listaActual = asigActual ? _normalizarLista(asigActual, recursos) : [];
        
        const contenedor = document.getElementById('lista-recursos-slots');
        if (!contenedor) return;
        
        contenedor.innerHTML = '';
        const fragment = document.createDocumentFragment();

        listaActual.forEach((rec, index) => {
            const isLoaded = !!slots[rec.id];
            
            const div = document.createElement('div');
            div.className = `slot-chip ${isLoaded ? 'loaded' : 'empty'}`;
            div.onclick = (e) => {
                if (e.target.closest('.slot-del-btn')) return;
                clickEnSlot(index);
            };
            
            const span = document.createElement('span');
            const icon = document.createElement('i');
            icon.className = `fa-solid ${isLoaded ? 'fa-book-open' : 'fa-file-arrow-up'}`;
            icon.setAttribute('aria-hidden', 'true');
            span.append(icon, document.createTextNode(' ' + rec.nombre));
            
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = "slot-del-btn";
            btn.dataset.action = "borrarSlot";
            btn.dataset.idx = index;
            btn.title = "Olvidar referencia";
            btn.setAttribute('aria-label', 'Olvidar referencia');
            btn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';

            div.appendChild(span);
            div.appendChild(btn);
            fragment.appendChild(div);
        });
        
        contenedor.appendChild(fragment);
    }

    // 3. CREACIÓN Y BORRADO (Metadatos)
    function crearSlot() {
        const asigActual = State.get('nombreAsignaturaActual');
        if (!asigActual) {
            if (typeof Toast !== 'undefined') Toast.show('Selecciona una asignatura primero.', 'warning');
            return;
        }
        
        const nombre = prompt("Nombre para la referencia (ej: 'Stewart', 'Teoría Tema 1'):");
        if (nombre && nombre.trim()) {
            let recursos = State.get('recursosPorAsignatura') || {};
            const lista = _normalizarLista(asigActual, recursos);
            const id = 'pdf_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
            lista.push({ id, nombre: nombre.trim() });
            recursos[asigActual] = lista;
            Perfil.local.setItem('estudiador_recursos', JSON.stringify(recursos));
            State.set('recursosPorAsignatura', recursos);
            render();
        }
    }

    function borrarSlot(index, e) {
        if (e) e.stopPropagation();
        if (confirm("¿Eliminar esta referencia de la lista?")) {
            const asigActual = State.get('nombreAsignaturaActual');
            let recursos = State.get('recursosPorAsignatura') || {};
            let slots = State.get('slotsMemoria') || {};
            const lista = _normalizarLista(asigActual, recursos);
            const removed = lista[index];

            lista.splice(index, 1);
            recursos[asigActual] = lista;
            Perfil.local.setItem('estudiador_recursos', JSON.stringify(recursos));
            State.set('recursosPorAsignatura', recursos);
            
            const legacyKey = `${asigActual}_${index}`;
            const key = removed?.id || legacyKey;
            if (slots[key]) {
                URL.revokeObjectURL(slots[key]);
                delete slots[key];
                State.set('slotsMemoria', slots);
            } else if (slots[legacyKey]) {
                URL.revokeObjectURL(slots[legacyKey]);
                delete slots[legacyKey];
                State.set('slotsMemoria', slots);
            }
            
            const frame = document.getElementById('pdf-frame');
            if (frame) {
                frame.src = "";
                frame.style.display = "none";
                const ph = document.getElementById('pdf-placeholder');
                if (ph) ph.style.display = "block";
            }

            render();
        }
    }

    // 4. LÓGICA DE CARGA DE ARCHIVOS (Volátil)
    function clickEnSlot(index) {
        const asigActual = State.get('nombreAsignaturaActual');
        const recursos = State.get('recursosPorAsignatura') || {};
        const lista = _normalizarLista(asigActual, recursos);
        const rec = lista[index];
        if (!rec) return;
        const slots = State.get('slotsMemoria') || {};
        
        if (slots[rec.id]) {
            _mostrarBlobEnVisor(slots[rec.id]);
            _resaltarSlotActivo(index);
        } else {
            State.set('slotEditando', index);
            const input = document.getElementById('input-pdf-slot');
            if (input) input.click();
        }
    }

    function cargarPDFEnSlot(input) {
        const slotEditando = State.get('slotEditando');
        const asigActual = State.get('nombreAsignaturaActual');
        const recursos = State.get('recursosPorAsignatura') || {};
        const lista = asigActual ? _normalizarLista(asigActual, recursos) : [];
        let slots = State.get('slotsMemoria') || {};

        if (input.files && input.files[0] && slotEditando !== -1 && lista[slotEditando]) {
            const file = input.files[0];
            
            const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
            if (!isPdf) {
                if (typeof Toast !== 'undefined') Toast.show('Por favor, selecciona un archivo PDF.', 'warning');
                input.value = '';
                return;
            }

            const rec = lista[slotEditando];
            const blobUrl = URL.createObjectURL(file);
            if (slots[rec.id]) URL.revokeObjectURL(slots[rec.id]);
            slots[rec.id] = blobUrl;
            State.set('slotsMemoria', slots);
            
            _mostrarBlobEnVisor(blobUrl);
            _resaltarSlotActivo(slotEditando);
            render();
            
            input.value = "";
            State.set('slotEditando', -1);
        }
    }

    function toggleSplit() {
        const leftCol = document.querySelector('.left-col');
        if (!leftCol) return;
        const active = leftCol.classList.toggle('pdf-split-active');
        const modulo = document.getElementById('modulo-pdf');
        if (active && modulo && modulo.classList.contains('pdf-collapsed')) {
            toggleAcordeon();
        }
        const btn = document.getElementById('btn-pdf-split');
        if (btn) btn.setAttribute('aria-pressed', String(active));
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.getElementById('btn-pdf-split')?.addEventListener('click', toggleSplit);
    });

    // Helpers privados
    function _mostrarBlobEnVisor(url) {
        const frame = document.getElementById('pdf-frame');
        const placeholder = document.getElementById('pdf-placeholder');
        
        if (frame && placeholder) {
            frame.src = `${url}#toolbar=1&view=FitH`;
            frame.style.display = 'block';
            placeholder.style.display = 'none';
        }
        
        const modulo = document.getElementById('modulo-pdf');
        if (modulo && modulo.classList.contains('pdf-collapsed')) toggleAcordeon();
    }

    function _resaltarSlotActivo(idx) {
        document.querySelectorAll('.slot-chip').forEach(c => c.classList.remove('active-view'));
        render(); // Asegurar consistencia del DOM
        setTimeout(() => {
            const contenedor = document.getElementById('lista-recursos-slots');
            if (contenedor && contenedor.children[idx]) {
                contenedor.children[idx].classList.add('active-view');
            }
        }, 10);
    }

    return {
        toggleAcordeon, toggleSplit, render, crearSlot, borrarSlot, clickEnSlot, cargarPDFEnSlot
    };
})();

// API Pública delegada al objeto global (para event delegation y retrocompatibilidad)
window.toggleAcordeonPDF = PDFManager.toggleAcordeon;
window.renderRecursos = PDFManager.render;
window.crearSlotRecurso = PDFManager.crearSlot;
window.borrarSlot = PDFManager.borrarSlot;
window.clickEnSlot = PDFManager.clickEnSlot;
window.cargarPDFEnSlot = PDFManager.cargarPDFEnSlot;

CommandRegistry.register('borrarSlot', ({idx}, e) => PDFManager.borrarSlot(Number(idx), e));