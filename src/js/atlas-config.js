// Parámetros de Atlas: no cambia la configuración de Omnisciente.
const AtlasConfig = Object.freeze({
    batchSize: 6,
    stride: 3,
    maxCalls: 100,
    maxPromptChars: 12000,
    maxIslandSize: 12,
    maxPasses: 2,
    frontierSize: 6,
    version: 1,
    // Relaciones almacenadas (source [relation] target).
    relations: Object.freeze({
        requiere: 'requiere',
        generaliza: 'generaliza',
        caso: 'es caso particular de',
        caracteriza: 'caracteriza',
        implica: 'implica',
        demuestra: 'demuestra',
        construye: 'construye',
        aplica: 'aplica a',
        equivale: 'equivale a',
        ejemplo: 'es ejemplo de'
    }),
    // Relaciones en las que target es el concepto base y source el derivado (flujo visual target -> source).
    reverseStored: Object.freeze(['requiere', 'caso', 'ejemplo', 'caracteriza', 'demuestra', 'aplica']),
    // Etiquetas en sentido constructivo (Origen base -> Destino derivado) para flechas y selector UI.
    flowLabels: Object.freeze({
        requiere: 'es base de',
        generaliza: 'generaliza',
        caso: 'generaliza',
        ejemplo: 'ejemplificado en',
        caracteriza: 'caracterizado por',
        implica: 'implica',
        demuestra: 'demostrado en',
        construye: 'construye',
        aplica: 'se aplica en',
        equivale: 'equivale a'
    }),
    // Opciones del selector en sentido constructivo (Origen -> Destino).
    flowOptions: Object.freeze([
        ['base_de', 'es base de'],
        ['generaliza', 'generaliza'],
        ['ejemplifica_en', 'ejemplificado en'],
        ['caracterizado_por', 'caracterizado por'],
        ['implica', 'implica'],
        ['demostrado_en', 'demostrado en'],
        ['construye', 'construye'],
        ['se_aplica_en', 'se aplica en'],
        ['equivale', 'equivale a']
    ]),
    // Alias inversos que canonizan al esquema almacenado invirtiendo (source, target).
    inverseToCanonical: Object.freeze({
        caso: 'generaliza',
        base_de: 'requiere',
        ejemplifica_en: 'ejemplo',
        caracterizado_por: 'caracteriza',
        demostrado_en: 'demuestra',
        se_aplica_en: 'aplica'
    }),
    inverse: Object.freeze({ generaliza: 'caso', caso: 'generaliza', equivale: 'equivale' })
});
