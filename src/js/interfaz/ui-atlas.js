// Capa de juego independiente; usa el mismo motor Vis.js y tokens CSS que UIGraph.
const UIAtlas = (() => {
    let root, network, map, progress, cards = [], asig = '', scope = '', island = null, busy = false, cancel = false;
    let selected = [], priorContext = null, saveQueue = Promise.resolve(), layout = new Map(), labelCache = new Map();

    const $ = id => root.querySelector('#atlas-' + id);
    const css = (n, f) => typeof themeColor === 'function' ? themeColor(n) : getComputedStyle(document.body).getPropertyValue(n).trim() || f;
    const card = id => cards.find(c => String(c.id) === String(id));
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    const GENERIC_TITLE_RE = /^(proposición|proposicion|lema|observación|observacion|definición|definicion|ejemplo|ejemplos|teorema|corolario|nota|axioma|ejercicio|demostración|demostracion|proposición anterior)(\s*\(auto\))?\s*\d*$/i;
    const ALLOWED_TAGS = new Set(['P', 'BR', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'U', 'CODE', 'PRE', 'BLOCKQUOTE', 'SUB', 'SUP', 'SPAN', 'DIV', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
    const DROP_TAGS = 'script,style,iframe,object,embed,svg,math,form,input,button,textarea,select,link,meta,base';

    const PLAIN_MACROS = [
        [/\\faktor\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2'],
        [/\\(?:anillo)(?![a-zA-Z])/g, 'A'], [/\\(?:cuerpo)(?![a-zA-Z])/g, 'K'], [/\\(?:grupo)(?![a-zA-Z])/g, 'G'],
        [/\\(?:ideal)(?![a-zA-Z])/g, 'I'], [/\\(?:primo)(?![a-zA-Z])/g, 'p'], [/\\(?:maximal)(?![a-zA-Z])/g, 'm'],
        [/\\(?:naturales)(?![a-zA-Z])/g, 'ℕ'], [/\\(?:enteros)(?![a-zA-Z])/g, 'ℤ'], [/\\(?:racionales)(?![a-zA-Z])/g, 'ℚ'],
        [/\\(?:reales)(?![a-zA-Z])/g, 'ℝ'], [/\\(?:complejos)(?![a-zA-Z])/g, 'ℂ'], [/\\(?:categ)(?![a-zA-Z])/g, 'C'],
        [/\\(?:CRing)(?![a-zA-Z])/g, 'CRing'], [/\\(?:Cat)(?![a-zA-Z])/g, 'Cat'], [/\\(?:Set)(?![a-zA-Z])/g, 'Set'],
        [/\\(?:Grp)(?![a-zA-Z])/g, 'Grp'], [/\\(?:Ab)(?![a-zA-Z])/g, 'Ab'], [/\\(?:Top)(?![a-zA-Z])/g, 'Top'],
        [/\\(?:sii|iff|Longleftrightarrow)(?![a-zA-Z])/g, '⇔'], [/\\(?:si|implies|Longrightarrow)(?![a-zA-Z])/g, '⇒'],
        [/\\(?:xrightarrow\{\\sim\}|overset\{\\sim\}\{\\to\}|isom)(?![a-zA-Z])/g, '→~'],
        [/\\(?:longrightarrow|rightarrow|to)(?![a-zA-Z])/g, '→'], [/\\(?:longmapsto|mapsto)(?![a-zA-Z])/g, '↦'],
        [/\\(?:hookrightarrow)(?![a-zA-Z])/g, '↪'], [/\\(?:geq|ge)(?![a-zA-Z])/g, '≥'], [/\\(?:leq|le)(?![a-zA-Z])/g, '≤'],
        [/\\(?:neq|ne)(?![a-zA-Z])/g, '≠'], [/\\(?:simeq|cong)(?![a-zA-Z])/g, '≃'], [/\\(?:equiv)(?![a-zA-Z])/g, '≡'],
        [/\\(?:subsetneq)(?![a-zA-Z])/g, '⊊'], [/\\(?:subseteq)(?![a-zA-Z])/g, '⊆'], [/\\(?:subset)(?![a-zA-Z])/g, '⊂'],
        [/\\(?:notin)(?![a-zA-Z])/g, '∉'], [/\\(?:in)(?![a-zA-Z])/g, '∈'], [/\\(?:forall)(?![a-zA-Z])/g, '∀'], [/\\(?:exists)(?![a-zA-Z])/g, '∃'],
        [/\\(?:otimes)(?![a-zA-Z])/g, '⊗'], [/\\(?:bigoplus|oplus)(?![a-zA-Z])/g, '⊕'], [/\\(?:times)(?![a-zA-Z])/g, '×'],
        [/\\(?:circ)(?![a-zA-Z])/g, '∘'], [/\\(?:varnothing|emptyset)(?![a-zA-Z])/g, '∅'], [/\\(?:bullet)(?![a-zA-Z])/g, '•'],
        [/\\(?:dots|ldots|cdots)(?![a-zA-Z])/g, '…'], [/\\(?:phi|varphi)(?![a-zA-Z])/g, 'φ'], [/\\(?:epsilon|varepsilon)(?![a-zA-Z])/g, 'ε']
    ];

    // Limpia HTML y convierte LaTeX básico a texto legible para nodos en canvas y <select>.
    function plainMath(raw) {
        let s = String(raw ?? '')
            .replace(/\\begin\{[a-zA-Z*]+\}|\\end\{[a-zA-Z*]+\}/g, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
        for (const [re, rep] of PLAIN_MACROS) s = s.replace(re, rep);
        for (let i = 0; i < 3; i++) {
            s = s.replace(/\\(?:mathbf|mathcal|mathbb|mathfrak|mathrm|mathsf|textbf|textit|text|operatorname|overline|underline|hat|tilde|bar)\s*\{([^{}]*)\}/g, '$1');
        }
        return s
            .replace(/\$\$?/g, '')
            .replace(/\\[\[\]()]/g, '')
            .replace(/\\(?:left|right|big|Big|bigg|Bigg|quad|qquad|displaystyle|limits)\b/g, '')
            .replace(/\\(?:hspace|vspace)\s*\{[^}]*\}/g, ' ')
            .replace(/\\\\/g, ' ')
            .replace(/\\[a-zA-Z]+/g, '')
            .replace(/[{}]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function buildLabels() {
        labelCache.clear();
        const bases = cards.map((c, idx) => plainMath(c.Titulo) || ('Concepto ' + (idx + 1)));
        const freq = new Map();
        for (const b of bases) {
            const k = b.toLocaleLowerCase();
            freq.set(k, (freq.get(k) || 0) + 1);
        }
        cards.forEach((c, idx) => {
            const id = String(c.id), base = bases[idx];
            const needsHint = GENERIC_TITLE_RE.test(base) || (freq.get(base.toLocaleLowerCase()) || 0) > 1;
            if (!needsHint) {
                const clipped = base.length > 72 ? base.slice(0, 69) + '…' : base;
                labelCache.set(id, { node: clipped, select: clipped });
                return;
            }
            const body = plainMath(c.Contenido);
            const snippet = body.length > 44 ? body.slice(0, 41).replace(/\s+\S*$/, '') + '…' : body;
            labelCache.set(id, {
                node: snippet ? `${base}\n«${snippet}»` : `${base} #${idx + 1}`,
                select: snippet ? `${base} · ${snippet}` : `${base} (#${idx + 1})`
            });
        });
    }

    const text = (id, forNode = false) => {
        const entry = labelCache.get(String(id));
        if (entry) return forNode ? entry.node : entry.select;
        return plainMath(card(id)?.Titulo || id);
    };

    // Sanitiza HTML conservando estructura (listas, énfasis, saltos) y protegiendo bloques LaTeX (<, >, &=).
    function safeCardHtml(raw) {
        let source = String(raw ?? '');
        if (typeof Parser !== 'undefined' && typeof Parser.sanearLatex === 'function') {
            source = Parser.sanearLatex(source);
        }
        const mathSlots = [];
        const mathRe = /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\begin\{([a-zA-Z*]+)\}[\s\S]*?\\end\{\1\}|\$(?:\\.|[^$\\])*?\$/g;
        let protectedHtml = source.replace(mathRe, match => {
            const cleaned = match
                .replace(/<br\s*\/?>/gi, '\\\\')
                .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
            const idx = mathSlots.push(cleaned) - 1;
            return `@@ATLAS_MATH_${idx}@@`;
        });
        if (!/<(?:p|br|ul|ol|li|div|table)\b/i.test(protectedHtml)) {
            protectedHtml = protectedHtml.replace(/\r?\n\r?\n+/g, '<br><br>').replace(/\r?\n/g, '<br>');
        }
        const doc = new DOMParser().parseFromString(protectedHtml, 'text/html');
        doc.querySelectorAll(DROP_TAGS).forEach(n => n.remove());
        function clean(node) {
            if (node.nodeType === 3) return;
            if (node.nodeType !== 1) { node.remove(); return; }
            if (!ALLOWED_TAGS.has(node.tagName)) {
                while (node.firstChild) node.parentNode.insertBefore(node.firstChild, node);
                node.remove();
                return;
            }
            for (const attr of [...node.attributes]) {
                if (attr.name !== 'class' || !/^[a-zA-Z0-9_\-\s]+$/.test(attr.value)) {
                    node.removeAttribute(attr.name);
                }
            }
            for (const child of [...node.childNodes]) clean(child);
        }
        for (const child of [...doc.body.childNodes]) clean(child);
        return doc.body.innerHTML.replace(/@@ATLAS_MATH_(\d+)@@/g, (_, idx) => esc(mathSlots[Number(idx)] ?? ''));
    }

    function typesetTargets(elements) {
        if (typeof MathJax === 'undefined' || typeof MathJax.typesetPromise !== 'function') return;
        const targets = elements.filter(Boolean);
        if (!targets.length) return;
        MathJax.startup = MathJax.startup || {};
        MathJax.startup.promise = (MathJax.startup.promise || Promise.resolve())
            .then(() => {
                MathJax.typesetClear?.(targets);
                return MathJax.typesetPromise(targets);
            })
            .catch(() => {});
    }

    const button = (label, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn-modern btn-reveal';
        b.textContent = label;
        b.onclick = fn;
        return b;
    };
    const feedback = t => { $('feedback').textContent = t; };

    function persist() {
        const a = asig, s = scope, m = structuredClone(map), p = structuredClone(progress);
        saveQueue = saveQueue.catch(() => {}).then(() => Atlas.save(a, s, m, p));
        saveQueue.catch(e => feedback('No se pudo guardar: ' + e.message));
    }

    function preview(id) {
        const c = card(id);
        if (!c) return;
        const badge = c.Apartado ? `<span class="atlas-card-badge">${esc(c.Apartado)}</span>` : '';
        $('card-title').innerHTML = badge + safeCardHtml(c.Titulo || '');
        $('content').innerHTML = safeCardHtml(c.Contenido || '');
        $('triage').replaceChildren();
        for (const [v, l] of [['known', 'Conozco'], ['familiar', 'Me suena'], ['new', 'Desconozco']]) {
            const b = button(l, () => { progress.triage[id] = v; persist(); preview(id); });
            b.setAttribute('aria-pressed', String(progress.triage[id] === v));
            $('triage').append(b);
        }
        typesetTargets([$('card-title'), $('content')]);
    }

    function ensureLayouts(m) {
        if (!m) return;
        const owner = id => m.islands.find(i => i.nodes.includes(id));
        const globalBridges = m.edges
            .filter(e => AtlasEngine.bridge(m, e))
            .map(e => {
                const o = AtlasEngine.orient(e);
                const fromI = owner(o.from)?.id, toI = owner(o.to)?.id;
                return fromI && toI && fromI !== toI ? { source: fromI, target: toI, relation: 'implica' } : null;
            })
            .filter(Boolean);
        const globalPos = AtlasEngine.layout(m.islands.map(i => i.id), globalBridges, { cellWidth: 330, cellHeight: 175, maxCols: 3 });
        for (const [id, pos] of Object.entries(globalPos)) {
            if (!layout.has('global:' + id)) layout.set('global:' + id, pos);
        }
        for (const isl of m.islands) {
            const ids = new Set(isl.nodes.map(String));
            const internal = m.edges.filter(e => ids.has(String(e.source)) && ids.has(String(e.target)));
            const islPos = AtlasEngine.layout(isl.nodes, internal, { cellWidth: 265, cellHeight: 145, maxCols: 4 });
            for (const [id, pos] of Object.entries(islPos)) {
                if (!layout.has(isl.id + ':' + id)) layout.set(isl.id + ':' + id, pos);
            }
        }
    }

    function showMap(m, p) {
        map = m;
        progress = p || AtlasEngine.createProgress(m);
        island = null;
        layout.clear();
        buildLabels();
        ensureLayouts(m);
        selected = [];
        $('card-title').textContent = 'Selecciona un concepto';
        $('content').textContent = '';
        $('triage').replaceChildren();
        $('setup').hidden = true;
        $('game').hidden = false;
        render(true);
    }

    const STORAGE_AI_KEY = 'estudiador_atlas_ai_config';

    function readSavedAiConfig() {
        try {
            const raw = typeof Perfil !== 'undefined' ? Perfil.local.getItem(STORAGE_AI_KEY) : localStorage.getItem(STORAGE_AI_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (_) { return null; }
    }

    function writeSavedAiConfig(cfg) {
        try {
            const str = JSON.stringify(cfg);
            if (typeof Perfil !== 'undefined') Perfil.local.setItem(STORAGE_AI_KEY, str);
            else localStorage.setItem(STORAGE_AI_KEY, str);
        } catch (_) {}
    }

    function defaultProvider() {
        const saved = readSavedAiConfig();
        if (saved?.provider === 'groq' || saved?.provider === 'openrouter') return saved.provider;
        if (State.get('groqApiKey') || State.get('groqProxyUrl')) return 'groq';
        if (State.get('openRouterApiKey')) return 'openrouter';
        return State.get('iaProveedor') === 'openrouter' ? 'openrouter' : 'groq';
    }

    function syncQuickToRoles() {
        const exp = $('quick-explorer').value.trim();
        const ver = $('quick-verifier').value.trim() || exp;
        if (exp) for (const r of ['A', 'B', 'C', 'D', 'E']) $('model-' + r).value = exp;
        if (ver) $('model-F').value = ver;
        persistAiSetup();
    }

    function persistAiSetup() {
        const rolesObj = Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map(r => [r, $('model-' + r)?.value.trim() || '']));
        writeSavedAiConfig({
            provider: $('provider')?.value || 'groq',
            explorer: $('quick-explorer')?.value || '',
            verifier: $('quick-verifier')?.value || '',
            budget: Number($('budget')?.value) || 60,
            roles: rolesObj
        });
    }

    async function refreshProviderModels(forceNetwork = false) {
        if (!root) return;
        const provider = $('provider').value;
        const saved = readSavedAiConfig();
        let catalog = [];
        if (provider === 'groq') {
            const list = (typeof AI !== 'undefined' && Array.isArray(AI.MODELOS_GROQ)) ? AI.MODELOS_GROQ : [
                { id: 'openai/gpt-oss-120b', nombre: 'gpt-oss-120b (Complejo)' },
                { id: 'qwen/qwen3.8-27b', nombre: 'Qwen 3.8 27b (Rápido)' },
                { id: 'groq/compound', nombre: 'Groq Compound' }
            ];
            catalog = list.map(m => ({ id: 'groq:' + m.id, label: 'Groq · ' + (m.nombre || m.id) }));
        } else if (typeof AI !== 'undefined' && typeof AI.cargarModelosOpenRouter === 'function') {
            if (!State.get('openRouterApiKey')) {
                feedback('Configura tu API Key de OpenRouter en Ajustes o cambia el proveedor a Groq.');
            } else {
                const list = await AI.cargarModelosOpenRouter(forceNetwork);
                catalog = list.map(m => ({ id: m.id, label: m.nombre ? `${m.nombre} (${m.id})` : m.id }));
                if (forceNetwork) feedback(`${catalog.length} modelos gratuitos de OpenRouter disponibles.`);
            }
        }

        $('model-list').replaceChildren(...catalog.map(m => new Option(m.label, m.id)));
        const fillSelect = (sel, preferred, fallbackIdx = 0) => {
            const current = sel.value || preferred || '';
            sel.replaceChildren();
            if (!catalog.length) {
                sel.add(new Option(current || 'Introduce ID en configuración avanzada', current));
                return;
            }
            for (const m of catalog) sel.add(new Option(m.label, m.id));
            if (current && [...sel.options].some(o => o.value === current)) {
                sel.value = current;
            } else {
                sel.value = catalog[Math.min(fallbackIdx, catalog.length - 1)].id;
            }
        };
        const fastIdx = provider === 'groq' && catalog.length > 1 ? 1 : 0;
        fillSelect($('quick-explorer'), saved?.provider === provider ? saved?.explorer : '', fastIdx);
        fillSelect($('quick-verifier'), saved?.provider === provider ? saved?.verifier : '', 0);

        const anyEmptyRole = ['A', 'B', 'C', 'D', 'E', 'F'].some(r => !$('model-' + r).value.trim());
        if (anyEmptyRole || forceNetwork || saved?.provider !== provider) {
            syncQuickToRoles();
        }
    }

    function setup() {
        if (busy) return;
        network?.destroy();
        network = null;
        map = null;
        $('game').hidden = true;
        $('setup').hidden = false;
        const a = State.get('nombreAsignaturaActual');
        $('subject').textContent = a || 'Sin asignatura seleccionada';
        const library = (State.get('biblioteca') || {})[a] || [];
        $('from').max = $('to').max = library.length || 1;
        $('from').value = 1;
        $('to').value = Math.min(library.length, 18) || 1;
        const saved = readSavedAiConfig();
        $('provider').value = defaultProvider();
        if (saved?.budget) $('budget').value = saved.budget;
        if (saved?.roles) {
            for (const r of ['A', 'B', 'C', 'D', 'E', 'F']) {
                if (saved.roles[r]) $('model-' + r).value = saved.roles[r];
            }
        }
        refreshProviderModels(false).catch(() => {});
        feedback('Selecciona un intervalo de tarjetas o abre la demostración sin IA.');
    }

    function options(select, items, placeholder) {
        const old = select.value;
        select.replaceChildren(new Option(placeholder, ''));
        for (const [id, label] of items) select.add(new Option(label, id));
        if ([...select.options].some(o => o.value === old)) select.value = old;
    }

    function edgeStyle(e, bridge = false) {
        const o = AtlasEngine.orient(e);
        const color = bridge ? css('--atlas-bridge', '#d49b48') : css('--text-muted', '#888888');
        const accent = css('--accent', '#4caf50');
        return {
            id: e.id,
            from: o.from,
            to: o.to,
            label: o.label,
            arrows: {
                to: { enabled: true, scaleFactor: bridge ? 1.15 : 0.8 },
                from: { enabled: o.bidirectional, scaleFactor: bridge ? 1.15 : 0.8 }
            },
            width: bridge ? 4 : 1.8,
            dashes: e.status === 'ai-reviewed',
            color: { color, highlight: accent, hover: bridge ? color : accent },
            font: { color: css('--text-main', '#eeeeee'), size: 12, strokeWidth: 0, background: css('--bg-color', '#121212') },
            smooth: { enabled: true, type: bridge ? 'curvedCW' : 'continuous', roundness: bridge ? 0.24 : 0.1 }
        };
    }

    function node(id, label, fallbackX, fallbackY, frontier = false) {
        const scopeKey = (island?.id || 'global') + ':' + id;
        const pos = layout.get(scopeKey) || { x: fallbackX, y: fallbackY };
        const bg = css('--surface-1', '#292929');
        const bgHover = css('--surface-2', '#333333');
        const accent = css('--accent', '#4caf50');
        const border = frontier ? css('--text-muted', '#888888') : accent;
        const borderHover = frontier ? css('--text-main', '#eeeeee') : accent;
        return {
            id,
            label,
            shape: 'box',
            margin: 12,
            x: pos.x,
            y: pos.y,
            borderWidth: frontier ? 1.2 : 2,
            borderWidthSelected: 3,
            shapeProperties: { borderDashes: frontier ? [5, 4] : false },
            color: {
                background: bg,
                border,
                highlight: { background: bgHover, border: accent },
                hover: { background: bgHover, border: borderHover }
            },
            font: { color: css('--text-main', '#eeeeee'), size: 14 },
            widthConstraint: { maximum: 225 }
        };
    }

    function render(fit = false) {
        if (!map || !root || root.hidden) return;
        const global = !island;
        const known = new Set(progress.known), found = new Set(progress.found);
        let nodes, edges, items;
        $('heading').textContent = global ? 'Atlas · ' + asig : island.title;
        $('question').textContent = global ? 'Selecciona una isla para explorarla. Los puentes fluyen del concepto base al derivado.' : island.question;
        $('back').hidden = global;
        $('entry').hidden = global;
        $('island-list').replaceChildren();

        if (global) {
            nodes = map.islands.map((i, j) => node(
                i.id,
                i.title + '\n' + i.nodes.filter(n => known.has(n)).length + '/' + i.nodes.length + ' conceptos',
                (j % 3) * 330,
                Math.floor(j / 3) * 175
            ));
            const owner = id => map.islands.find(i => i.nodes.includes(id));
            edges = map.edges
                .filter(e => found.has(e.id) && AtlasEngine.bridge(map, e) && owner(e.source) && owner(e.target))
                .map(e => {
                    const styled = edgeStyle(e, true);
                    const fromId = owner(styled.from)?.id;
                    const toId = owner(styled.to)?.id;
                    return (fromId && toId) ? { ...styled, from: fromId, to: toId } : null;
                })
                .filter(Boolean);
            items = map.islands.flatMap(i => i.nodes.filter(id => known.has(id)).map(id => [id, i.title + ' · ' + text(id, false)]));
            for (const i of map.islands) $('island-list').append(button(i.title, () => openIsland(i)));
        } else {
            const front = AtlasEngine.frontier(map, progress, island, Number($('frontier').value));
            const visible = island.nodes.filter(id => known.has(id) || front.includes(id));
            nodes = visible.map((id, j) => node(id, text(id, true), (j % 3) * 265, Math.floor(j / 3) * 145, !known.has(id)));
            edges = map.edges
                .filter(e => found.has(e.id) && visible.includes(e.source) && visible.includes(e.target))
                .map(e => edgeStyle(e));
            items = visible.map(id => [id, text(id, false)]);
            $('entry').disabled = !front.length || AtlasEngine.frontier(map, progress, island, 1, false).length > 0;
            $('entry').textContent = 'Explorar concepto sin conexión';
        }

        if (!network) {
            network = new vis.Network($('canvas'), { nodes: [], edges: [] }, {
                physics: { enabled: false },
                interaction: { hover: true, multiselect: false }
            });
            network.on('click', p => {
                if (p.nodes.length !== 1) return;
                const id = String(p.nodes[0]);
                if (!island) {
                    const i = map.islands.find(x => x.id === id);
                    if (i) openIsland(i);
                    return;
                }
                preview(id);
                if (selected[selected.length - 1] !== id) selected.push(id);
                selected = selected.slice(-2);
                if (selected.length === 1) {
                    $('source').value = id;
                } else {
                    $('source').value = selected[0];
                    $('target').value = selected[1];
                }
            });
            network.on('dragEnd', p => {
                for (const id of p.nodes) layout.set((island?.id || 'global') + ':' + id, network.getPosition(id));
            });
        }

        network.setData({ nodes: new vis.DataSet(nodes), edges: new vis.DataSet(edges) });
        if (fit && nodes.length) network.fit({ animation: false });
        options($('source'), items, 'Origen (concepto base)');
        options($('target'), items, 'Destino (concepto derivado)');
        $('stats').textContent = `${known.size}/${map.cardIds.length} conceptos · ${found.size}/${map.edges.length} relaciones · ${progress.attempts} intentos`;
    }

    function openIsland(i) {
        island = i;
        selected = [];
        $('source').value = '';
        $('target').value = '';
        AtlasEngine.enter(map, progress, i);
        persist();
        render(true);
    }

    function swapEndpoints() {
        const s = $('source').value, t = $('target').value;
        $('source').value = t;
        $('target').value = s;
        if (s && t) selected = [t, s];
    }

    function tryEdge() {
        const s = $('source').value, t = $('target').value, r = $('relation').value;
        if (!s || !t || s === t || !r) return feedback('Selecciona dos conceptos distintos y una relación.');
        const targetKey = AtlasEngine.canonical(s, t, r);
        const actual = map.edges.find(e => AtlasEngine.canonical(e.source, e.target, e.relation) === targetKey);
        if (actual && (!island !== AtlasEngine.bridge(map, actual))) {
            return feedback('Esta relación pertenece a la otra escala del mapa (isla ↔ mapa global).');
        }
        const e = AtlasEngine.attempt(map, progress, s, t, r);
        persist();
        if (e) {
            feedback('Relación descubierta: ' + e.why);
            render(false);
            return;
        }
        const reversedKey = AtlasEngine.canonical(t, s, r);
        const reversedMatch = map.edges.find(edge => AtlasEngine.canonical(edge.source, edge.target, edge.relation) === reversedKey);
        if (reversedMatch) {
            return feedback('Revisa el sentido de la flecha (Origen → Destino): usa «⇄ Invertir» si la dependencia fluye al revés.');
        }
        feedback('No figura en el mapa de referencia. Podría ser válida: contrástala con los apuntes.');
    }

    function hint() {
        const known = new Set(progress.known), found = new Set(progress.found);
        const candidates = map.edges.filter(e => !found.has(e.id)
            && (island ? island.nodes.includes(e.source) && island.nodes.includes(e.target) : AtlasEngine.bridge(map, e))
            && (island ? (known.has(e.source) || known.has(e.target)) : (known.has(e.source) && known.has(e.target))));
        const focusIds = new Set([$ ('source').value, $('target').value].filter(Boolean));
        const e = candidates.find(x => focusIds.has(x.source) || focusIds.has(x.target)) || candidates[0];
        if (!e) return feedback('No hay pistas para la frontera actual. Explora otros conceptos o islas.');
        const o = AtlasEngine.orient(e);
        feedback(`Pista: «${text(o.from, false)}» → «${text(o.to, false)}». ${e.why}`);
    }

    async function loadDemo() {
        if (busy) return;
        const d = Atlas.demo();
        asig = 'Estructuras Algebraicas · demostración';
        scope = 'demo';
        cards = d.cards;
        await saveQueue;
        const old = await Atlas.load(asig, scope);
        showMap(d.map, old?.map?.signature === d.map.signature ? old.progress : null);
        persist();
        feedback('Mapa preparado a partir de tus apuntes, sin llamadas a IA.');
    }

    async function generate(resume) {
        if (busy) return;
        const subject = State.get('nombreAsignaturaActual');
        const all = (State.get('biblioteca') || {})[subject] || [];
        const lo = Number($('from').value), hi = Number($('to').value);
        if (!subject || !Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || hi < lo || hi > all.length) {
            return feedback('Intervalo de tarjetas inválido.');
        }
        const batch = all.slice(lo - 1, hi);
        const range = lo + '-' + hi;
        busy = true;
        cancel = false;
        $('generate').disabled = $('load').disabled = $('demo').disabled = true;
        $('cancel').hidden = false;
        $('cancel').disabled = false;
        try {
            await saveQueue;
            const old = await Atlas.load(subject, range);
            if (old?.map?.signature === AtlasEngine.signature(batch)) {
                asig = subject;
                scope = range;
                cards = batch;
                showMap(old.map, old.progress);
                feedback('Atlas guardado recuperado.');
                return;
            }
            if (resume) throw Error('No existe un Atlas guardado para este intervalo o los apuntes han cambiado.');
            const models = Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map(r => [r, $('model-' + r).value.trim()]));
            if (Object.values(models).some(x => !x)) {
                syncQuickToRoles();
                for (const r of ['A', 'B', 'C', 'D', 'E', 'F']) models[r] = $('model-' + r).value.trim();
            }
            if (Object.values(models).some(x => !x)) throw Error('Selecciona un modelo o introduce los IDs en configuración avanzada.');
            const groqIds = new Set((typeof AI !== 'undefined' && Array.isArray(AI.MODELOS_GROQ) ? AI.MODELOS_GROQ : []).map(m => m.id));
            const isGroqModel = id => id.startsWith('groq:') || groqIds.has(id);
            const usesGroq = Object.values(models).some(isGroqModel);
            const usesOpenRouter = Object.values(models).some(id => !isGroqModel(id));
            if (usesGroq && !State.get('groqApiKey') && !State.get('groqProxyUrl')) {
                throw Error('Faltan credenciales de Groq en Ajustes (o cambia el proveedor a OpenRouter).');
            }
            if (usesOpenRouter && !State.get('openRouterApiKey')) {
                throw Error('Faltan credenciales de OpenRouter en Ajustes (o cambia el proveedor a Groq).');
            }
            const limit = Number($('budget').value);
            if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw Error('Presupuesto válido: 1–500 llamadas.');
            persistAiSetup();
            const uniqueModels = [...new Set(Object.values(models))];
            if (!confirm(`Se analizarán ${batch.length} tarjetas (máximo ${limit} llamadas nuevas; las respuestas previas en caché se reutilizan). Modelos: ${uniqueModels.join(', ')}. ¿Continuar?`)) return;
            const cacheKey = 'atlas:cache:' + JSON.stringify([subject, range]);
            const cache = await DB.getVar(cacheKey) || {};
            const m = await AtlasAI.generate(batch, models, {
                maxCalls: limit,
                cache,
                cancelled: () => cancel,
                onProgress: ({ calls, hits, role, wait }) => {
                    if (wait) {
                        feedback(`Rol ${role} · límite temporal (${wait.status || 'red'}) en ${wait.model} · reintentando en ${Math.ceil(wait.waitMs / 1000)} s (${wait.attempt}/${wait.maxRetries})…`);
                    } else {
                        feedback(`Rol ${role} · ${calls}/${limit} llamadas nuevas · ${hits} en caché`);
                    }
                },
                saveCache: c => DB.setVar(cacheKey, c)
            });
            if (cancel) throw Error('Generación cancelada.');
            asig = subject;
            scope = range;
            cards = batch;
            showMap(m);
            persist();
            feedback('Mapa generado. Las relaciones revisadas por IA son propuestas, no demostraciones verificadas.');
        } catch (e) {
            feedback(e.message);
        } finally {
            busy = false;
            $('generate').disabled = $('load').disabled = $('demo').disabled = false;
            $('cancel').hidden = true;
            $('cancel').disabled = true;
        }
    }

    function init() {
        root = document.createElement('section');
        root.id = 'atlas-modal';
        root.hidden = true;
        root.innerHTML = `<header class="atlas-header"><strong>Atlas · Primera lectura</strong><button id="atlas-close" class="btn-modern btn-reveal">Cerrar</button></header><div id="atlas-feedback" role="status" class="atlas-feedback"></div><div id="atlas-setup" class="atlas-setup"><h2>Preparar exploración</h2><p id="atlas-subject"></p><div class="atlas-row"><label>Desde tarjeta<input type="number" id="atlas-from" min="1"></label><label>Hasta tarjeta<input type="number" id="atlas-to" min="1"></label><label>Presupuesto máx. llamadas<input type="number" id="atlas-budget" min="1" max="500" value="60"></label></div><div class="atlas-row"><label>Proveedor IA<select id="atlas-provider"><option value="groq">Groq (rápido, menor bloqueo 429)</option><option value="openrouter">OpenRouter (modelos :free / catálogo)</option></select></label><label>Modelo explorador (roles A–E)<select id="atlas-quick-explorer"></select></label><label>Modelo verificador (rol F)<select id="atlas-quick-verifier"></select></label></div><details class="atlas-advanced"><summary>Configuración avanzada por rol (A–F, opcional)</summary><p>Puedes combinar modelos de Groq (prefijo <code>groq:</code>) y OpenRouter. Si repites el mismo modelo en A, B y C, Atlas evita llamadas duplicadas.</p><div class="atlas-models">${['A', 'B', 'C', 'D', 'E', 'F'].map(r => `<label>${r} · ${{ A: 'Explorar', B: 'Explorar', C: 'Explorar', D: 'Titular', E: 'Puentes', F: 'Verificar' }[r]}<input id="atlas-model-${r}" placeholder="groq:openai/gpt-oss-120b o modelo:free" list="atlas-model-list"></label>`).join('')}</div></details><datalist id="atlas-model-list"></datalist><div class="atlas-row"><button id="atlas-models" class="btn-modern btn-reveal">Actualizar catálogo</button><button id="atlas-generate" class="btn-modern btn-next">Generar Atlas</button><button id="atlas-load" class="btn-modern btn-reveal">Recuperar Atlas</button><button id="atlas-cancel" class="btn-modern btn-reveal">Cancelar generación</button><button id="atlas-demo" class="btn-modern btn-reveal">Demo: Estructuras Algebraicas</button></div><p>La caché se guarda tras cada llamada: si un proveedor gratuito devuelve 429, Atlas reintenta automáticamente con pausa y puedes reanudar sin perder progreso.</p></div><div id="atlas-game" hidden><div class="atlas-header"><strong id="atlas-heading"></strong><span id="atlas-stats"></span><button id="atlas-back" class="btn-modern btn-reveal">Mapa global</button><button id="atlas-fit" class="btn-modern btn-reveal">Centrar</button><button id="atlas-reset" class="btn-modern btn-reveal">Reiniciar exploración</button><button id="atlas-setup-btn" class="btn-modern btn-reveal">Preparar otro mapa</button></div><div class="atlas-workspace"><div class="atlas-map"><p id="atlas-question"></p><div id="atlas-canvas"></div><div id="atlas-island-list" class="atlas-row"></div><div class="atlas-row"><span>Flecha: concepto base → concepto derivado · gruesa y curva: puente · discontinua: propuesta IA</span></div></div><aside class="atlas-panel"><h3>Reconstruir relación</h3><label>Origen (base)<select id="atlas-source"></select></label><div class="atlas-row atlas-rel-row"><label class="atlas-rel-label">Flecha (Origen → Destino)<select id="atlas-relation"></select></label><button type="button" id="atlas-swap" class="btn-modern btn-reveal" title="Invertir Origen y Destino">⇄ Invertir</button></div><label>Destino (derivado)<select id="atlas-target"></select></label><div class="atlas-row"><button id="atlas-check" class="btn-modern btn-next">Comprobar</button><button id="atlas-hint" class="btn-modern btn-reveal">Pista</button></div><label>Frontera<select id="atlas-frontier"><option>4</option><option selected>6</option><option>8</option></select></label><button id="atlas-entry" class="btn-modern btn-reveal">Explorar concepto sin conexión</button><h3 id="atlas-card-title">Selecciona un concepto</h3><div id="atlas-triage" class="atlas-row"></div><div id="atlas-content"></div></aside></div></div>`;
        document.body.append(root);
        for (const [r, label] of AtlasConfig.flowOptions) $('relation').add(new Option(label, r));
        $('close').onclick = close;
        $('cancel').hidden = true;
        $('cancel').disabled = true;
        $('demo').onclick = () => loadDemo().catch(e => feedback(e.message));
        $('generate').onclick = () => generate(false);
        $('load').onclick = () => generate(true);
        $('cancel').onclick = () => { cancel = true; $('cancel').disabled = true; feedback('Cancelando tras la llamada activa…'); };
        $('provider').onchange = () => {
            for (const r of ['A', 'B', 'C', 'D', 'E', 'F']) $('model-' + r).value = '';
            refreshProviderModels(false).catch(e => feedback(e.message));
        };
        $('quick-explorer').onchange = syncQuickToRoles;
        $('quick-verifier').onchange = syncQuickToRoles;
        for (const r of ['A', 'B', 'C', 'D', 'E', 'F']) $('model-' + r).onchange = persistAiSetup;
        $('budget').onchange = persistAiSetup;
        $('models').onclick = () => refreshProviderModels(true).catch(e => feedback(e.message));
        $('back').onclick = () => { island = null; selected = []; $('source').value = ''; $('target').value = ''; render(true); };
        $('fit').onclick = () => network?.fit({ animation: false });
        $('setup-btn').onclick = setup;
        $('reset').onclick = () => {
            if (confirm('¿Reiniciar solo el progreso de Atlas?')) {
                progress = AtlasEngine.createProgress(map);
                island = null;
                persist();
                render(true);
            }
        };
        $('source').onchange = () => preview($('source').value);
        $('target').onchange = () => preview($('target').value);
        $('swap').onclick = swapEndpoints;
        $('check').onclick = tryEdge;
        $('hint').onclick = hint;
        $('frontier').onchange = () => render(false);
        $('entry').onclick = () => {
            if (!island || AtlasEngine.frontier(map, progress, island, 1, false).length) return;
            const next = AtlasEngine.frontier(map, progress, island, Number($('frontier').value))[0];
            if (next && !progress.known.includes(next)) {
                progress.known.push(next);
                persist();
                render(false);
                preview(next);
            }
        };
        root.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') close(); });
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && root && !root.hidden) {
                e.preventDefault();
                e.stopPropagation();
                close();
            }
        });
        new MutationObserver(() => { if (!root.hidden && map) render(false); })
            .observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
        document.addEventListener('app:palette-changed', () => { if (!root.hidden && map) render(false); });
    }

    function open() {
        if (!root) init();
        if (typeof vis === 'undefined') return Toast.show('Vis.js no disponible', 'error');
        if (!root.hidden) return;
        priorContext = State.get('currentContext');
        State.set('currentContext', 'atlas');
        root.hidden = false;
        setup();
        root.tabIndex = -1;
        root.focus();
    }

    function close() {
        if (busy) { feedback('Cancela la generación antes de cerrar.'); return; }
        network?.destroy();
        network = null;
        root.hidden = true;
        State.set('currentContext', priorContext);
    }

    document.addEventListener('DOMContentLoaded', () => document.getElementById('btn-atlas')?.addEventListener('click', open));
    return { open, close, _safeCardHtml: safeCardHtml, _plainMath: plainMath };
})();
