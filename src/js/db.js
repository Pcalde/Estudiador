// ════════════════════════════════════════════════════════════════
// DB.JS — Capa de persistencia asíncrona (IndexedDB)
// Arquitectura Local-First para telemetría masiva y objetos pesados.
// ════════════════════════════════════════════════════════════════

const DB = (() => {
    const DB_NAME = Perfil.nombreDB;
    const DB_VERSION = 1;
    let dbInstance = null;

    // 1. Inicialización y control de Esquema
    const init = () => new Promise((resolve, reject) => {
        if (dbInstance) return resolve(dbInstance);
        
        const request = indexedDB.open(DB_NAME);
        
        request.onupgradeneeded = (e) => {
            const db = e.target.result;
            Logger.info("DB: Construyendo esquema versión " + DB_VERSION);
            
            // Almacén 1: Telemetría de Repasos (FSRS Revlog)
            if (!db.objectStoreNames.contains('fsrs_logs')) {
                // keyPath 'id' autoincremental, no muta la tarjeta
                const logStore = db.createObjectStore('fsrs_logs', { keyPath: 'id', autoIncrement: true });
                logStore.createIndex('cardId', 'cardId', { unique: false });
                logStore.createIndex('synced', 'synced', { unique: false }); // 0 = Pendiente, 1 = Subido a Firebase
                logStore.createIndex('ts', 'ts', { unique: false });
            }

            // Almacén 2: Key-Value Genérico (Para futura migración de Perfil.local)
            if (!db.objectStoreNames.contains('keyval')) {
                db.createObjectStore('keyval', { keyPath: 'key' });
            }
        };

        request.onsuccess = (e) => {
            const db=e.target.result;
            // Abrir la versión instalada, incluso si es v2. Nunca borrar ni degradar almacenes.
            try {
                const tx=db.transaction(['keyval','fsrs_logs'],'readonly');
                if(tx.objectStore('keyval').keyPath!=='key'||tx.objectStore('fsrs_logs').keyPath!=='id'||
                   !tx.objectStore('fsrs_logs').indexNames.contains('synced')) throw Error('Esquema incompatible');
            } catch {
                db.close();
                return reject(Error('El esquema local no es compatible. Conserva los datos y revisa la versión de Estudiador.'));
            }
            dbInstance = db;
            db.onversionchange=()=>{db.close();dbInstance=null;};
            resolve(dbInstance);
        };

        request.onerror = (e) => {
            Logger.error("DB: Error crítico inicializando IndexedDB", e.target.error);
            reject(e.target.error);
        };
    });

    // 2. Operaciones FSRS Revlog
    const addRevlog = async (logEntry) => {
        const db = await init();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('fsrs_logs', 'readwrite');
            const store = tx.objectStore('fsrs_logs');
            
            // Forzamos synced: 0 por defecto
            const entry = { ...logEntry, synced: 0 };
            const req = store.add(entry);
            
            req.onsuccess = () => resolve(req.result);
            req.onerror = (e) => reject(e.target.error);
        });
    };

    const getUnsyncedRevlogs = async () => {
        const db = await init();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('fsrs_logs', 'readonly');
            const store = tx.objectStore('fsrs_logs');
            const index = store.index('synced');
            const req = index.getAll(IDBKeyRange.only(0));
            
            req.onsuccess = () => resolve(req.result);
            req.onerror = (e) => reject(e.target.error);
        });
    };

    const markRevlogsAsSynced = async (idsArray) => {
        const db = await init();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('fsrs_logs', 'readwrite');
            const store = tx.objectStore('fsrs_logs');
            
            idsArray.forEach(id => {
                const req = store.get(id);
                req.onsuccess = () => {
                    const data = req.result;
                    if (data) {
                        data.synced = 1;
                        store.put(data);
                    }
                };
            });
            
            tx.oncomplete = () => resolve();
            tx.onerror = (e) => reject(e.target.error);
        });
    };

    // 3. Operaciones Key-Value (Preparación para migraciones)
    const setVars = async (values, repasos) => {
        const snapshot = structuredClone(values);
        const db = await init();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(repasos === undefined ? ['keyval'] : ['keyval', 'fsrs_logs'], 'readwrite');
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error || new Error('Guardado cancelado.'));
            const store = tx.objectStore('keyval');
            try {
                Object.entries(snapshot).forEach(([key, value]) => store.put({ key, value }));
                if (repasos !== undefined) {
                    const logs = tx.objectStore('fsrs_logs');
                    logs.clear();
                    repasos.forEach(log => logs.add(log));
                }
            } catch (error) {
                tx.abort();
                reject(error);
            }
        });
    };
    async function leerCopia(claves) {
        const db = await init();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(['keyval', 'fsrs_logs'], 'readonly');
            const store = tx.objectStore('keyval');
            const lecturas = claves.map(key => [key, store.get(key)]);
            const logs = tx.objectStore('fsrs_logs').getAll();
            tx.onabort = () => reject(tx.error || new Error('Lectura cancelada.'));
            tx.oncomplete = () => resolve({
                datos: Object.fromEntries(lecturas.map(([key, req]) => [key, req.result?.value ?? null])),
                repasos: logs.result
            });
        });
    }
    const setVar = (key, value) => setVars({ [key]: value });

    const clearLocalData = async () => {
        const db = await init();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(['keyval', 'fsrs_logs'], 'readwrite');
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error || new Error('No se pudo restablecer la base local.'));
            tx.objectStore('keyval').clear();
            tx.objectStore('fsrs_logs').clear();
        });
    };

    const getVar = async (key) => {
        const db = await init();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('keyval', 'readonly');
            const req = tx.objectStore('keyval').get(key);
            req.onsuccess = () => resolve(req.result ? req.result.value : null);
            req.onerror = (e) => reject(e.target.error);
        });
    };

    const getAll = async (storeName) => {
        const db = await init();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, 'readonly');
            const req = tx.objectStore(storeName).getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = (e) => reject(e.target.error);
        });
    };

    return { 
        init, leerCopia, addRevlog, getUnsyncedRevlogs, markRevlogsAsSynced, setVar, setVars, getVar, clearLocalData,
        getAll // <--- Añadir aquí
    };
})();
