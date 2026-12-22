// node --test pruebas/seo_diario.cjs — lo que corre solo cada día en la compu (sistema SEO, 22-dic-2026)
const { test } = require('node:test'), assert = require('node:assert');
const d = require('../seo_diario.js');

test('pasos: Facebook y TikTok del nicho, luego la tabla y al final aprender de lo publicado', () => {
  assert.deepEqual(d.PASOS.map(p => p[1]), ['nicho_facebook.js', 'nicho_tiktok.js', 'posiciones.js', 'aprende.js']);
});

test('convieneTraer: no se trae la medición si GitHub cambió archivos del hub o CLAUDE.md (tumbaría un trabajo del hub)', () => {
  assert.equal(d.convieneTraer(['datos/ultima.json', 'datos/por_video.csv', 'tablero.html']), true);
  assert.equal(d.convieneTraer(['datos/ultima.json', 'hub/trabajos.js']), false);
  assert.equal(d.convieneTraer(['hub/guiones.json']), false);
  assert.equal(d.convieneTraer(['CLAUDE.md']), false);
  assert.equal(d.convieneTraer([]), true);
});

test('traeMedicion: al día no hace nada; atrasada y sin archivos del hub, la trae; nunca guarda ni esconde cambios (sin stash)', () => {
  const hecho = [];
  const git = resp => (...a) => { hecho.push(a.join(' ')); const k = a.join(' '); for (const [p, r] of resp) if (k.startsWith(p)) return r; return { ok: true, sale: '' }; };
  assert.match(d.traeMedicion(git([['rev-list --count HEAD..origin/main', { ok: true, sale: '0' }]])), /ya estaba al día/);
  assert.ok(!hecho.some(x => x.startsWith('merge')));
  hecho.length = 0;
  assert.match(d.traeMedicion(git([['rev-list --count HEAD..origin/main', { ok: true, sale: '3' }], ['diff --name-only', { ok: true, sale: 'datos/ultima.json\ndatos/por_video.csv' }]])), /se trajo la medición \(3 cambios\)/);
  assert.ok(hecho.includes('merge -q --ff-only origin/main')); assert.ok(!hecho.some(x => /stash|reset|pull/.test(x)));
  hecho.length = 0;
  assert.match(d.traeMedicion(git([['rev-list --count HEAD..origin/main', { ok: true, sale: '2' }], ['diff --name-only', { ok: true, sale: 'datos/ultima.json\nhub/trabajos.js' }]])), /no se trajo: GitHub trae cambios del hub/);
  assert.ok(!hecho.some(x => x.startsWith('merge')));
  hecho.length = 0;
  assert.match(d.traeMedicion(git([['fetch', { ok: false, sale: 'sin red' }]])), /no se pudo preguntar a GitHub/);
  assert.match(d.traeMedicion(git([['rev-list --count HEAD..origin/main', { ok: true, sale: '1' }], ['diff --name-only', { ok: true, sale: 'datos/ultima.json' }], ['merge', { ok: false, sale: 'no se puede' }]])), /no se pudo traer la medición/);
});

test('corre: si un paso falla, los demás corren igual y todo queda anotado; nunca truena', () => {
  const renglones = [], llamados = [];
  const ejecuta = archivo => { llamados.push(archivo); if (archivo === 'nicho_tiktok.js') return { codigo: 1, sale: 'FRENADO: TikTok pidió entrar' }; if (archivo === 'posiciones.js') throw new Error('se cayó'); return { codigo: 0, sale: 'renglón 1\nrenglón 2\nListo: 24 videos' }; };
  const r = d.corre({ ejecuta, anota: x => renglones.push(x), trae: () => 'ya estaba al día' });
  assert.deepEqual(llamados, ['nicho_facebook.js', 'nicho_tiktok.js', 'posiciones.js', 'aprende.js']);
  assert.deepEqual(r, { bien: 2, mal: 2 });
  assert.match(renglones[0], /^empieza/); assert.match(renglones[1], /La medición: ya estaba al día/);
  assert.ok(renglones.some(x => /Facebook del nicho: bien — Listo: 24 videos/.test(x)));
  assert.ok(renglones.some(x => /TikTok del nicho: FALLÓ \(salida 1\) — FRENADO: TikTok pidió entrar/.test(x)));
  assert.ok(renglones.some(x => /La tabla de posiciones: FALLÓ \(se cayó\)/.test(x)));
  assert.match(renglones.at(-1), /^termina: 2 bien, 2 con falla/);
});

test('recorta: la bitácora se queda con sus últimos renglones', () => {
  assert.equal(d.recorta('a\nb\nc\nd\n', 2), 'c\nd\n'); assert.equal(d.recorta('a\n', 5), 'a\n'); assert.equal(d.recorta('', 5), '');
});
