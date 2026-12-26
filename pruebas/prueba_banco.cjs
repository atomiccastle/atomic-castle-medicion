// La etiqueta «Pegó en español» del Banco y su orden (prueba_banco.js y plantilla.html). Todos los datos son inventados.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { videosQuePegaron, hablaDe, pruebaDe } = require('../prueba_banco.js');
const ID = n => 'UC' + String(n).padStart(22, '0');
const canales = [{ id: ID(1), nombre: 'Taller Inventado' }, { id: ID(2), nombre: 'Cuerpo Inventado' }, { id: ID(3), nombre: 'Made Up' }, { id: ID(4), nombre: 'Sin Revisar' }];
const listas = { mano: [ID(1), ID(2), ID(3)], descubiertos: [ID(4)], revision: { [ID(2)]: 'comparar' } };
const v = (canal, t, vistas, o, idioma = 'es') => ({ t, p: '2026-12-01', v: vistas, o, canal, idioma });
const pegaron = archivo => videosQuePegaron({ archivo, canales, listas });

test('solo cuentan los que pegaron, en español y en un canal del nicho', () => {
  const ids = pegaron({ si: v('Taller Inventado', 'Un molino', 80000, 20), pocas: v('Taller Inventado', 'Un molino', 49999, 90), normal: v('Taller Inventado', 'Un molino', 900000, 4.9),
    ingles: v('Made Up', 'A mill', 900000, 50, 'en'), comparar: v('Cuerpo Inventado', 'Un molino', 900000, 50), nuevo: v('Sin Revisar', 'Un molino', 900000, 50), borrado: v('Ya No Está', 'Un molino', 900000, 50) });
  assert.deepEqual(ids.map(x => [x.id, x.veces]), [['si', 8]]);
  assert.deepEqual(videosQuePegaron({}), []);
});
test('el radar de todo YouTube también cuenta, sin repetir el video ni meter los canales apartados', () => {
  const g = (id, canal_id, idioma = 'es') => ({ id, canal_id, canal: 'Uno de Fuera', titulo: 'Un molino', vistas: 70000, veces: 7, idioma });
  const r = videosQuePegaron({ archivo: { a: v('Taller Inventado', 'Un molino', 80000, 20) }, canales, listas, global: { videos: [g('a', ID(1)), g('b', ID(9)), g('c', ID(4)), g('d', ID(9), 'en')] } });
  assert.deepEqual(r.map(x => [x.id, x.vistas]), [['a', 80000], ['b', 70000]]);
});
test('un video es prueba del tema por sus palabras, o por su canal y dos palabras fuertes', () => {
  const tema = { tema: 'El molino de café', palabras: ['molino de cafe'], numero: '' };
  assert.equal(hablaDe(tema, { canal: 'X', titulo: 'Tu MOLINO de café, por dentro' }), true);
  assert.equal(hablaDe(tema, { canal: 'X', titulo: 'Un molino de cafetería' }), false, 'palabras completas');
  const largo = { tema: 'La tina: cómo sabe la válvula cuándo cerrar', palabras: ['tina de mi casa'], numero: 'Taller Inventado, 80 mil vistas' };
  assert.equal(hablaDe(largo, { canal: 'Taller Inventado', titulo: 'La válvula de tu tina' }), true);
  assert.equal(hablaDe(largo, { canal: 'Taller Inventado', titulo: 'La tapa de tu tina' }), false, 'comparte una sola palabra');
  assert.equal(hablaDe(largo, { canal: 'Otro', titulo: 'La válvula de tu tina' }), false, 'la nota no nombra a ese canal');
  assert.equal(hablaDe({ tema: 'Algo', palabras: [''] }, { canal: '', titulo: 'Lo que sea' }), false);
});
test('pruebaDe da el más visto, y null si no hay: la nota sola no es prueba', () => {
  const videos = pegaron({ a: v('Taller Inventado', 'Un molino', 80000, 20), b: v('Taller Inventado', 'El molino', 300000, 6) });
  assert.deepEqual(pruebaDe({ tema: 'El molino', palabras: ['molino'] }, videos), { canal: 'Taller Inventado', titulo: 'El molino', vistas: 300000, veces: 6 });
  assert.equal(pruebaDe({ tema: 'La polea', palabras: ['polea'], numero: 'Taller Inventado: 2 millones de vistas, 90×' }, videos), null);
});

// La página
const html = fs.readFileSync(path.join(__dirname, '..', 'plantilla.html'), 'utf8');
const saca = n => { const i = html.indexOf('\nconst ' + n + ' = '); assert.ok(i > 0, 'falta ' + n); return html.slice(i + 1, html.indexOf('\n', i + 1)); };
const pagina = new Function('compacto', saca('textoPrueba') + '\n' + saca('ordenBanco') + '\n' + saca('pasaFiltro') + '\nreturn { textoPrueba, ordenBanco, pasaFiltro };')(n => n / 1000 + 'K');
test('la etiqueta dice cuánto pegó, o que no hay prueba; un tema recién agregado todavía no la trae', () => {
  assert.equal(pagina.textoPrueba({ prueba: { vistas: 300000 } }), 'Pegó en español: 300K');
  assert.equal(pagina.textoPrueba({ prueba: null }), 'Sin prueba en español');
  assert.equal(pagina.textoPrueba({}), '');
  assert.ok(!html.includes('"Nadie lo ha sacado"'));
});
test('primero el escogido, luego los que tienen prueba, y en cada grupo los más nuevos', () => {
  const p = { vistas: 1 }, temas = [{ n: 1, prueba: p }, { n: 2, prueba: null }, { n: 3, prueba: null, estado: 'escogido' }, { n: 4, prueba: p }, { n: 5, prueba: null }, { n: 6 }];
  assert.deepEqual([...temas].sort(pagina.ordenBanco).map(t => t.n), [3, 4, 1, 6, 5, 2]);
});
test('«Con prueba» y «Sin prueba» parten el banco igual que la etiqueta', () => {
  const temas = [{ n: 1, prueba: { vistas: 1 } }, { n: 2, prueba: null }, { n: 3 }], ve = f => temas.filter(t => pagina.pasaFiltro(t, f)).map(t => t.n);
  assert.deepEqual([ve('todos'), ve('con'), ve('sin')], [[1, 2, 3], [1], [2, 3]]);
  assert.ok(!/"(Sin sacar|Ya sacados)"/.test(html));
});
test('tablero.js le pone la prueba a cada tema', () => {
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'tablero.js'), 'utf8'), /prueba: pruebaDe\(/);
});
