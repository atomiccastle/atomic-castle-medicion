const test = require('node:test'), assert = require('node:assert/strict');
const { vecesDespegue, lecturaMala } = require('../despegue.js');
const H = 36e5;
const normales = [12000, 13000, 14000, 15000];   // lo que otros videos juntaron en 3 días en esa red

test('un video recién salido que sube rápido pero apenas lleva vistas no despegó', () => {
  assert.equal(vecesDespegue({ vistas: 2300, normales }), null);
  assert.equal(vecesDespegue({ vistas: 25000, normales }), null, 'menos de 3 veces lo que junta un video normal');
});
test('despegó cuando ya lleva 3 veces lo que tus videos juntan en 3 días', () => {
  assert.equal(vecesDespegue({ vistas: 40500, normales }), 3);
  assert.equal(vecesDespegue({ vistas: 135000, normales }), 10);
});
test('sin 3 videos para comparar no se dice que despegó', () => {
  assert.equal(vecesDespegue({ vistas: 900000, normales: [100, 200] }), null);
  assert.equal(vecesDespegue({ vistas: 900000, normales: [100, null, undefined, 200] }), null);
  assert.equal(vecesDespegue({ vistas: null, normales }), null);
});
test('una lectura en 0 que después se compone no cuenta como subida', () => {
  const serie = [[0, 630000], [1 * H, 0], [2 * H, 632000]];
  assert.equal(lecturaMala(serie, { ahora: 2 * H, vistas: 632000, cambio: 632000, horas: 1 }), true);
  assert.equal(lecturaMala([[0, 1000], [1 * H, 9000], [2 * H, 20000]], { ahora: 2 * H, vistas: 20000, cambio: 11000, horas: 1 }), false);
  assert.equal(lecturaMala([], { ahora: 2 * H, vistas: 500, cambio: 500, horas: 1 }), false, 'un video nuevo no tiene lecturas de antes');
});
