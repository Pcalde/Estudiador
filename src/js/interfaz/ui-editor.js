// ════════════════════════════════════════════════════════════════
// UI-EDITOR.JS — Editor visual de tarjetas, preview LaTeX y JSON
// ════════════════════════════════════════════════════════════════

const UIEditor = (() => {
    let _baseline = '';
    let _previewTimer = null;

    function _snapshot() {
        const d = getEditorData();
        return JSON.stringify(d);
    }

    function resetDirty() {
        _baseline = _snapshot();
    }

    function isDirty() {
        const card = document.getElementById('editor-card');
        if (!card || card.classList.contains('hidden')) return false;
        return _snapshot() !== _baseline;
    }

    function _renderPreview() {
        const box = document.getElementById('editor-preview-box');
        if (!box || box.classList.contains('hidden')) return;
        const raw = document.getElementById('edit-contenido')?.value || '';
        const sane = typeof Parser !== 'undefined'
            ? (/\\begin\{|\\item\b|\\cajaeq/.test(raw) ? Parser.cleanLatexToHtml(raw) : Parser.sanearLatex(raw))
            : raw;
        box.innerHTML = typeof window.sanitizeStudyHtml === 'function'
            ? window.sanitizeStudyHtml(sane)
            : sane;
        if (typeof UICore !== 'undefined' && UICore.renderizarMatematicas) {
            UICore.renderizarMatematicas(box);
        } else if (typeof MathJax !== 'undefined' && MathJax.typesetPromise) {
            MathJax.typesetClear?.([box]);
            MathJax.typesetPromise([box]).catch(() => null);
        }
    }

    function _bindPreviewAndDirty() {
        const card = document.getElementById('editor-card');
        if (!card || card.dataset.boundPreview) return;
        card.dataset.boundPreview = '1';

        const toggleBtn = document.getElementById('btn-toggle-editor-preview');
        const grid = document.getElementById('editor-workspace-grid');
        const box = document.getElementById('editor-preview-box');
        toggleBtn?.addEventListener('click', () => {
            if (!box || !grid) return;
            const show = box.classList.contains('hidden');
            box.classList.toggle('hidden', !show);
            grid.classList.toggle('with-preview', show);
            toggleBtn.innerHTML = show
                ? '<i class="fa-solid fa-eye-slash" aria-hidden="true"></i> Ocultar vista previa'
                : '<i class="fa-solid fa-eye" aria-hidden="true"></i> Vista previa';
            if (show) _renderPreview();
        });

        document.getElementById('edit-contenido')?.addEventListener('input', () => {
            clearTimeout(_previewTimer);
            _previewTimer = setTimeout(_renderPreview, 240);
        });
    }

    function abrirEditorAmigable(concepto, idxNavegacion, totalCola) {
        _bindPreviewAndDirty();
        if (typeof UI !== 'undefined' && UI.ocultarTodo) UI.ocultarTodo();
        const editorCard = document.getElementById('editor-card');
        if (editorCard) editorCard.classList.remove('hidden');

        const heading = editorCard?.querySelector('.panel-header h3');
        if (heading) heading.textContent = 'Editar Tarjeta';

        const f = (id) => document.getElementById(id);
        if (f('edit-titulo'))    f('edit-titulo').value    = concepto.Titulo    || '';
        if (f('edit-contenido')) f('edit-contenido').value = concepto.Contenido || '';
        if (f('edit-tema'))      f('edit-tema').value      = concepto.Tema      || 1;
        if (f('edit-apartado'))  f('edit-apartado').value  = concepto.Apartado  || 'Definición';

        const idxLabel = f('edit-idx-label');
        if (idxLabel) idxLabel.innerText = `(Tarjeta ${idxNavegacion + 1} de ${totalCola})`;

        document.getElementById('btn-edit-prev')?.classList.remove('hidden');
        document.getElementById('btn-edit-next')?.classList.remove('hidden');
        resetDirty();
        _renderPreview();
    }

    function abrirEditorNuevaTarjeta(asigActual) {
        _bindPreviewAndDirty();
        if (typeof UI !== 'undefined' && UI.ocultarTodo) UI.ocultarTodo();
        const editorCard = document.getElementById('editor-card');
        if (editorCard) editorCard.classList.remove('hidden');

        const heading = editorCard?.querySelector('.panel-header h3');
        if (heading) heading.textContent = 'Nueva Tarjeta';

        const f = (id) => document.getElementById(id);
        if (f('edit-titulo'))    f('edit-titulo').value    = '';
        if (f('edit-contenido')) f('edit-contenido').value = '';
        if (f('edit-tema'))      f('edit-tema').value      = 1;
        if (f('edit-apartado'))  f('edit-apartado').value  = 'Definición';

        const idxLabel = f('edit-idx-label');
        if (idxLabel) idxLabel.innerText = `Asignatura: ${asigActual}`;

        document.getElementById('btn-edit-prev')?.classList.add('hidden');
        document.getElementById('btn-edit-next')?.classList.add('hidden');
        resetDirty();
        _renderPreview();
        f('edit-titulo')?.focus();
    }

    function getEditorData() {
        return {
            titulo:    document.getElementById('edit-titulo')?.value.trim()    || '',
            contenido: document.getElementById('edit-contenido')?.value.trim() || '',
            tema:      parseInt(document.getElementById('edit-tema')?.value)   || 1,
            apartado:  document.getElementById('edit-apartado')?.value         || 'Definición'
        };
    }

    function limpiarEditorData() {
        const t = document.getElementById('edit-titulo');
        const c = document.getElementById('edit-contenido');
        if (t) t.value = '';
        if (c) c.value = '';
        resetDirty();
    }

    function mostrarFeedbackGuardadoEditor() {
        const btn = document.getElementById('btn-guardarnuevoconcepto');
        if (!btn) return;
        const original = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-check"></i> ¡Guardado!';
        setTimeout(() => { btn.innerHTML = original; }, 1000);
    }

    function setBtnIAModo(isProcessing) {
        const btn = document.getElementById('btn-guardarnuevoconcepto');
        if (!btn) return;
        if (isProcessing) {
            btn.dataset.original = btn.innerHTML;
            btn.innerHTML        = '<i class="fa-solid fa-microchip fa-fade"></i> Pensando...';
            btn.disabled         = true;
        } else {
            btn.innerHTML = btn.dataset.original || '<div class="btn-content"><i class="fa-solid fa-floppy-disk"></i> <span>Guardar</span></div>';
            btn.disabled  = false;
        }
    }

    function abrirEditorJSON(tarjetasSaneadas) {
        if (typeof UI !== 'undefined' && UI.ocultarTodo) UI.ocultarTodo();
        document.getElementById('json-editor-card')?.classList.remove('hidden');
        const area = document.getElementById('json-editor-area');
        if (area) area.value = JSON.stringify(tarjetasSaneadas, null, 4);
    }

    function cancelarEdicion(hasAsignatura) {
        if (typeof UI !== 'undefined' && UI.ocultarTodo) UI.ocultarTodo();
        if (hasAsignatura) {
            document.getElementById('study-card')?.classList.remove('hidden');
        } else {
            if (typeof UICore !== 'undefined' && UICore.updateWelcomeScreen) UICore.updateWelcomeScreen();
            document.getElementById('welcome-screen')?.classList.remove('hidden');
        }
    }

    function pedirNombreAsignatura(callback) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;background:color-mix(in srgb, var(--bg-color) 75%, transparent);display:flex;justify-content:center;align-items:center;z-index:var(--z-submodal,9700);backdrop-filter:blur(4px);padding:16px;';

        const modal = document.createElement('div');
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.style.cssText = 'background:var(--card-bg);padding:24px;border-radius:12px;width:min(360px,100%);box-sizing:border-box;border:1px solid var(--border-light);box-shadow:var(--shadow-lg);';

        const header = document.createElement('div');
        header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;';
        const title = document.createElement('h3');
        title.innerText = 'Nueva Asignatura';
        title.style.cssText = 'margin:0;color:var(--text-main);font-size:1.15em;';
        const btnCerrar = document.createElement('button');
        btnCerrar.type = 'button';
        btnCerrar.setAttribute('aria-label', 'Cancelar');
        btnCerrar.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
        btnCerrar.style.cssText = 'background:none;border:0;color:var(--text-muted);cursor:pointer;font-size:1.1em;padding:4px 6px;';
        header.append(title, btnCerrar);

        const input = document.createElement('input');
        input.type        = 'text';
        input.placeholder = 'Nombre (ej: Termodinámica)';
        input.style.cssText = 'width:100%;padding:10px 12px;margin-bottom:8px;border-radius:6px;border:1px solid var(--border-light);background:var(--bg-color);color:var(--text-main);box-sizing:border-box;outline:none;font-size:1em;';

        const errMsg = document.createElement('p');
        errMsg.setAttribute('role', 'alert');
        errMsg.style.cssText = 'margin:0 0 12px;min-height:1.1em;font-size:0.8em;color:var(--status-red-text);text-align:left;';

        const btnContainer = document.createElement('div');
        btnContainer.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;';

        const btnSubir = document.createElement('button');
        btnSubir.type = 'button';
        btnSubir.innerHTML = '<i class="fa-solid fa-file-arrow-up" aria-hidden="true"></i> Importar JSON';
        btnSubir.style.cssText = 'margin-right:auto;background:transparent;border:1px solid var(--border-light);color:var(--text-muted);padding:8px 12px;border-radius:6px;cursor:pointer;font-size:0.85em;';

        const btnCancel = document.createElement('button');
        btnCancel.type = 'button';
        btnCancel.innerText = 'Cancelar';
        btnCancel.style.cssText = 'background:var(--surface-1);border:1px solid var(--border);color:var(--text-main);padding:8px 12px;border-radius:6px;cursor:pointer;font-size:0.85em;';

        const btnOk = document.createElement('button');
        btnOk.type = 'button';
        btnOk.innerText = 'Crear';
        btnOk.style.cssText = 'background:var(--accent);color:var(--on-accent);font-weight:bold;border:none;padding:8px 16px;border-radius:6px;cursor:pointer;font-size:0.85em;';

        const close = (payload) => {
            if (overlay.parentNode) document.body.removeChild(overlay);
            callback(payload);
        };
        btnCerrar.onclick = () => close({ action: 'cancel' });
        btnCancel.onclick = () => close({ action: 'cancel' });
        btnSubir.onclick  = () => close({ action: 'import' });
        btnOk.onclick     = () => {
            const val = input.value.trim();
            if (!val) {
                errMsg.textContent = 'Escribe un nombre o pulsa Importar JSON.';
                input.focus();
                return;
            }
            close({ action: 'create', value: val });
        };
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close({ action: 'cancel' }); });
        overlay.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { e.stopPropagation(); close({ action: 'cancel' }); }
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); btnOk.click(); }
        });

        btnContainer.append(btnSubir, btnCancel, btnOk);
        modal.append(header, input, errMsg, btnContainer);
        overlay.appendChild(modal);
        document.body.appendChild(overlay);
        input.focus();
    }

    function setEstadoCargaFragmentacionIA(isProcessing) {
        const btn = document.getElementById('btn-fragmentar-ia');
        if (!btn) return;
        if (isProcessing) {
            btn.dataset.original = btn.innerHTML;
            btn.innerHTML        = '<i class="fa-solid fa-spinner fa-spin"></i> Procesando...';
            btn.disabled         = true;
        } else {
            btn.innerHTML = btn.dataset.original || '<i class="fa-solid fa-scissors"></i> Fragmentar con IA';
            btn.disabled  = false;
        }
    }

    return {
        abrirEditorAmigable,
        abrirEditorNuevaTarjeta,
        getEditorData,
        limpiarEditorData,
        mostrarFeedbackGuardadoEditor,
        setBtnIAModo,
        abrirEditorJSON,
        cancelarEdicion,
        pedirNombreAsignatura,
        setEstadoCargaFragmentacionIA,
        isDirty,
        resetDirty,
    };
})();
