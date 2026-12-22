// Video Hub: la revisión del borrador que hace la compu al subirlo. Ejecutar con node --test pruebas/*.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { argsMovimiento, movimientoPorZonas, revisionQuietos, revisionDeVoz, QUIETO } = require('../hub/revision.js');

// Un video de mentira, en gris: «pinta(cuadro, x, y)» dice cuánto vale cada punto
function video(segundos, pinta, { ancho, alto } = { ancho: 90, alto: 160 }) {
  const n = segundos * QUIETO.porSegundo, b = Buffer.alloc(n * ancho * alto);
  for (let k = 0; k < n; k++) for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) b[(k * alto + y) * ancho + x] = pinta(k / QUIETO.porSegundo, x, y);
  return b;
}
const revisa = (b, h) => revisionQuietos(movimientoPorZonas(b, h));
test('un cuadro que no cambia está quieto, también en el inicio', () => {
  assert.deepEqual(revisa(video(6, () => 120)), { quietos: [[0, 5.9]], inicio_quieto: [0, 5.9] });
});
test('una pieza chica que se mueve NO es un plano quieto (19-dic-2026: la aguja, la palanca y el hilo salían marcados)', () => {
  // una aguja de 3 × 20 puntos (0.4 % del cuadro) que sube y baja: el promedio de todo el cuadro casi no cambia
  const b = video(8, (t, x, y) => { const y0 = 60 + 15 * Math.sin(t * 4); return x >= 40 && x < 43 && y >= y0 && y < y0 + 20 ? 230 : 120; });
  assert.deepEqual(revisa(b), { quietos: [], inicio_quieto: null });
});
test('se marca solo el tramo quieto de 3 s o más, sin juntar las tomas de los lados', () => {
  // se mueve 0-4, quieto 4-8, viaje 8-9, quieto 9-11 (2 s, no cuenta), se mueve 11-14
  const mueve = t => t < 4 || (t >= 8 && t < 9) || t >= 11;
  const b = video(14, (t, x, y) => mueve(t) ? (Math.floor(t * 10) % 5 < 2 ? 200 : 60) + (x > 45 ? 10 : 0) : t < 8 ? 100 : 150);
  const r = revisa(b); assert.equal(r.quietos.length, 1); assert.equal(r.inicio_quieto, null);
  assert.ok(Math.abs(r.quietos[0][0] - 4) <= 0.2 && Math.abs(r.quietos[0][1] - 8) <= 0.2, JSON.stringify(r.quietos));
});
test('el grano del video no cuenta como movimiento; sin datos no se inventa nada', () => {
  assert.equal(revisa(video(5, (t, x, y) => 120 + ((x * 7 + y * 13 + Math.round(t * 10) * 31) % 5) - 2)).quietos.length, 1);
  assert.deepEqual(revisa(Buffer.alloc(0)), { quietos: [], inicio_quieto: null });
});
test('también sirve para los videos horizontales', () => {
  const h = { ancho: 160, alto: 90 };
  assert.equal(revisa(video(5, () => 90, h), true).quietos.length, 1);
  assert.ok(argsMovimiento('x.mp4', 's.gray', true).includes('fps=10,scale=160:90,format=gray'));
  assert.ok(argsMovimiento('x.mp4', 's.gray').includes('fps=10,scale=90:160,format=gray'));
});
test('revisionDeVoz: gancho, huecos de más de 1 s y silencio al final', () => {
  const words = [[0, 0.5, 'Cada'], [0.5, 1, 'luz'], [1, 3.62, 'esconde.'], [3.7, 4, 'Y'], [5.5, 6, 'luego'], [6, 7.2, 'fin.']];
  assert.deepEqual(revisionDeVoz(words, 10), { gancho: 3.62, huecos: [[4, 5.5]], finSinVoz: 2.8 });
  assert.deepEqual(revisionDeVoz([], 10), { gancho: null, huecos: null, finSinVoz: null });   // sin voz no se dice «sin huecos»
});
