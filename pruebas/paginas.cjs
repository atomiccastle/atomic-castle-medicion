const test = require('node:test');
const assert = require('node:assert');
const { todas, grupos, deMeta } = require('../paginas.js');

const deN = (total, n) => async c => { const a = Number(c || 0), b = a + n; return { cosas: Array.from({ length: Math.max(0, Math.min(b, total) - a) }, (_, i) => ({ id: 'v' + (a + i) })), sigue: b < total ? String(b) : null }; };

test('trae los 120 videos aunque vengan de 50 en 50', async () => {
  const l = await todas(deN(120, 50));
  assert.strictEqual(l.length, 120); assert.strictEqual(l[0].id, 'v0'); assert.strictEqual(l[119].id, 'v119');
});
test('con 50 justos o ninguno también termina', async () => {
  assert.strictEqual((await todas(deN(50, 50))).length, 50);
  assert.strictEqual((await todas(deN(0, 50))).length, 0);
});
test('un video repetido en dos páginas cuenta una vez', async () => {
  const l = await todas(async c => c ? { cosas: [{ id: 'b' }, { id: 'c' }] } : { cosas: [{ id: 'a' }, { id: 'b' }], sigue: '2' });
  assert.deepStrictEqual(l.map(x => x.id), ['a', 'b', 'c']);
});
test('si falla la segunda página no regresa una lista a medias', async () => {
  await assert.rejects(todas(async c => { if (c) throw new Error('contestó 500'); return { cosas: [{ id: 'a' }], sigue: '2' }; }), /contestó 500/);
});
test('si la red repite una página se detiene', async () => {
  await assert.rejects(todas(async () => ({ cosas: [{ id: 'a' }], sigue: 'x' })), /repitió/);
});
test('Meta: la última página trae «after» pero no «next», y ahí se acaba', () => {
  assert.strictEqual(deMeta({ data: [{ id: 1 }], paging: { cursors: { after: 'z' } } }).sigue, null);
  assert.strictEqual(deMeta({ data: [{ id: 1 }], paging: { cursors: { after: 'z' }, next: 'https://…' } }).sigue, 'z');
  assert.throws(() => deMeta({ data: [], paging: { next: 'https://…' } }), /hay más videos/);
});
test('grupos de 50 para YouTube', () => {
  assert.deepStrictEqual(grupos(Array.from({ length: 120 }, (_, i) => i), 50).map(g => g.length), [50, 50, 20]);
  assert.deepStrictEqual(grupos([], 50), []);
});
