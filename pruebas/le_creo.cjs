// «¿Le creo a cómo va?»: la cuenta detrás de la pestaña «¿Acierta?». Videos y números inventados.
const test = require('node:test'), assert = require('node:assert/strict');
const { leCreo, dice, zonaDe } = require('../le_creo.js');
const REDES = ['facebook', 'youtube'];
// Un video con sus vistas a cada edad en cada red
const v = (nombre, edad_h, redes, publicado = '2026-01-01T00:00:00Z') => ({ nombre, edad_h, publicado,
  redes: Object.fromEntries(Object.entries(redes).map(([r, edades]) => [r, { edad_h, edades }])) });
const par = (r, de) => r.pares.find(p => p.de === de);

test('la zona se decide con el número sin redondear', () => {
  assert.equal(zonaDe(2), 'doble'); assert.equal(zonaDe(1.99), 'poco'); assert.equal(zonaDe(1), 'poco'); assert.equal(zonaDe(0.96), 'abajo');
});
test('qué dice: créele con 80 % o más y 5 casos o más; si no, no se sabe o no lo des por perdido', () => {
  assert.equal(dice('doble', 8, 10), 'va-bien'); assert.equal(dice('poco', 7, 10), 'no-se-sabe');
  assert.equal(dice('abajo', 2, 10), 'va-flojo'); assert.equal(dice('abajo', 3, 10), 'puede-subir');
  assert.equal(dice('doble', 4, 4), 'no-se-sabe'); assert.equal(dice('abajo', 0, 4), 'no-se-sabe'); assert.equal(dice('doble', 0, 0), 'no-se-sabe');
});
test('cada caso va contra los otros videos a la misma edad, y no cuenta sin 3 con qué comparar', () => {
  const cuatro = [100, 200, 300, 900].map((x, i) => v('Aparato ' + i, 200, { facebook: { 3: x, 72: x * 10 } }));
  const p = par(leCreo(cuatro, REDES), 3);
  assert.deepEqual([p.a, p.zonas.doble.n, p.zonas.poco.n, p.zonas.abajo.n], [72, 1, 1, 2]);
  const c = p.zonas.doble.casos[0];
  assert.deepEqual([c.video, c.red, c.antes, c.despues, c.arriba], ['Aparato 3', 'facebook', 4.5, 4.5, true]);
  assert.equal(par(leCreo(cuatro.slice(0, 3), REDES), 3).zonas.abajo.n, 0);
});
test('la zona cuenta solo sus últimas 60 veces, y las bolitas son las mismas que la frase', () => {
  const muchos = Array.from({ length: 200 }, (_, i) => v('Aparato ' + i, 400 + i, { facebook: { 6: i % 2 ? 10 : 1000, 72: i % 2 ? 10 : 1000 } }, new Date(Date.UTC(2026, 0, 1) - i * 864e5).toISOString()));
  for (const z of Object.values(par(leCreo(muchos, REDES), 6).zonas)) {
    assert.ok(z.n <= 60); assert.equal(z.casos.length, z.n); assert.equal(z.casos.filter(c => c.arriba).length, z.arriba);
    if (z.n) assert.ok(z.casos.some(c => c.video === 'Aparato 0' || c.video === 'Aparato 1'), 'quedan los más nuevos');
  }
});
test('dice de cuántos videos distintos salen los casos', () => {
  const dos = [1, 2, 3, 9].map(x => v('Aparato ' + x, 200, { facebook: { 24: x, 168: x }, youtube: { 24: x, 168: x } }));
  const z = par(leCreo(dos, REDES), 24).zonas.doble; assert.deepEqual([z.n, z.videos], [2, 1]);
});
test('cómo va un video: la edad más grande que ya cumplió y tiene dato', () => {
  const viejos = [100, 200, 300].map((x, i) => v('Viejo ' + i, 500, { facebook: { 3: x, 6: x, 24: x, 72: x, 168: x } }));
  const ahora = (edad_h, edades) => leCreo([...viejos, v('Nuevo', edad_h, { facebook: edades })], REDES).videos.find(x => x.nombre === 'Nuevo').redes.facebook;
  assert.deepEqual(ahora(2, { 1: 50 }), { estado: 'pronto' });
  assert.deepEqual(ahora(20, { 3: 100, 6: 500 }), { estado: 'va', edad: 6, veces: 2.5, zona: 'doble' });
  assert.deepEqual(ahora(30, { 3: 100, 6: 500, 24: null }), { estado: 'va', edad: 6, veces: 2.5, zona: 'doble' });
  assert.deepEqual(ahora(200, { 72: 100, 168: 100 }), { estado: 'termino', edad: 168, veces: 0.5, zona: 'abajo' });
  assert.deepEqual(ahora(30, {}), { estado: 'sin-dato' });
});
test('las veces se cortan hacia abajo: 0.96 no sale como 1, que contradice «va abajo»', () => {
  const viejos = [100, 100, 100].map((x, i) => v('Viejo ' + i, 500, { facebook: { 3: x } }));
  const f = leCreo([...viejos, v('Nuevo', 4, { facebook: { 3: 96 } })], REDES).videos.find(x => x.nombre === 'Nuevo').redes.facebook;
  assert.deepEqual([f.veces, f.zona], [0.9, 'abajo']);
});
test('salen los videos de los últimos 7 días, del más nuevo al más viejo, y nunca menos de 6 si los hay', () => {
  const con = edades => leCreo(edades.map((e, i) => v('Aparato ' + i, e, { facebook: { 3: 1 } })), REDES).videos.map(x => x.edad_h);
  assert.deepEqual(con([300, 5, 50, 20]), [5, 20, 50, 300]);
  assert.deepEqual(con([1, 2, 3, 4, 5, 6, 167, 169]), [1, 2, 3, 4, 5, 6, 167]);
});
test('sin videos no truena, y un video sin fecha no entra', () => {
  const r = leCreo([], REDES); assert.deepEqual(r.videos, []); assert.equal(par(r, 3).zonas.doble.n, 0);
  assert.deepEqual(leCreo([v('Sin fecha', null, { facebook: {} })], REDES).videos, []);
});
