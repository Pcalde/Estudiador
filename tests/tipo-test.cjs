const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../src/js/parser.js'), 'utf8');
const parser = vm.runInNewContext(source + '\nParser');
const raw = String.raw`\tipotest[¿Es creciente en $[0,1]$?]{
  \begin{enumerate}[label=\alph*)]
    \item No %% No hay un tramo decreciente. %%
    \item* Sí %% La derivada es positiva. %%
    \item Depende
  \end{enumerate}
}`;
const cards = parser.parseLatexToCards(raw + raw, 4);
assert.equal(cards.length, 2);
assert.equal(cards[0].Titulo, '¿Es creciente en $[0,1]$?');
assert.equal(cards[0].Apartado, 'Tipo Test');
assert.equal(cards[0].Tema, 4);
assert.equal(cards[0].ProximoRepaso, null);
const options = parser.opcionesTest(JSON.parse(JSON.stringify(cards[0])).Contenido);
assert.equal(options.length, 3);
assert.equal(options.findIndex(o => o.correcta), 1);
assert.equal(options[1].explicacion, 'La derivada es positiva.');
assert.equal(options[2].explicacion, '');
assert.throws(() => parser.parseLatexToCards(raw.replace('item*', 'item')), /exactamente una/);
assert.throws(() => parser.parseLatexToCards(raw.replace('item No', 'item* No')), /exactamente una/);
assert.throws(() => parser.parseLatexToCards(raw.replace('positiva. %%', 'positiva.')), /opción 2/);
assert.throws(() => parser.parseLatexToCards(raw.slice(0,-1)), /delimitadores/);
console.log('OK Tipo Test, opciones, exportación y validación');
