// ════════════════════════════════════════════════════════════════
// IA-SERVICE.JS — Fragmentación y llamadas a la API de IA
// Cargado después de: editor.js
// Dependencias globales: State, UI, Logger, EventBus, Parser
// ════════════════════════════════════════════════════════════════

/**
 * Orquestador de fragmentación: delega carga visual a UI, petición a
 * _ejecutarPromptFragmentacion y escritura al estado vía State.batch.
 */
async function fragmentarTarjetaActualIA() {
    const tarjeta  = State.get('conceptoActual');
    if (!tarjeta) return;

    const proveedor = State.get('iaProveedor') || 'groq';
    const apiKey    = proveedor === 'openrouter' ? State.get('openRouterApiKey') : State.get('groqApiKey');
    const proxyUrl  = proveedor === 'openrouter' ? null : State.get('groqProxyUrl');

    if (!apiKey && !proxyUrl) {
        if (typeof Toast !== 'undefined') Toast.show(`Configura tu API Key (${proveedor === 'openrouter' ? 'OpenRouter' : 'Groq'}) o Proxy en Ajustes primero.`, 'warning');
        return;
    }

    if (typeof UI !== 'undefined' && UI.setEstadoCargaFragmentacionIA) {
        UI.setEstadoCargaFragmentacionIA(true);
    }

    try {
        const fragmentos  = await _ejecutarPromptFragmentacion(tarjeta, apiKey, proxyUrl, proveedor);
        const asigActual  = State.get('nombreAsignaturaActual');

        State.batch(() => {
            const biblio    = State.get('biblioteca');
            const targetIdx = biblio[asigActual].findIndex(
                c => c.Titulo === tarjeta.Titulo && c.Contenido === tarjeta.Contenido
            );
            if (targetIdx !== -1) biblio[asigActual].splice(targetIdx, 1);

            fragmentos.forEach(frag => {
                biblio[asigActual].push({
                    "Titulo":       frag.Titulo,
                    "Contenido":    typeof Parser !== 'undefined' ? Parser.sanearLatex(frag.Contenido) : frag.Contenido,
                    "Tema":         tarjeta.Tema,
                    "Apartado":     tarjeta.Apartado,
                    "EtapaRepaso":  0,
                    "Dificultad":   2,
                    "UltimoRepaso": null,
                    "ProximoRepaso": typeof window.getFechaHoy === 'function'
                        ? window.getFechaHoy()
                        : new Date().toISOString().split('T')[0],
                    "fsrs_state": "new",
                    "id": typeof crypto !== 'undefined' && crypto.randomUUID
                        ? crypto.randomUUID()
                        : 'c_' + Date.now() + Math.random()
                });
            });
            State.set('biblioteca', biblio);
        });

        EventBus.emit('DATA_REQUIRES_SAVE');
        if (typeof Toast !== 'undefined') Toast.show(`Tarjeta fragmentada en ${fragmentos.length} partes.`, 'success');

        if (typeof UI !== 'undefined' && UI.cancelarEdicion) UI.cancelarEdicion(true);
        if (typeof window.aplicarFiltros === 'function') window.aplicarFiltros();
        if (typeof window.updateDashboard === 'function') window.updateDashboard();

    } catch (error) {
        Logger.error("Fallo en fragmentarTarjetaActualIA:", error);
        if (typeof Toast !== 'undefined') Toast.show('Error de procesamiento IA: ' + (error.message || 'revisa Ajustes'), 'error');
    } finally {
        if (typeof UI !== 'undefined' && UI.setEstadoCargaFragmentacionIA) {
            UI.setEstadoCargaFragmentacionIA(false);
        }
    }
}

/**
 * Microservicio interno: construye el prompt, llama al endpoint y parsea la respuesta.
 * @returns {Promise<Array>} Array de objetos {Titulo, Contenido}.
 */
async function _ejecutarPromptFragmentacion(tarjeta, apiKey, proxyUrl, proveedor = 'groq') {
    const prompt = `Eres un experto en matemáticas. Aplica el Principio de Información Mínima.
La siguiente tarjeta de estudio (con LaTeX) es demasiado larga. Divídela en partes lógicas y atómicas.

REGLAS ESTRICTAS DE FORMATO (CRÍTICO):
1. Preserva todo el código LaTeX original intacto. No omitas ni reescribas ninguna fórmula.
2. DOBLE-ESCAPA las barras invertidas (\\\\frac en lugar de \\frac).
3. PROHIBIDO usar etiquetas HTML.
4. El Titulo de cada fragmento debe seguir EXACTAMENTE este formato:
"${tarjeta.Titulo}: [subtítulo descriptivo] (N)"

Devuelve ÚNICAMENTE un JSON válido con esta estructura exacta:
{"fragmentos": [{"Titulo": "...", "Contenido": "..."}]}

Título original: ${tarjeta.Titulo}
Contenido:
${tarjeta.Contenido}`;

    const model    = State.get('iaModel') || (proveedor === 'openrouter' ? '' : 'openai/gpt-oss-120b');
    const endpoint = proveedor === 'openrouter'
        ? 'https://openrouter.ai/api/v1/chat/completions'
        : (proxyUrl || "https://api.groq.com/openai/v1/chat/completions");
    const headers  = { "Content-Type": "application/json" };
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
    if (proveedor === 'openrouter') {
        headers["HTTP-Referer"] = typeof window !== 'undefined' ? window.location.origin : '';
        headers["X-Title"] = "Estudiador";
        if (!model) throw new Error('Selecciona un modelo de OpenRouter en Ajustes.');
    }

    const body = {
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1
    };
    if (proveedor !== 'openrouter') body.response_format = { type: "json_object" };

    const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body)
    });

    if (!response.ok) throw new Error(`Fallo en la API de IA: ${response.status}`);
    const data = await response.json();

    let rawStr = data.choices[0].message.content
        .replace(/```json/g, '').replace(/```/g, '').trim();
    let jsonParseado;

    try {
        jsonParseado = JSON.parse(rawStr);
    } catch (_) {
        Logger.warn("El LLM falló el doble escapado. Ejecutando saneador regex...");
        const repairedStr = rawStr.replace(/(?<!\\)\\(?!["\\/bfnrt])/g, '\\\\');
        jsonParseado = JSON.parse(repairedStr);
    }

    const fragmentos = jsonParseado.fragmentos;
    if (!Array.isArray(fragmentos) || fragmentos.length === 0) {
        throw new Error("La IA no devolvió un array válido.");
    }
    return fragmentos;
}

CommandRegistry.register('fragmentarTarjetaActualIA', () => fragmentarTarjetaActualIA());
