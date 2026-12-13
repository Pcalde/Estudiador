// Motor puro: el grafo de referencia nunca se modifica al jugar.
const AtlasEngine = (() => {
    const REVERSE_STORED = new Set(AtlasConfig.reverseStored);
    const key = (s, t, r) => JSON.stringify([String(s), String(t), r]);

    function canonicalTuple(s, t, r) {
        let src = String(s), tgt = String(t), rel = String(r || '');
        if (Object.hasOwn(AtlasConfig.inverseToCanonical, rel)) {
            [src, tgt] = [tgt, src];
            rel = AtlasConfig.inverseToCanonical[rel];
        }
        if (rel === 'equivale' && src > tgt) [src, tgt] = [tgt, src];
        return [src, tgt, rel];
    }

    const canonical = (s, t, r) => key(...canonicalTuple(s, t, r));
    const signature = cards => JSON.stringify(cards.map(c => [String(c.id), c.Titulo, c.Apartado, c.Tema, c.Contenido]));

    // Orientación constructiva/pedagógica: de concepto base (from) a concepto derivado (to).
    function orient(e) {
        const rev = REVERSE_STORED.has(e.relation);
        const from = String(rev ? e.target : e.source);
        const to = String(rev ? e.source : e.target);
        const bidirectional = e.relation === 'equivale';
        const label = AtlasConfig.flowLabels[e.relation] || AtlasConfig.relations[e.relation] || e.relation;
        return { from, to, label, bidirectional };
    }

    function normalize(rows, ids) {
        const map = new Map();
        for (const e of Array.isArray(rows) ? rows : []) {
            if (!e) continue;
            const [src, tgt, rel] = canonicalTuple(e.source, e.target, e.relation);
            if (!ids.has(src) || !ids.has(tgt) || src === tgt || !Object.hasOwn(AtlasConfig.relations, rel)) continue;
            const k = key(src, tgt, rel);
            if (!map.has(k)) {
                map.set(k, {
                    id: k,
                    source: src,
                    target: tgt,
                    relation: rel,
                    why: String(e.why || '').slice(0, 1500),
                    status: e.status || 'candidate',
                    models: [...(e.models || [])]
                });
            } else {
                const a = map.get(k);
                a.models = [...new Set([...a.models, ...(e.models || [])])];
                if (!a.why && e.why) a.why = String(e.why).slice(0, 1500);
            }
        }
        return [...map.values()];
    }

    function batches(cards, size = 6, stride = 3) {
        const out = [];
        for (let i = 0; i < cards.length; i += stride) {
            out.push(cards.slice(i, i + size));
            if (i + size >= cards.length) break;
        }
        return out;
    }

    // Agrupación voraz por enlaces aceptados, con límite de tamaño; no une por puentes.
    function islands(cards, edges) {
        const groups = cards.map(c => [String(c.id)]), owner = new Map(groups.map(g => [g[0], g]));
        for (const e of [...edges].sort((a, b) => b.models.length - a.models.length)) {
            const a = owner.get(String(e.source)), b = owner.get(String(e.target));
            if (a === b || !a || !b || a.length + b.length > AtlasConfig.maxIslandSize) continue;
            a.push(...b);
            b.forEach(id => owner.set(id, a));
            b.length = 0;
        }
        return groups.filter(g => g.length).map((nodes, i) => ({ id: 'I' + (i + 1), nodes, title: 'Isla ' + (i + 1), question: '' }));
    }

    function roots(island, edges) {
        const ids = new Set(island.nodes.map(String)), incoming = new Set();
        for (const e of edges) {
            if (!ids.has(String(e.source)) || !ids.has(String(e.target)) || e.relation === 'equivale') continue;
            incoming.add(orient(e).to);
        }
        const candidates = island.nodes.filter(id => !incoming.has(String(id)));
        return candidates.length ? candidates.slice(0, 1) : island.nodes.slice(0, 1);
    }

    // Disposición jerárquica determinista (condensación SCC + niveles + orden baricéntrico).
    function layout(nodeIds, edges, { cellWidth = 260, cellHeight = 140, maxCols = 4 } = {}) {
        const ordered = nodeIds.map(String);
        if (!ordered.length) return {};
        const ids = new Set(ordered), orderIdx = new Map(ordered.map((id, i) => [id, i]));
        const adj = new Map(ordered.map(id => [id, []]));
        for (const e of edges) {
            if (!e || e.relation === 'equivale') continue;
            const { from, to } = orient(e);
            if (ids.has(from) && ids.has(to) && from !== to && !adj.get(from).includes(to)) adj.get(from).push(to);
        }
        let clock = 0;
        const stack = [], ix = new Map(), low = new Map(), onStack = new Set(), sccs = [];
        function visit(v) {
            ix.set(v, clock); low.set(v, clock++); stack.push(v); onStack.add(v);
            for (const w of adj.get(v)) {
                if (!ix.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
                else if (onStack.has(w)) low.set(v, Math.min(low.get(v), ix.get(w)));
            }
            if (low.get(v) === ix.get(v)) {
                const g = []; let w;
                do { w = stack.pop(); onStack.delete(w); g.push(w); } while (w !== v);
                g.sort((a, b) => orderIdx.get(a) - orderIdx.get(b));
                sccs.push(g);
            }
        }
        for (const v of ordered) if (!ix.has(v)) visit(v);

        const member = new Map();
        sccs.forEach((g, i) => g.forEach(id => member.set(id, i)));
        const dag = sccs.map(() => new Set()), indeg = sccs.map(() => 0), level = sccs.map(() => 0);
        for (const [from, targets] of adj) {
            for (const to of targets) {
                const a = member.get(from), b = member.get(to);
                if (a !== b && !dag[a].has(b)) { dag[a].add(b); indeg[b]++; }
            }
        }
        const queue = indeg.map((d, i) => d === 0 ? i : -1).filter(i => i >= 0);
        for (let i = 0; i < queue.length; i++) {
            const u = queue[i];
            for (const v of dag[u]) {
                level[v] = Math.max(level[v], level[u] + 1);
                if (--indeg[v] === 0) queue.push(v);
            }
        }
        const preds = sccs.map(() => []);
        dag.forEach((targets, u) => targets.forEach(v => preds[v].push(u)));
        const byLevel = new Map();
        sccs.forEach((_, i) => {
            if (!byLevel.has(level[i])) byLevel.set(level[i], []);
            byLevel.get(level[i]).push(i);
        });
        const sortedLevels = [...byLevel.keys()].sort((a, b) => a - b), sccRank = new Map();
        for (const lv of sortedLevels) {
            const group = byLevel.get(lv);
            group.sort((a, b) => {
                const score = i => preds[i].length
                    ? preds[i].reduce((s, p) => s + (sccRank.get(p) ?? 0), 0) / preds[i].length
                    : sccs[i].reduce((s, id) => s + orderIdx.get(id), 0) / sccs[i].length;
                return score(a) - score(b) || orderIdx.get(sccs[a][0]) - orderIdx.get(sccs[b][0]);
            });
            group.forEach((sccIdx, pos) => sccRank.set(sccIdx, pos));
        }

        const positions = {};
        let rowCursor = 0;
        for (const lv of sortedLevels) {
            const expanded = byLevel.get(lv).flatMap(i => sccs[i]);
            const cols = Math.min(maxCols, expanded.length);
            const subRows = Math.ceil(expanded.length / cols);
            expanded.forEach((id, idx) => {
                const r = Math.floor(idx / cols);
                const rowLen = r === subRows - 1 ? expanded.length - r * cols : cols;
                const c = idx % cols;
                positions[id] = {
                    x: Math.round((c - (rowLen - 1) / 2) * cellWidth),
                    y: Math.round((rowCursor + r) * cellHeight)
                };
            });
            rowCursor += subRows;
        }
        return positions;
    }

    function createProgress(map) { return { known: [], found: [], triage: {}, attempts: 0 }; }
    function enter(map, p, island) { if (!island.nodes.some(id => p.known.includes(id))) p.known.push(...roots(island, map.edges)); }
    function frontier(map, p, island, limit = 6, allowNewRoot = true) {
        const known = new Set(p.known), ids = new Set(island.nodes), pending = new Set();
        for (const e of map.edges) {
            if (!ids.has(e.source) || !ids.has(e.target)) continue;
            if (known.has(e.source) && !known.has(e.target)) pending.add(e.target);
            if (known.has(e.target) && !known.has(e.source)) pending.add(e.source);
        }
        if (!pending.size && allowNewRoot) {
            const next = island.nodes.find(id => !known.has(id));
            if (next) pending.add(next);
        }
        return [...pending].slice(0, limit);
    }
    function attempt(map, p, s, t, r) {
        p.attempts++;
        const k = canonical(s, t, r);
        const e = map.edges.find(e => canonical(e.source, e.target, e.relation) === k);
        if (!e) return null;
        if (!p.found.includes(e.id)) p.found.push(e.id);
        for (const id of [e.source, e.target]) if (!p.known.includes(id)) p.known.push(id);
        return e;
    }
    const bridge = (map, e) => map.islands.find(i => i.nodes.includes(e.source))?.id !== map.islands.find(i => i.nodes.includes(e.target))?.id;

    return { canonicalTuple, canonical, orient, signature, normalize, batches, islands, roots, layout, createProgress, enter, frontier, attempt, bridge };
})();
