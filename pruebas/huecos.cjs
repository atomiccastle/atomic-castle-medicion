// Los huecos de TikTok (25-dic-2026): la medición solo pedía 20 videos. Los datos de estas pruebas son inventados.
const test = require('node:test'), assert = require('node:assert/strict');
const { llenaHuecos } = require('../huecos.js');

test('un video leído antes y después, pero no en medio, se suma en línea recta', () => {
  const a = [[1, 100], [2, 110], [5, 140]], b = [[1, 10], [2, 10], [3, 20], [4, 20], [5, 20]];
  assert.deepEqual(llenaHuecos([[1, 110], [2, 120], [3, 20], [4, 20], [5, 160]], { a, b }), [[1, 110], [2, 120], [3, 140], [4, 150], [5, 160]]);
});
test('un video que ya no se volvió a leer (borrado) no se suma, ni uno que todavía no existía', () => {
  assert.deepEqual(llenaHuecos([[1, 5], [2, 7], [3, 9]], { borrado: [[0, 50], [1, 50]], nuevo: [[3, 9], [4, 12]] }), [[1, 5], [2, 7], [3, 9]]);
});
test('sin dato se queda sin dato, y un total de 0 no se rellena', () => {
  assert.deepEqual(llenaHuecos([[2, null], [3, 0]], { a: [[1, 100], [4, 130]] }), [[2, null], [3, 0]]);
});
test('un 0 después de tener vistas es una lectura fallida: no cuenta para la línea recta', () => {
  assert.deepEqual(llenaHuecos([[3, 1]], { a: [[1, 100], [2, 0], [4, 130]] }), [[3, 121]]);
});
