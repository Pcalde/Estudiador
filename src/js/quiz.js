// ════════════════════════════════════════════════════════════════
// QUIZ.JS — Lógica del Modo Tipo Test con IA
// Genera preguntas tipo test usando IA, gestiona respuestas y actualiza FSRS.
// ════════════════════════════════════════════════════════════════

const Quiz = (() => {

    let _preguntas = [];
    let _idxActual = 0;
    let _respuestas = [];
    let _config = {};
    let _generacion = 0;

    function iniciar() {
        const asig = document.getElementById('ex-asig').value;
        const dificultad = document.querySelector('input[name="quiz-dificultad"]:checked')?.value || 'recluta';
        const numPreguntas = Math.min(20, Math.max(1, Number(document.getElementById('ex-num').value) || 5));
        const temperatura = document.querySelector('input[name="quiz-temperatura"]:checked')?.value || 'equilibrado';
        const filtros = EXAM.leerFiltros();
        if (filtros.hasta != null && filtros.desde != null && filtros.desde > filtros.hasta) return alert('Elige un final posterior al inicio.');
        const biblioteca = State.get('biblioteca') || {};
        if (!TestAI.conceptosDisponibles(biblioteca, asig, filtros).length) return alert('No hay contenido suficiente para generar el test con estos filtros.');
        _config = { asig, dificultad, numPreguntas, demo: false };
        _respuestas = []; _idxActual = 0;
        State.set('currentContext', 'quiz');
        Logger.info(`Tipo Test: ${asig}, ${dificultad}, ${numPreguntas} preguntas`);
        _generarPreguntasConIA(asig, numPreguntas, dificultad, temperatura, filtros);
    }

    function iniciarDemo() {
        cancelarGeneracion();
        _config = {asig:'Demostración', dificultad:'recluta', numPreguntas:3, demo:true};
        _preguntas = [
            {pregunta:'¿Cuál de estas funciones es inyectiva en los números reales?',opciones:['f(x)=x²','f(x)=2x+1','f(x)=|x|','f(x)=0'],correcta:1,explicacion:'La función afín con pendiente no nula es inyectiva.'},
            {pregunta:'¿Cuánto es 2 + 3?',opciones:['4','6','5','8'],correcta:2,explicacion:'La suma de dos y tres es cinco.'},
            {pregunta:'¿Qué propiedad cumple una aplicación biyectiva?',opciones:['Es inyectiva y sobreyectiva','Es siempre continua','Es siempre lineal','Su dominio es vacío'],correcta:0,explicacion:'Biyectiva significa simultáneamente inyectiva y sobreyectiva.'}
        ];
        _respuestas=[]; _idxActual=0;
        State.set('currentContext', 'quiz');
        State.set('quizEstado', {respuestas:[],idxActual:0});
        _mostrarPregunta(0);
    }

    function cancelarGeneracion() { _generacion++; }

    async function _generarPreguntasConIA(asig, num, dificultad, temperaturaKey, filtros = {}) {
        const generacion = ++_generacion;
        const sigueActiva = () => generacion === _generacion && State.get('currentContext') === 'quiz';
        UI_Quiz.renderCarga();

        try {
            // Generación tipo "caja negra": no se muestra el contenido al usuario
            const resultado = await TestAI.generarPreguntasParaTest(asig, num, dificultad, temperaturaKey, filtros);
            
            if (!sigueActiva()) return;
            if (resultado.preguntas.length === 0) {
                throw new Error('No se generaron preguntas válidas');
            }

            // Verificar si tenemos suficientes preguntas
            if (resultado.totalGeneradas < num) {
                // No hay suficientes preguntas válidas
                UI_Quiz.renderPreguntasInsuficientes(
                    num,
                    resultado.totalGeneradas,
                    // Callback: continuar con las disponibles
                    (numDisponibles) => {
                        _preguntas = resultado.preguntas.slice(0, numDisponibles);
                        if (typeof EXAM !== 'undefined' && EXAM.guardarExamenGenerado) {
                            _config.id = EXAM.guardarExamenGenerado({ tipo: 'quiz', temas: filtros.temas, asig, label: `Tipo Test · ${dificultad}`, dificultad, preguntas: _preguntas });
                        }
                        State.set('quizEstado', { respuestas: [], idxActual: 0 });
                        _mostrarPregunta(0);
                    },
                    // Callback: reintentar
                    () => {
                        _generarPreguntasConIA(asig, num, dificultad, temperaturaKey, filtros);
                    }
                );
            } else {
                // Hay suficientes o más de las necesarias - coger exactamente las solicitadas
                _preguntas = resultado.preguntas.slice(0, num);
                if (typeof EXAM !== 'undefined' && EXAM.guardarExamenGenerado) {
                    _config.id = EXAM.guardarExamenGenerado({ tipo: 'quiz', temas: filtros.temas, asig, label: `Tipo Test · ${dificultad}`, dificultad, preguntas: _preguntas });
                }
                State.set('quizEstado', { respuestas: [], idxActual: 0 });
                _mostrarPregunta(0);
            }

        } catch (error) {
            if (!sigueActiva()) return;
            Logger.error('Error generando preguntas:', error);
            alert('Error al generar preguntas: ' + error.message + '\n\nAsegúrate de tener configurada una API Key en Ajustes.');
            EXAM.abrir();
            EXAM.setModo('quiz');
        }
    }

    function _mostrarPregunta(idx) {
        _idxActual = idx;
        UI_Quiz.renderPregunta(_preguntas[idx], idx, _preguntas.length);
    }

    function seleccionarOpcion(idx) {
        _respuestas[_idxActual] = idx;
        State.set('quizEstado', { 
            respuestas: [..._respuestas], 
            idxActual: _idxActual 
        });
        

    }

    function irA(idx) {
        if (idx >= 0 && idx < _preguntas.length) _mostrarPregunta(idx);
    }

    function siguiente() {
        if (_idxActual < _preguntas.length - 1) {
            _mostrarPregunta(_idxActual + 1);
        } else {
            _finalizar();
        }
    }

    function anterior() {
        if (_idxActual > 0) {
            _mostrarPregunta(_idxActual - 1);
        }
    }

    function _finalizar() {
        Logger.info('Tipo Test finalizado, calculando resultados...');

        const resultados = _preguntas.map((p, i) => {
            const opcionElegidaIdx = _respuestas[i];
            const esCorrecta = opcionElegidaIdx === p.correcta;

            // Actualizar FSRS si estamos en una asignatura específica
            if (!_config.demo && !_config.externo && esCorrecta && _config.asig !== 'ALL') {
                _actualizarFSRS(p.pregunta, true);
            } else if (!_config.demo && !_config.externo && !esCorrecta && _config.asig !== 'ALL') {
                _actualizarFSRS(p.pregunta, false);
            }

            return {
                pregunta: p.pregunta,
                opcionElegida: p.opciones[opcionElegidaIdx],
                opcionCorrecta: p.opciones[p.correcta],
                correcta: esCorrecta,
                explicacion: p.explicacion
            };
        });

        if (!_config.demo && _config.id) {
            EXAM.registrarIntentoTest(_config.id, resultados.filter(r => r.correcta).length, resultados.length);
        }
        // Emitir evento para registro en app.js
        if (!_config.demo) EventBus.emit('QUIZ_COMPLETADO', {
            asignatura: _config.asig,
            dificultad: _config.dificultad,
            aciertos: resultados.filter(r => r.correcta).length,
            total: resultados.length,
            fecha: new Date().toISOString()
        });

        UI_Quiz.renderResultados(resultados);
    }

    function _actualizarFSRS(concepto, acierto) {
        const biblioteca = State.get('biblioteca') || {};
        const asig = _config.asig;
        if (!biblioteca[asig]) return;

        const norm = s => String(s || '').toLowerCase().trim();
        const needle = norm(concepto);
        const idx = biblioteca[asig].findIndex(t => {
            const tit = norm(t?.Titulo);
            return tit && (tit.includes(needle.slice(0, 30)) || needle.includes(tit.slice(0, 30)));
        });
        if (idx === -1) return;

        const tarjeta = biblioteca[asig][idx];
        const calidad = acierto ? 2 : 4;
        let actualizada;
        if (typeof Scheduler !== 'undefined' && typeof Scheduler.calcularSiguienteRepaso === 'function') {
            actualizada = Scheduler.calcularSiguienteRepaso(tarjeta, calidad).tarjeta;
        } else {
            const stab = Math.max(0.5, Number(tarjeta.fsrs_stability) || 1);
            actualizada = {
                ...tarjeta,
                fsrs_state: acierto ? 'review' : 'learning',
                fsrs_stability: acierto ? +(stab * 1.15).toFixed(2) : Math.max(0.5, +(stab * 0.7).toFixed(2)),
                fsrs_difficulty: acierto ? Math.max(1, (tarjeta.fsrs_difficulty || 5) - 0.1) : Math.min(10, (tarjeta.fsrs_difficulty || 5) + 0.25),
                fsrs_reps: (tarjeta.fsrs_reps || 0) + (acierto ? 1 : 0),
                fsrs_lapses: (tarjeta.fsrs_lapses || 0) + (acierto ? 0 : 1)
            };
        }

        State.batch(() => {
            biblioteca[asig][idx] = actualizada;
            State.set('biblioteca', biblioteca);
        });
        if (typeof EventBus !== 'undefined') EventBus.emit('DATA_REQUIRES_SAVE');
        if (typeof persistirDatosLocales === 'function') persistirDatosLocales('biblioteca', biblioteca);
        Logger.info(`FSRS actualizado tras test para "${actualizada.Titulo}": ${acierto ? 'acierto' : 'fallo'}`);
    }

    function repetir() {
        _preguntas = [];
        _respuestas = [];
        _idxActual = 0;
        EXAM.abrir();
        EXAM.setModo('quiz');
    }

    function rehacerGuardado(preguntas, cfg = {}) {
        if (!Array.isArray(preguntas) || !preguntas.length) return;
        _preguntas = JSON.parse(JSON.stringify(preguntas));
        _respuestas = [];
        _idxActual = 0;
        _config = { asig: cfg.asig || 'ALL', dificultad: cfg.dificultad || 'recluta', demo: false, externo: !!cfg.externo, id:cfg.id };
        State.set('currentContext', 'quiz');
        State.set('quizEstado', { respuestas: [], idxActual: 0 });
        _mostrarPregunta(0);
    }

    return {
        iniciar,
        cancelarGeneracion,
        iniciarDemo,
        rehacerGuardado,
        seleccionarOpcion,
        siguiente,
        anterior,
        irA,
        finalizar: _finalizar,
        repetir
    };
})();
