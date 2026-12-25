// Video Hub (parte 5): las reglas del texto de cada red y el paquete para publicar. Ejecutar con node --test pruebas/*.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../hub/entrega.js');

const bueno = () => ({
  youtube: { titulo: '¿Qué pasa si se funde una luz de tu serie navideña? 🎄', descripcion: 'Por dentro de tu serie. #Shorts #navidad #focos' },
  meta: { texto: 'Cada foco esconde un alambrito.\n\nEach bulb hides a tiny wire.\n\n#navidad #focos #seriedeluces' },
  tiktok: { texto: 'Cada foco esconde un alambrito #navidad #focos' },
});
const h = k => Array.from({ length: k }, (_, i) => '#tema' + i).join(' ');

test('cuenta los hashtags distintos', () => {
  assert.equal(E.cuentaHashtags('a #uno #dos #uno'), 2);
  assert.equal(E.cuentaHashtags('sin nada'), 0);
  assert.equal(E.cuentaHashtags('#Navidad y #navidad'), 1);
});

test('un texto bueno no tiene problemas', () => {
  assert.deepEqual(E.validaTexto(bueno()), []);
});

test('avisa los hashtags de más en TikTok, Meta y YouTube', () => {
  const t = bueno(); t.tiktok.texto = 'hola ' + h(6);
  assert.deepEqual(E.validaTexto(t), ['TikTok lleva 6 hashtags: máximo 5']);
  const m = bueno(); m.meta.texto = 'hola ' + h(7);
  assert.deepEqual(E.validaTexto(m), ['Facebook e Instagram llevan 7 hashtags: máximo 5']);
  const y = bueno(); y.youtube.descripcion = 'hola #Shorts ' + h(5);
  assert.deepEqual(E.validaTexto(y), ['YouTube lleva 6 hashtags (con #Shorts): máximo 5']);
});

test('avisa el largo del texto de Meta y del título de YouTube', () => {
  const m = bueno(); m.meta.texto = 'x'.repeat(2201);
  assert.deepEqual(E.validaTexto(m), ['Facebook e Instagram: 2,201 caracteres, máximo 2,200']);
  const y = bueno(); y.youtube.titulo = 'x'.repeat(101);
  assert.deepEqual(E.validaTexto(y), ['El título de YouTube pasa de 100 caracteres']);
});

test('avisa un campo vacío o un texto sin forma', () => {
  const t = bueno(); t.tiktok.texto = '  ';
  assert.deepEqual(E.validaTexto(t), ['Falta el texto de TikTok']);
  assert.deepEqual(E.validaTexto(null), ['El texto no tiene la forma de texto.json']);
});

test('aplica las ediciones solo en su campo', () => {
  const t = bueno(), n = E.aplicaEdiciones(t, [{ campo: 'youtube.titulo', despues: 'Nuevo' }]);
  assert.equal(n.youtube.titulo, 'Nuevo');
  assert.equal(n.youtube.descripcion, t.youtube.descripcion);
  assert.equal(n.meta.texto, t.meta.texto);
  assert.equal(t.youtube.titulo, bueno().youtube.titulo);   // no cambia el original
  assert.throws(() => E.aplicaEdiciones(t, [{ campo: 'otro.campo', despues: 'x' }]));
});

test('la huella del texto', () => {
  assert.match(E.huellaTexto('{"a":1}'), /^[0-9a-f]{12}$/);
  assert.notEqual(E.huellaTexto('{"a":1}'), E.huellaTexto('{"a":2}'));
});

test('cada red con su fecha o la de YouTube; TikTok a la bandeja', () => {
  assert.deepEqual(E.fechasPublicar({ youtube: '2026-12-01' }), { youtube: '2026-12-01', facebook: '2026-12-01', instagram: '2026-12-01', tiktok: 'bandeja' });
  assert.deepEqual(E.fechasPublicar({ youtube: '2026-12-01', instagram: '2026-12-02', tiktok: '2026-12-03' }), { youtube: '2026-12-01', facebook: '2026-12-01', instagram: '2026-12-02', tiktok: 'bandeja' });
  assert.deepEqual(E.fechasPublicar({}), { youtube: null, facebook: null, instagram: null, tiktok: 'bandeja' });
});

// ── El paquete para publicar desde el chat (hub.js paquete) ──
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
function paqueteFalso({ aprobadoTexto = true } = {}) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'paq-')), dir = path.join(raiz, 'films', 'serie'), atomic = path.join(raiz, 'Atomic');
  fs.mkdirSync(path.join(dir, 'render'), { recursive: true }); fs.mkdirSync(path.join(dir, 'miniaturas')); fs.mkdirSync(path.join(atomic, 'guiones'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ titulo: '¿Qué pasa si se funde una luz de tu serie navideña?', salida: 'serie-luces.mp4' }));
  fs.writeFileSync(path.join(dir, 'render', 'serie-luces.mp4'), 'video');
  for (const l of ['A', 'B']) { fs.writeFileSync(path.join(dir, 'miniaturas', 'miniatura ' + l + ' - x.jpg'), l); fs.writeFileSync(path.join(dir, 'miniaturas', 'miniatura ' + l + ' - x (ingles).jpg'), l + 'en'); }
  fs.writeFileSync(path.join(dir, 'serie-luces.es.srt'), '1\n00:00:00,000 --> 00:00:01,000\nHola\n');
  fs.writeFileSync(path.join(atomic, 'guiones', 'serie-de-luces.md'), '# guion');
  const entrega = { texto: { version: 2, datos: bueno(), srt: { archivo: 'serie-luces.es.srt', lineas: 1 } }, aprobado: { miniatura: { opcion: 'B', idioma: 'es' }, ...(aprobadoTexto ? { texto: { version: 2 } } : {}) }, publicar: { cuando: 'programar', fechas: { youtube: '2026-12-01' } } };
  const deps = { api: async () => ({ entrega, notas: [] }), dir, atomic, guion: 'serie-de-luces.md' };
  return { deps, dir, atomic };
}
test('paquete arma la carpeta de entrega con lo aprobado y dice cada red con su fecha', async () => {
  const { deps, atomic } = paqueteFalso();
  const r = await E.paquete(15, deps);
  assert.equal(r.carpeta, path.join(atomic, 'videos', '¿Qué pasa si se funde una luz de tu serie navideña'));
  for (const f of ['video/serie-luces.mp4', 'miniaturas/miniatura B - x.jpg', 'miniaturas/miniatura B - x (ingles).jpg', 'guion/serie-de-luces.md', 'serie-luces.es.srt',
    'titulo descripcion y hashtags/youtube.txt', 'titulo descripcion y hashtags/facebook e instagram.txt', 'titulo descripcion y hashtags/tiktok.txt'])
    assert.ok(fs.existsSync(path.join(r.carpeta, f)), 'falta ' + f);
  assert.ok(!fs.existsSync(path.join(r.carpeta, 'miniaturas', 'miniatura A - x.jpg')), 'solo la escogida');
  assert.match(fs.readFileSync(path.join(r.carpeta, 'titulo descripcion y hashtags', 'youtube.txt'), 'utf8'), /¿Qué pasa si se funde una luz de tu serie navideña\? 🎄/);
  assert.match(r.resumen, /YouTube: 2026-12-01 a las 12:00 del centro de México/);
  assert.match(r.resumen, /TikTok: a tu bandeja/);
  assert.match(r.resumen, /Miniatura: B en español/);
});
test('paquete sin el texto aprobado dice qué falta y no arma nada', async () => {
  const { deps, atomic } = paqueteFalso({ aprobadoTexto: false });
  await assert.rejects(E.paquete(15, deps), /Falta: el texto/);
  assert.ok(!fs.existsSync(path.join(atomic, 'videos')));
});

// ── Arreglos de la revisión final ──
test('hub.js paquete y publicado aceptan el número de tarjeta', () => {
  const { spawnSync } = require('node:child_process');
  const env = { ...process.env, ULTRON_URL: 'http://127.0.0.1:9', HUB_TOKEN: 'x' };
  const p = spawnSync(process.execPath, [path.join(__dirname, '..', 'hub', 'hub.js'), 'paquete', '99999'], { env, encoding: 'utf8' });
  assert.doesNotMatch(p.stderr, /Usa: paquete/); assert.match(p.stderr, /no tiene carpeta/);
  const q = spawnSync(process.execPath, [path.join(__dirname, '..', 'hub', 'hub.js'), 'publicado', '99999', 'https://youtube.com/shorts/x'], { env, encoding: 'utf8' });
  assert.doesNotMatch(q.stderr, /Usa: publicado/);
});
test('paquete da la hora de San Diego y no dice «undefined» sin título', async () => {
  const { deps, dir } = paqueteFalso();
  const r = await E.paquete(15, deps);
  assert.match(r.resumen, /YouTube: 2026-12-01 a las 12:00 del centro de México \(10:00 AM en San Diego\)/);
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ salida: 'serie-luces.mp4' }));
  assert.doesNotMatch((await E.paquete(15, deps)).resumen, /undefined/);
});
test('paquete no publica una miniatura que cambió en la compu después de aprobarla', async () => {
  const { deps, dir } = paqueteFalso();
  const crypto = require('node:crypto'), h = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16);
  const ent = await deps.api();
  ent.entrega.miniaturas = { opciones: [{ id: 'B', nombre: 'x', huella: h(path.join(dir, 'miniaturas', 'miniatura B - x.jpg')), huellaEn: h(path.join(dir, 'miniaturas', 'miniatura B - x (ingles).jpg')) }] };
  deps.api = async () => ent;
  await E.paquete(15, deps);
  fs.writeFileSync(path.join(dir, 'miniaturas', 'miniatura B - x.jpg'), 'otra');
  await assert.rejects(E.paquete(15, deps), /La miniatura B cambió en tu compu/);
});
test('paquete no sale si una flecha no señala su pieza (25-dic-2026)', async () => {
  const { deps, dir } = paqueteFalso(); let visto = null;
  await assert.rejects(E.paquete(15, { ...deps, candado: async () => { throw new Error('CANDADO DE FLECHAS: no señalan su pieza: RESORTE.'); } }), /no señalan su pieza: RESORTE/);
  await E.paquete(15, { ...deps, candado: async d => { visto = d; } }); assert.equal(visto, dir);
});
