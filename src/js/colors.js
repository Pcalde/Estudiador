// ════════════════════════════════════════════════════════════════
// COLORS.JS — Motor de temas y colores dinámicos
// Cargado antes de: asignaturas.js, agenda.js, settings.js, app.js
// Dependencias globales: State, Util, Logger (app.js/boot)
// ════════════════════════════════════════════════════════════════

const COLOR_PRESETS = Object.freeze({'default': true, 'nord': true, 'abyss': true, 'yahrnam': true, 'terminal': true, 'vaporwave': true, 'academia': true});
const THEME_COLOR_KEYS = ["--bg-color", "--menu-color", "--card-bg", "--text-main", "--border", "--accent", "--pomo-work", "--pomo-short", "--pomo-long", "--status-green", "--status-red", "--status-yellow", "--status-blue"];

let currentCustomPalette = {};
let currentPresetName = 'default';

function guardarColoresGlobales(basePreset = currentPresetName, overrides = currentCustomPalette) {
    Perfil.local.setItem('estudiador_paleta_global', JSON.stringify({ basePreset, overrides }));
}

function inyectarVariablesCSS(paleta) {
    const root = document.documentElement;
    Object.keys(paleta).forEach(key => {
        root.style.setProperty(key, paleta[key]);
        const input = document.querySelector(`input[data-var="${key}"]`);
        if (input) input.value = paleta[key];
    });
    actualizarContrastesTema();
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme && paleta['--menu-color']) {
        metaTheme.setAttribute('content', paleta['--menu-color']);
    }
    document.dispatchEvent(new CustomEvent('app:palette-changed'));
}

// Canvas/Vis/Chart necesitan un color resuelto, no una referencia var(...).
function themeColor(token) {
    const probe=document.createElement('span');
    probe.style.color='var('+token+')';
    probe.hidden=true;
    document.body.appendChild(probe);
    let color=getComputedStyle(probe).color;
    probe.remove();
    if(color.startsWith('color(srgb ')) {
        const values=color.slice(11,-1).trim().split(/[\s/]+/).map(Number);
        color='rgba('+values.slice(0,3).map(v=>Math.round(v*255)).join(',')+','+(values[3] ?? 1)+')';
    }
    return color;
}

const themeChartPlugin = {
    id:'estudiador-theme',
    beforeUpdate(chart) {
        for(const dataset of chart.data.datasets) {
            if(dataset.themeBackground) dataset.backgroundColor=themeColor(dataset.themeBackground);
            if(dataset.themeBorder) dataset.borderColor=themeColor(dataset.themeBorder);
        }
        for(const scale of Object.values(chart.options.scales || {})) {
            if(scale.title) scale.title.color=themeColor('--text-muted');
            if(scale.ticks) scale.ticks.color=themeColor('--text-muted');
            if(scale.grid) scale.grid.color=themeColor('--border');
        }
        if(chart.options.plugins?.legend?.labels) chart.options.plugins.legend.labels.color=themeColor('--text-muted');
    }
};
document.addEventListener('app:palette-changed',()=>{
    if(typeof Chart!=='undefined') Object.values(Chart.instances || {}).forEach(chart=>chart.update('none'));
});

// Colores de lectura y texto sobre botones: derivados de la paleta, no de su nombre.
function actualizarContrastesTema() {
    const root=document.documentElement;
    const css=getComputedStyle(root);
    const rgb=value=>{
        let hex=value.trim().replace('#','');
        if(hex.length===3) hex=hex.split('').map(c=>c+c).join('');
        return /^[\da-f]{6}$/i.test(hex) ? [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)) : null;
    };
    const luminance=c=>c.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[0.2126,0.7152,0.0722][i],0);
    const ratio=(a,b)=>(Math.max(luminance(a),luminance(b))+0.05)/(Math.min(luminance(a),luminance(b))+0.05);
    const bg=rgb(css.getPropertyValue('--card-bg')) || [30,30,30];
    const text=rgb(css.getPropertyValue('--text-main')) || [224,224,224];
    const readable=source=>{
        const end=ratio([255,255,255],bg)>ratio([0,0,0],bg)?[255,255,255]:[0,0,0];
        let result=source;
        for(let step=0;step<=20 && ratio(result,bg)<4.5;step++) result=source.map((v,i)=>Math.round(v+(end[i]-v)*step/20));
        return 'rgb('+result.join(',')+')';
    };
    for(const token of ['accent','status-red','status-green','status-yellow','status-blue','pomo-work','pomo-short','pomo-long']) {
        const color=rgb(css.getPropertyValue('--'+token));
        if(!color) continue;
        root.style.setProperty('--'+token+'-text',readable(color));
        root.style.setProperty('--on-'+token,ratio([255,255,255],color)>ratio([0,0,0],color)?'#ffffff':'#000000');
    }
    root.style.setProperty('--text-muted',readable(text.map((v,i)=>Math.round(v*.72+bg[i]*.28))));
    root.style.setProperty('--text-subtle',readable(text.map((v,i)=>Math.round(v*.6+bg[i]*.4))));
    root.style.colorScheme=luminance(bg)>0.5?'light':'dark';
}

function cargarColoresGlobales() {
    const raw = Util.loadLS('estudiador_paleta_global', null);
    const saved = (raw && typeof raw === 'object')
        ? raw
        : { basePreset: 'default', overrides: {} };

    if (!COLOR_PRESETS[saved.basePreset]) saved.basePreset = 'default';

    const overrides = (saved.overrides && typeof saved.overrides === 'object')
        ? saved.overrides
        : {};

    const root=document.documentElement;
    THEME_COLOR_KEYS.forEach(key=>root.style.removeProperty(key));
    root.dataset.colorPreset=saved.basePreset;
    const css=getComputedStyle(root);
    const paletaActiva = Object.fromEntries(THEME_COLOR_KEYS.map(key=>[key,css.getPropertyValue(key).trim()]));
    for(const key of THEME_COLOR_KEYS) if(typeof overrides[key]==='string' && /^#[\da-f]{6}$/i.test(overrides[key])) paletaActiva[key]=overrides[key];
    currentPresetName=saved.basePreset;
    currentCustomPalette={...overrides};
    inyectarVariablesCSS(paletaActiva);

    const select = document.getElementById('set-color-preset');
    if (select) {
        select.value = Object.keys(overrides).length > 0 ? 'custom' : saved.basePreset;
    }
}

/**
 * Resuelve el color de una asignatura: primero colores del usuario, luego hash HSL.
 */
function getColorAsignatura(nombreRaw) {
    if (!nombreRaw) return "#888888";
    const nombreNormalizado = String(nombreRaw).trim().toLowerCase();

    const userColors = State.get('userColors') || {};
    const userMatch = Object.keys(userColors).find(k => k.toLowerCase() === nombreNormalizado);
    if (userMatch && userColors[userMatch]) return userColors[userMatch];

    let hash = 0;
    for (let i = 0; i < nombreNormalizado.length; i++) {
        hash = nombreNormalizado.charCodeAt(i) + ((hash << 5) - hash);
    }
    return `hsl(${Math.abs(hash % 360)}, 65%, 55%)`;
}

/** Convierte cualquier color CSS a HEX usando el DOM como intérprete. */
function rgbToHex(col) {
    if (!col) return "#888888";
    if (col.startsWith('#')) return col;
    const temp = document.createElement("div");
    temp.style.color = col;
    document.body.appendChild(temp);
    const color = window.getComputedStyle(temp).color;
    document.body.removeChild(temp);
    const rgb = color.match(/\d+/g);
    if (!rgb) return "#888888";
    return "#" + ((1 << 24) + (parseInt(rgb[0]) << 16) + (parseInt(rgb[1]) << 8) + parseInt(rgb[2])).toString(16).slice(1);
}

/** Wrapper que lee la biblioteca del Estado para el panel de ajustes. */
function renderColorSettings() {
    UI.renderColorSettings(State.get('biblioteca') || {});
}

// Expuestos en window para módulos cargados antes de conocer el scope
window.getColorAsignatura = getColorAsignatura;
window.rgbToHex = rgbToHex;
