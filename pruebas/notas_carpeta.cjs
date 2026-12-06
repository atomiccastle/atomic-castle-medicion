// Video Hub (parte 3): pasar notas entre el hub y la carpeta del video. Ejecutar con node --test pruebas/*.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { aNotaDeCarpeta, juntaNotas, hechasDeCarpeta, necesitaBajar, estimaMinutos } = require('../hub/notas_carpeta.js');

const words = [[0, 0.4, 'Avientas'], [0.4, 0.6, 'tu'], [0.6, 1.0, 'bolsa'], [1.0, 1.2, 'al'], [1.2, 1.8, 'camión'], [12.0, 12.4, 'La'], [12.4, 13.0, 'tolva'], [13.0, 13.5, 'aplasta']];
const escenas = [{ name: 'Gancho', t0: 0, t1: 4.9 }, { name: 'Bolsas', t0: 4.9, t1: 12 }, { name: 'La tolva', t0: 12, t1: 27 }];
const notaHub = { id: 'habc123defg', n: 7, version: 2, t: 12.5, frame: 375, para: 'Animación', texto: 'que gire más lento', zona: { x: 0.25, y: 0.5, w: 0.5, h: 0.25 }, foto: '7/foto/1-0a1b2c3d.jpg', estado: 'pendiente', creado: 1000, actualizado: 2000 };

test('aNotaDeCarpeta llena escena, frase, cuadro y zona', () => {
  const n = aNotaDeCarpeta(notaHub, { fps: 30, escenas, words, size: { w: 720, h: 1280 } });
  assert.equal(n.id, 'habc123defg');
  assert.equal(n.status, 'pendiente');
  assert.equal(n.frame, 375);
  assert.equal(n.time, '00:12:15');
  assert.equal(n.scene, 'La tolva');
  assert.match(n.voice, /tolva/);
  assert.equal(n.para, 'Animación');
  assert.equal(n.text, 'que gire más lento');
  assert.deepEqual(n.mark, { x: 0.25, y: 0.5, w: 0.5, h: 0.25 });
  assert.deepEqual(n.size, { w: 720, h: 1280 });
  assert.equal(n.image, 'notas/habc123defg.jpg');
  assert.ok(n.anchor && Array.isArray(n.anchor.ctx), 'lleva su ancla a la voz');
  assert.equal(aNotaDeCarpeta({ ...notaHub, foto: null, zona: null, estado: 'hecha' }, { fps: 30, escenas, words }).image, null);
});

test('juntaNotas no pierde las notas de la vista previa', () => {
  const deLaVista = { id: 'nvista00001', status: 'pendiente', t: 2, text: 'de la compu' };
  const viejaDelHub = { id: 'habc123defg', status: 'pendiente', t: 12.5, text: 'texto viejo' };
  const r = juntaNotas([deLaVista, viejaDelHub], [{ id: 'habc123defg', status: 'pendiente', t: 12.5, text: 'texto nuevo' }]);
  assert.equal(r.length, 2);
  assert.equal(r.find(x => x.id === 'nvista00001').text, 'de la compu');
  assert.equal(r.find(x => x.id === 'habc123defg').text, 'texto nuevo');
});

test('aNotaDeCarpeta trae la respuesta y el estado del hub', () => {
  const n = aNotaDeCarpeta({ ...notaHub, estado: 'hecha', respuesta: 'subí la luz' }, { fps: 30, escenas, words });
  assert.equal(n.respuesta, 'subí la luz');
  assert.equal(n.estadoHub, 'hecha');
});
test('juntaNotas respeta el tiempo y el ancla de la carpeta (la vista previa pudo moverla tras una voz nueva)', () => {
  const movida = { id: 'nhabc123def', status: 'pendiente', t: 3.5, frame: 105, time: '00:03:15', anchor: { index: 9, ctx: ['tolva'] }, moved: true, voice: 'la tolva', scene: 'Bolsas', text: 'texto viejo' };
  const delHub = aNotaDeCarpeta({ ...notaHub, id: 'nhabc123def', t: 1.5, frame: 45, texto: 'texto nuevo' }, { fps: 30, escenas, words });
  const r = juntaNotas([movida], [delHub]).find(x => x.id === 'nhabc123def');
  assert.equal(r.t, 3.5);
  assert.equal(r.frame, 105);
  assert.deepEqual(r.anchor, { index: 9, ctx: ['tolva'] });
  assert.equal(r.moved, true);
  assert.equal(r.scene, 'Bolsas');
  assert.equal(r.text, 'texto nuevo');
});
test('juntaNotas: reabierta en el hub vuelve a pendiente; hecha en la carpeta se queda hecha', () => {
  const enCarpeta = [{ id: 'nh1', status: 'hecha', t: 1, respuesta: 'listo' }, { id: 'nh2', status: 'hecha', t: 2, respuesta: 'subí la luz' }];
  const delHub = [aNotaDeCarpeta({ ...notaHub, id: 'nh1', t: 1, estado: 'reabierta' }, { fps: 30, escenas, words }), aNotaDeCarpeta({ ...notaHub, id: 'nh2', t: 2, estado: 'pendiente' }, { fps: 30, escenas, words })];
  const r = juntaNotas(enCarpeta, delHub);
  assert.equal(r.find(x => x.id === 'nh1').status, 'pendiente');
  assert.equal(r.find(x => x.id === 'nh2').status, 'hecha');
  assert.equal(r.find(x => x.id === 'nh2').respuesta, 'subí la luz');
});
test('hechasDeCarpeta regresa solo las del hub ya hechas', () => {
  const carpeta = [{ id: 'habc123defg', status: 'hecha', respuesta: 'bajé la velocidad del rodillo' }, { id: 'hzzz999zzzz', status: 'pendiente' }, { id: 'nvista00001', status: 'hecha' }, { id: 'hsin0respue', status: 'hecha' }];
  assert.deepEqual(hechasDeCarpeta(carpeta, new Set(['habc123defg', 'hzzz999zzzz', 'hsin0respue'])),
    [{ id: 'habc123defg', respuesta: 'bajé la velocidad del rodillo' }, { id: 'hsin0respue', respuesta: 'Hecha por Claude' }]);
});

test('necesitaBajar a partir de 95 MB', () => {
  assert.equal(necesitaBajar(95 * 1024 * 1024), false);
  assert.equal(necesitaBajar(95 * 1024 * 1024 + 1), true);
});

test('estimaMinutos: escena de 15 s ≈ 13 min; Audio ≈ 2 min; Guion o «todo el video» = completo', () => {
  assert.deepEqual(estimaMinutos([{ t: 13, para: 'Animación', texto: 'x' }, { t: 20, para: 'Imagen', texto: 'y' }], escenas, 30, 158), { minutos: 13, completo: false });
  assert.deepEqual(estimaMinutos([{ t: 3, para: 'Audio', texto: 'baja la música' }], escenas, 30, 158), { minutos: 2, completo: false });
  assert.equal(estimaMinutos([{ t: 3, para: 'Guion', texto: 'cambia la frase' }], escenas, 30, 158).completo, true);
  const todo = estimaMinutos([{ t: 3, para: 'Animación', texto: 'que en todo el video la luz sea más suave' }], escenas, 30, 158);
  assert.deepEqual(todo, { minutos: 126, completo: true });
});
