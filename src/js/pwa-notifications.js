// ════════════════════════════════════════════════════════════════
// PWA-NOTIFICATIONS.JS — Registro SW, instalación PWA y notificaciones
// ════════════════════════════════════════════════════════════════

const PWANotifications = (() => {
    const PREF_KEY = 'estudiador_notifications_enabled';
    let _deferredPrompt = null;
    let _swReg = null;

    function _canRegisterSW() {
        if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
        const p = window.location.protocol;
        const h = window.location.hostname;
        return p === 'https:' || h === 'localhost' || h === '127.0.0.1';
    }

    function _isEnabled() {
        try {
            if (typeof Perfil !== 'undefined' && Perfil.local) {
                const v = Perfil.local.getItem(PREF_KEY);
                return v === null ? true : v === 'true';
            }
            const v = localStorage.getItem(PREF_KEY);
            return v === null ? true : v === 'true';
        } catch (_) {
            return true;
        }
    }

    function _setEnabled(val) {
        try {
            if (typeof Perfil !== 'undefined' && Perfil.local) {
                Perfil.local.setItem(PREF_KEY, String(!!val));
            } else {
                localStorage.setItem(PREF_KEY, String(!!val));
            }
        } catch (_) {}
    }

    function _updateInstallButtons(visible) {
        ['btn-pwa-install', 'btn-pwa-install-settings'].forEach((id) => {
            const btn = document.getElementById(id);
            if (!btn) return;
            btn.classList.toggle('hidden', !visible);
        });
    }

    function _updateNotificationButton() {
        const btn = document.getElementById('btn-toggle-notificaciones');
        if (!btn) return;

        if (typeof Notification === 'undefined') {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-bell-slash" aria-hidden="true"></i> No soportadas';
            return;
        }

        const perm = Notification.permission;
        const active = perm === 'granted' && _isEnabled();
        btn.setAttribute('aria-pressed', String(active));

        if (perm === 'denied') {
            btn.innerHTML = '<i class="fa-solid fa-bell-slash" aria-hidden="true"></i> Bloqueadas';
            btn.title = 'Notificaciones bloqueadas en la configuración del navegador';
        } else if (active) {
            btn.innerHTML = '<i class="fa-solid fa-bell" aria-hidden="true"></i> Avisos activos';
            btn.title = 'Desactivar avisos de Pomodoro';
        } else {
            btn.innerHTML = '<i class="fa-regular fa-bell-slash" aria-hidden="true"></i> Avisos';
            btn.title = 'Activar notificaciones cuando acabe el temporizador';
        }
    }

    async function promptInstall() {
        if (!_deferredPrompt) {
            if (typeof Toast !== 'undefined') {
                Toast.show('Usa "Añadir a pantalla de inicio" o el icono de instalación del navegador.', 'info');
            }
            return;
        }
        try {
            _deferredPrompt.prompt();
            const choice = await _deferredPrompt.userChoice;
            if (choice?.outcome === 'accepted') {
                _deferredPrompt = null;
                _updateInstallButtons(false);
            }
        } catch (_) {}
    }

    async function toggleNotifications() {
        if (typeof Notification === 'undefined') {
            if (typeof Toast !== 'undefined') Toast.show('Tu navegador no admite notificaciones nativas.', 'warning');
            return;
        }
        if (Notification.permission === 'denied') {
            if (typeof Toast !== 'undefined') {
                Toast.show('Permiso bloqueado. Activa las notificaciones desde los ajustes del navegador.', 'warning');
            }
            _updateNotificationButton();
            return;
        }
        if (Notification.permission === 'default') {
            const res = await Notification.requestPermission();
            if (res === 'granted') {
                _setEnabled(true);
                if (typeof Toast !== 'undefined') Toast.show('Notificaciones de Pomodoro activadas.', 'success');
            } else {
                _setEnabled(false);
            }
            _updateNotificationButton();
            return;
        }
        const next = !_isEnabled();
        _setEnabled(next);
        _updateNotificationButton();
        if (typeof Toast !== 'undefined') {
            Toast.show(next ? 'Avisos de Pomodoro activados.' : 'Avisos de Pomodoro silenciados.', 'info');
        }
    }

    function sendNotification(title, body, tag = 'estudiador-pomo') {
        if (typeof Notification === 'undefined') return;
        if (Notification.permission !== 'granted' || !_isEnabled()) return;

        const options = {
            body,
            tag,
            renotify: true,
            icon: './assets/icons/icon-192.png',
            badge: './assets/icons/icon-192.png'
        };

        if (_swReg && typeof _swReg.showNotification === 'function') {
            _swReg.showNotification(title, options).catch(() => {
                try { new Notification(title, options); } catch (_) {}
            });
        } else {
            try { new Notification(title, options); } catch (_) {}
        }
    }

    function init() {
        if (_canRegisterSW()) {
            navigator.serviceWorker.register('./sw.js', { scope: './' })
                .then((reg) => { _swReg = reg; })
                .catch(() => null);
        }

        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            _deferredPrompt = e;
            _updateInstallButtons(true);
        });

        window.addEventListener('appinstalled', () => {
            _deferredPrompt = null;
            _updateInstallButtons(false);
            if (typeof Toast !== 'undefined') Toast.show('Estudiador Pro instalada en tu dispositivo.', 'success');
        });

        document.getElementById('btn-pwa-install')?.addEventListener('click', promptInstall);
        document.getElementById('btn-pwa-install-settings')?.addEventListener('click', promptInstall);
        document.getElementById('btn-toggle-notificaciones')?.addEventListener('click', toggleNotifications);

        if (typeof EventBus !== 'undefined' && typeof EventBus.on === 'function') {
            EventBus.on('pomodoro:finished', (payload) => {
                const asig = payload?.asignatura ? ` en ${payload.asignatura}` : '';
                sendNotification('Pomodoro completado', `Sesión de trabajo terminada${asig}. Toca descansar.`, 'pomo-work-done');
            });
            EventBus.on('pomodoro:break-finished', (payload) => {
                const label = payload?.modo === 'long' ? 'Descanso largo terminado' : 'Descanso terminado';
                sendNotification(label, 'Listo para retomar el estudio.', 'pomo-break-done');
            });
        }

        _updateNotificationButton();
    }

    document.addEventListener('DOMContentLoaded', init);

    return { promptInstall, toggleNotifications, sendNotification };
})();
