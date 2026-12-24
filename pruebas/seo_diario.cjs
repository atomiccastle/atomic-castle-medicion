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

// ---------- La copia de cada día en GitHub (22-dic-2026, el usuario dijo que sí) ----------
const gitFalso = (resp, hecho) => (...a) => { const k = a.join(' '); hecho.push(k); for (const [p, r] of resp) if (k.startsWith(p)) return typeof r === 'function' ? r(k) : r; return { ok: true, sale: '' }; };
const CIF = { ok: true, sale: '#atomic-cifrado-1\nxmzR0qVOu3i4' }, CAMBIO = ['status --porcelain', { ok: true, sale: ' M datos/aprendido.json\n M datos/posiciones.json' }];

test('subeDatos: sube solo los datos del sistema SEO, cifrados, en un cambio aparte', () => {
  const hecho = [];
  const dijo = d.subeDatos(gitFalso([CAMBIO, ['cat-file -p', CIF]], hecho), '22 dic 2026');
  assert.match(dijo, /^subida \(2 archivos\)/);
  const add = hecho.find(x => x.startsWith('add')), commit = hecho.find(x => x.startsWith('commit'));
  assert.equal(add, 'add -- datos/aprendido.json datos/posiciones.json');
  assert.equal(commit, 'commit -q -m Sistema SEO: datos del 22 dic 2026 -- datos/aprendido.json datos/posiciones.json');   // solo esos archivos, aunque haya otros preparados
  assert.ok(hecho.indexOf(commit) < hecho.indexOf('push -q origin main'));
  assert.ok(!hecho.some(x => /stash|reset|pull|add -A|add \.|commit -a|--force|-f\b/.test(x)));
  assert.deepEqual(d.DATOS.filter(f => !f.startsWith('datos/')), []); assert.ok(d.DATOS.includes('datos/aprendido.json')); assert.ok(!d.DATOS.some(f => /hub|ultima|por_video/.test(f)));
});

test('subeDatos: con otra lista de archivos y otro título sube solo esos (la revisión del nicho)', () => {
  const hecho = [], UNO = ['rivales/canales-revisados.txt'];
  const dijo = d.subeDatos(gitFalso([['status --porcelain', { ok: true, sale: ' M rivales/canales-revisados.txt\n M datos/aprendido.json' }], ['cat-file -p', CIF]], hecho), '24 dic 2026', UNO, 'Nicho: revisión de canales del 24 dic 2026');
  assert.match(dijo, /^subida \(1 archivo\)/);
  assert.equal(hecho.find(x => x.startsWith('status')), 'status --porcelain -- rivales/canales-revisados.txt');
  assert.equal(hecho.find(x => x.startsWith('add')), 'add -- rivales/canales-revisados.txt');
  assert.equal(hecho.find(x => x.startsWith('commit')), 'commit -q -m Nicho: revisión de canales del 24 dic 2026 -- rivales/canales-revisados.txt');
  // si GitHub no la recibe, deshace su propio cambio buscándolo por ese mismo título
  const hecho2 = [];
  assert.match(d.subeDatos(gitFalso([['status --porcelain', { ok: true, sale: ' M rivales/canales-revisados.txt' }], ['cat-file -p', CIF], ['push', { ok: false, sale: '' }], ['log -1 --format=%s', { ok: true, sale: 'Nicho: revisión de canales del hoy' }]], hecho2), 'hoy', UNO, 'Nicho: revisión de canales del hoy'), /no se subió: GitHub no recibió la subida/);
  assert.ok(hecho2.includes('reset -q --soft HEAD~1'));
});

test('subeDatos: sin cambios no hace nada; si un archivo no quedó cifrado, no sube nada y lo deja como estaba', () => {
  let hecho = [];
  assert.match(d.subeDatos(gitFalso([['status --porcelain', { ok: true, sale: '' }]], hecho), 'hoy'), /sin cambios que subir/);
  assert.ok(!hecho.some(x => /^(add|commit|push)/.test(x)));
  hecho = [];
  const dijo = d.subeDatos(gitFalso([CAMBIO, ['cat-file -p :datos/posiciones.json', { ok: true, sale: '{ "leido": 1 }' }], ['cat-file -p', CIF]], hecho), 'hoy');
  assert.match(dijo, /no se subió: datos\/posiciones\.json no quedó cifrado/);
  assert.match(d.subeDatos(gitFalso([CAMBIO, ['cat-file -p', { ok: true, sale: '#atomic.cifrado.1.abc' }]], []), 'hoy'), /no quedó cifrado/);   // un encabezado parecido no basta
  assert.ok(!hecho.some(x => /^(commit|push)/.test(x)));
  assert.ok(hecho.includes('reset -q -- datos/aprendido.json datos/posiciones.json'));   // solo los saca de lo preparado; el archivo no se toca
});

test('subeDatos: no sube si la compu va atrás de GitHub o trae cambios de otro sin subir', () => {
  let hecho = [];
  assert.match(d.subeDatos(gitFalso([CAMBIO, ['rev-list --count HEAD..origin/main', { ok: true, sale: '2' }], ['diff --name-only', { ok: true, sale: 'hub/hub.js' }]], hecho), 'hoy'), /no se subió: la compu va atrás de GitHub/);
  assert.ok(!hecho.some(x => /^(add|commit|push)/.test(x)));
  hecho = [];
  assert.match(d.subeDatos(gitFalso([CAMBIO, ['rev-list --count origin/main..HEAD', { ok: true, sale: '1' }]], hecho), 'hoy'), /no se subió: la compu tiene cambios guardados sin subir/);
  assert.ok(!hecho.some(x => /^(add|commit|push)/.test(x)));
  hecho = [];
  assert.match(d.subeDatos(gitFalso([CAMBIO, ['fetch', { ok: false, sale: '' }]], hecho), 'hoy'), /no se subió: no se pudo preguntar a GitHub/);
  assert.ok(!hecho.some(x => /^(add|commit|push)/.test(x)));
});

test('subeDatos: si GitHub no recibe la subida, deshace su propio cambio para no quedar desfasada (los archivos no se tocan)', () => {
  const hecho = [];
  const dijo = d.subeDatos(gitFalso([CAMBIO, ['cat-file -p', CIF], ['push', { ok: false, sale: '' }], ['log -1 --format=%s', { ok: true, sale: 'Sistema SEO: datos del hoy' }]], hecho), 'hoy');
  assert.match(dijo, /no se subió: GitHub no recibió la subida; se intenta mañana/);
  assert.ok(hecho.includes('reset -q --soft HEAD~1')); assert.ok(!hecho.some(x => /reset .*--hard|stash/.test(x)));
  // y si el último cambio no es el suyo, no deshace nada
  const h2 = [];
  d.subeDatos(gitFalso([CAMBIO, ['cat-file -p', CIF], ['push', { ok: false, sale: '' }], ['log -1 --format=%s', { ok: true, sale: 'Medición 2026' }]], h2), 'hoy');
  assert.ok(!h2.some(x => x.startsWith('reset -q --soft')));
});

test('corre: la copia en GitHub se anota después de los pasos y antes de terminar; si truena, se anota y se sigue', () => {
  const r1 = [], r2 = [], ej = () => ({ codigo: 0, sale: 'bien' });
  d.corre({ ejecuta: ej, anota: x => r1.push(x), trae: () => 'ya estaba al día', sube: () => 'subida (2 archivos)' });
  assert.equal(r1.at(-2), 'La copia en GitHub: subida (2 archivos)'); assert.match(r1.at(-1), /^termina: 4 bien/);
  d.corre({ ejecuta: ej, anota: x => r2.push(x), trae: () => 'ya estaba al día', sube: () => { throw new Error('sin red'); } });
  assert.equal(r2.at(-2), 'La copia en GitHub: no se subió (sin red)'); assert.match(r2.at(-1), /^termina: 4 bien/);
});
