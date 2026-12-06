// Video Hub: la revisión del borrador que hace la compu al subirlo. Ejecutar con node --test pruebas/*.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { leeQuietos, juntaQuietos, revisionQuietos, revisionDeVoz, argsQuietos, QUIETO } = require('../hub/revision.js');

test('leeQuietos saca los planos casi quietos de la salida de ffmpeg freezedetect', () => {
  const salida = [
    '[freezedetect @ 0x1] lavfi.freezedetect.freeze_start: 24.133333',
    '[freezedetect @ 0x1] lavfi.freezedetect.freeze_duration: 5.2',
    '[freezedetect @ 0x1] lavfi.freezedetect.freeze_end: 29.333333',
    '[freezedetect @ 0x1] lavfi.freezedetect.freeze_start: 41.9',
    '[freezedetect @ 0x1] lavfi.freezedetect.freeze_duration: 6.566667',
    '[freezedetect @ 0x1] lavfi.freezedetect.freeze_end: 48.466667',
    '[freezedetect @ 0x1] lavfi.freezedetect.freeze_start: 160.5',
  ].join('\n');
  // El último no terminó (llega al final del video): se cierra con la duración
  assert.deepEqual(leeQuietos(salida, 168.5), [[24.13, 29.33], [41.9, 48.47], [160.5, 168.5]]);
  assert.deepEqual(leeQuietos('', 10), []);
});
test('«casi quieto» desde el 2-dic-2026 (regla G): tolerancia 0.03, busca desde 1.5 s, junta a medio segundo y marca desde 3 s', () => {
  assert.deepEqual({ ...QUIETO }, { tolerancia: 0.03, deteccion: 1.5, junta: 0.5, minimo: 3, inicio: 1.5 });
  assert.ok(argsQuietos('x.mp4').includes('scale=180:-2,freezedetect=n=0.03:d=1.5'));
});
test('juntaQuietos: un plano lento que ffmpeg partió en pedazos seguidos es uno solo', () => {
  // la bocina con 0.03 y 2 s: 20-27, 27-33, 33-39, 39-45 era un solo plano de 25 s
  assert.deepEqual(juntaQuietos([[39.1, 45], [20, 26.9], [27.1, 33], [33.2, 39], [49, 53]]), [[20, 45], [49, 53]]);
  assert.deepEqual(juntaQuietos([[1, 2], [2.6, 4]]), [[1, 2], [2.6, 4]]);   // más de medio segundo: dos planos
  assert.deepEqual(juntaQuietos([]), []);
});
test('revisionQuietos: los de 3 s o más y el inicio si el primer segundo y medio está quieto', () => {
  const salida = ['freeze_start: 0', 'freeze_end: 2.03', 'freeze_start: 6', 'freeze_end: 8.7', 'freeze_start: 24', 'freeze_end: 26.4', 'freeze_start: 26.6', 'freeze_end: 29.2'].join('\n');
  assert.deepEqual(revisionQuietos(salida, 169), { quietos: [[24, 29.2]], inicio_quieto: [0, 2.03] });
  assert.deepEqual(revisionQuietos('freeze_start: 3\nfreeze_end: 7', 30), { quietos: [[3, 7]], inicio_quieto: null });
});
test('revisionDeVoz: gancho, huecos de más de 1 s y silencio al final', () => {
  const words = [[0, 0.5, 'Cada'], [0.5, 1, 'luz'], [1, 3.62, 'esconde.'], [3.7, 4, 'Y'], [5.5, 6, 'luego'], [6, 7.2, 'fin.']];
  assert.deepEqual(revisionDeVoz(words, 10), { gancho: 3.62, huecos: [[4, 5.5]], finSinVoz: 2.8 });
  assert.deepEqual(revisionDeVoz([], 10), { gancho: null, huecos: null, finSinVoz: null });   // sin voz no se dice «sin huecos»
});
