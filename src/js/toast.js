// ════════════════════════════════════════════════════════════════
// TOAST.JS — Sistema de Notificaciones No Bloqueantes
// ════════════════════════════════════════════════════════════════

const Toast = (() => {
    let container = null;
    const _activeProgress = {};
    const MAX_VISIBLE = 4;

    function _initContainer() {
        if (container) return;
        container = document.createElement('div');
        container.id = 'toast-container';
        container.setAttribute('role', 'status');
        container.setAttribute('aria-live', 'polite');
        document.body.appendChild(container);
    }

    function _trimOldToasts() {
        if (!container) return;
        const removable = [...container.querySelectorAll('.est-toast[data-ephemeral="1"]')];
        while (removable.length >= MAX_VISIBLE) {
            const first = removable.shift();
            first?.remove();
        }
    }

    function _dismiss(el) {
        if (!el || !el.isConnected) return;
        el.classList.remove('visible');
        setTimeout(() => { if (el.parentNode) el.remove(); }, 260);
    }

    function showProgress(id, msg, percentage) {
        _initContainer();
        let pToast = _activeProgress[id];

        if (!pToast) {
            const el = document.createElement('div');
            el.className = 'est-toast';
            el.style.borderLeftColor = 'var(--accent)';
            el.style.flexDirection = 'column';
            el.style.alignItems = 'stretch';
            el.style.minWidth = '240px';
            el.innerHTML = `
                <span class="t-msg" style="font-size:0.9em;font-weight:500;">${escapeHtml(msg)}</span>
                <div style="width:100%;height:4px;background:color-mix(in srgb,var(--text-main) 10%,transparent);border-radius:2px;overflow:hidden;">
                    <div class="t-bar" style="width:${Number(percentage) || 0}%;height:100%;background:var(--accent);transition:width 0.3s ease;"></div>
                </div>`;
            container.appendChild(el);
            pToast = {
                el,
                msgNode: el.querySelector('.t-msg'),
                barNode: el.querySelector('.t-bar')
            };
            _activeProgress[id] = pToast;
            requestAnimationFrame(() => el.classList.add('visible'));
        } else {
            pToast.msgNode.innerText = msg;
            pToast.barNode.style.width = `${Number(percentage) || 0}%`;
        }
    }

    function removeProgress(id) {
        const pToast = _activeProgress[id];
        if (pToast) {
            _dismiss(pToast.el);
            delete _activeProgress[id];
        }
    }

    function show(msg, type = 'info', duration = 3400) {
        _initContainer();
        _trimOldToasts();

        const colors = {
            info:    'var(--status-blue-text, var(--status-blue, #2196F3))',
            success: 'var(--status-green-text, var(--status-green, #4CAF50))',
            warning: 'var(--status-yellow-text, var(--status-yellow, #FFC107))',
            error:   'var(--status-red-text, var(--status-red, #f44336))'
        };
        const icons = {
            info:    '<i class="fa-solid fa-circle-info" aria-hidden="true"></i>',
            success: '<i class="fa-solid fa-circle-check" aria-hidden="true"></i>',
            warning: '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>',
            error:   '<i class="fa-solid fa-circle-xmark" aria-hidden="true"></i>'
        };

        const color = colors[type] || colors.info;
        const icon  = icons[type]  || icons.info;

        const toast = document.createElement('div');
        toast.className = 'est-toast';
        toast.dataset.ephemeral = '1';
        toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
        toast.style.borderLeftColor = color;

        toast.innerHTML = `
            <div class="est-toast-body">
                <span style="color:${color};font-size:1.05em;flex-shrink:0;">${icon}</span>
                <span class="est-toast-msg">${escapeHtml(msg)}</span>
            </div>
            <button type="button" class="est-toast-close" aria-label="Cerrar aviso">
                <i class="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>`;

        let timer = setTimeout(() => _dismiss(toast), duration);
        toast.addEventListener('mouseenter', () => clearTimeout(timer));
        toast.addEventListener('mouseleave', () => { timer = setTimeout(() => _dismiss(toast), 1800); });
        toast.querySelector('.est-toast-close').onclick = () => {
            clearTimeout(timer);
            _dismiss(toast);
        };

        container.appendChild(toast);
        requestAnimationFrame(() => toast.classList.add('visible'));
    }

    function ask(msg, onConfirm, onCancel = () => {}, opts = {}) {
        _initContainer();
        const okLabel = opts.okLabel || 'Sobreescribir';
        const cancelLabel = opts.cancelLabel || 'Cancelar';

        const toast = document.createElement('div');
        toast.className = 'est-toast';
        toast.style.borderLeftColor = 'var(--status-yellow)';
        toast.style.flexDirection = 'column';
        toast.style.alignItems = 'stretch';
        toast.style.minWidth = '270px';

        toast.innerHTML = `
            <div style="display:flex;align-items:flex-start;gap:10px;">
                <span style="color:var(--status-yellow-text);font-size:1.15em;margin-top:2px;">
                    <i class="fa-solid fa-cloud-arrow-down" aria-hidden="true"></i>
                </span>
                <span style="line-height:1.4;">${escapeHtml(msg)}</span>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
                <button type="button" class="t-btn-cancel" style="background:transparent;border:1px solid var(--border);color:var(--text-muted);padding:6px 12px;border-radius:4px;cursor:pointer;font-size:0.88em;">
                    ${escapeHtml(cancelLabel)}
                </button>
                <button type="button" class="t-btn-ok" style="background:var(--status-yellow);color:var(--on-status-yellow);border:none;padding:6px 12px;border-radius:4px;cursor:pointer;font-weight:bold;font-size:0.88em;">
                    ${escapeHtml(okLabel)}
                </button>
            </div>`;

        container.appendChild(toast);
        requestAnimationFrame(() => toast.classList.add('visible'));

        toast.querySelector('.t-btn-ok').onclick = () => { _dismiss(toast); onConfirm(); };
        toast.querySelector('.t-btn-cancel').onclick = () => { _dismiss(toast); onCancel(); };
    }

    return { show, ask, showProgress, removeProgress };
})();

window.Toast = Toast;
