// Cuando se acaba el permiso gratis de YouTube (10,000 unidades al día): el aviso sale en español y sin código, y rivales.js
// no guarda una lista vacía encima de la buena (pasó el 29-dic-2026). Corre copias en una carpeta temporal, sin internet.
//   node --test pruebas/cuota_youtube.cjs
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const AQUI = path.join(__dirname, '..');

const SIN_CUOTA = `globalThis.__n = 0; globalThis.fetch = async u => {
  if (!String(u).includes('googleapis.com/youtube')) throw new Error('sin internet en la prueba');
  globalThis.__n++;
  return new Response(JSON.stringify({ error: { code: 403, message: 'The request cannot be completed because you have exceeded your <a href="/youtube/data/getting-started#quota">quota</a>.', errors: [{ reason: 'quotaExceeded' }] } }), { status: 403 });
}; process.on('exit', () => console.error('LLAMADAS=' + globalThis.__n));`;

function carpeta(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cuota-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  for (const f of fs.readdirSync(AQUI).filter(f => f.endsWith('.js'))) fs.copyFileSync(path.join(AQUI, f), path.join(d, f));
  fs.mkdirSync(path.join(d, 'datos')); fs.mkdirSync(path.join(d, 'rivales'));
  fs.writeFileSync(path.join(d, 'rivales', 'canales.txt'), Array.from({ length: 5 }, (_, i) => 'UC' + String(i).repeat(22) + ' # Canal ' + i).join('\n'));
  fs.writeFileSync(path.join(d, 'rivales', 'banco.json'), JSON.stringify({ temas: [] }));
  fs.writeFileSync(path.join(d, 'sin_cuota.cjs'), SIN_CUOTA);
  return d;
}
const corre = (d, ...a) => spawnSync(process.execPath, ['-r', path.join(d, 'sin_cuota.cjs'), ...a], { cwd: d, encoding: 'utf8', timeout: 30000, env: { ...process.env, YOUTUBE_API_KEY: 'prueba' } });

test('medir.js: el aviso de la cuota sale en español y sin código', t => {
  const d = carpeta(t), r = corre(d, 'medir.js', '--ver');
  assert.match(r.stdout, /YouTube: se acabó el permiso gratis de hoy/);
  assert.doesNotMatch(r.stdout, /<a |quota|exceeded/);
});

test('rivales.js: sin cuota deja la lista de antes y deja de preguntar', t => {
  const d = carpeta(t), f = path.join(d, 'datos', 'rivales.json');
  const antes = JSON.stringify({ leido: '2026-12-29T02:54:52.980Z', canales: [{ id: 'x' }], recientes: [1], virales: [1], catalogo: [1], errores: [] });
  fs.writeFileSync(f, antes);
  const r = corre(d, 'rivales.js');
  assert.equal(fs.readFileSync(f, 'utf8'), antes);
  assert.match(r.stderr, /LLAMADAS=1\b/);
  assert.doesNotMatch(r.stderr, /<a /);
});
