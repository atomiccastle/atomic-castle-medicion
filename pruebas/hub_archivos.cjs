// Video Hub (parte 2, tarea 5): archivos en R2 con enlaces firmados. Ejecutar con node --test pruebas/*.cjs. Sin servicios externos.
const test = require('node:test');
const assert = require('node:assert/strict');
const cargar = () => import('../ultron-worker/src/archivos.js');
const SECRETO = 'secreto-de-prueba';

test('firma y verifica, y rechaza vencidas o cambiadas', async () => {
  const { firmaArchivo, verificaArchivo } = await cargar();
  const clave = '7/borrador/1795950000000-0a1b2c3d.mp4', ahora = 1795950000000, expira = ahora + 6 * 3600e3;
  const f = await firmaArchivo(clave, expira, SECRETO);
  assert.equal(await verificaArchivo(clave, expira, f, SECRETO, ahora), true);
  assert.equal(await verificaArchivo(clave.replace('7/', '8/'), expira, f, SECRETO, ahora), false);       // otra clave
  assert.equal(await verificaArchivo(clave, expira, f.slice(0, -1) + (f.at(-1) === 'A' ? 'B' : 'A'), SECRETO, ahora), false);   // firma cambiada
  assert.equal(await verificaArchivo(clave, expira + 1, f, SECRETO, ahora), false);                        // otra caducidad
  assert.equal(await verificaArchivo(clave, expira, f, SECRETO, expira + 1), false);                       // vencida
  assert.equal(await verificaArchivo(clave, expira, f, '', ahora), false);                                  // sin secreto
});

test('leeRango entiende los rangos que manda el navegador', async () => {
  const { leeRango } = await cargar();
  assert.deepEqual(leeRango('bytes=0-9', 100), { inicio: 0, fin: 9 });
  assert.deepEqual(leeRango('bytes=90-', 100), { inicio: 90, fin: 99 });
  assert.deepEqual(leeRango('bytes=-10', 100), { inicio: 90, fin: 99 });
  assert.deepEqual(leeRango('bytes=95-200', 100), { inicio: 95, fin: 99 });
  assert.equal(leeRango('bytes=100-', 100), null);
  assert.equal(leeRango('cualquier cosa', 100), null);
});

// Un R2 falso con un archivo de 100 bytes
function r2Falso() {
  const datos = new Uint8Array(100).map((_, i) => i);
  return { head: async k => k === 'c' ? { size: datos.length } : null,
    get: async (k, o) => k !== 'c' ? null : { body: o?.range ? datos.slice(o.range.offset, o.range.offset + o.range.length) : datos } };
}
async function pideArchivo(env, { firma = true, rango, clave = '7/borrador/1-0a1b2c3d.mp4' } = {}) {
  const { sirveArchivo, firmaArchivo } = await cargar();
  const ahora = 1795950000000, e = ahora + 3600e3;
  const f = firma ? await firmaArchivo(clave, e, SECRETO) : 'x';
  const req = new Request('https://ultron/hub/archivo/' + clave + '?e=' + e + '&f=' + f, { headers: rango ? { range: rango } : {} });
  const r2 = env.HUB_R2 && { head: async () => (await env.HUB_R2.head('c')), get: async (k, o) => env.HUB_R2.get('c', o) };
  return sirveArchivo(req, { ...env, HUB_R2: r2 }, clave, ahora);
}

test('el archivo responde 206 con Range (para el video del iPhone)', async () => {
  const r = await pideArchivo({ HUB_R2: r2Falso(), HUB_FIRMA: SECRETO }, { rango: 'bytes=0-9' });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-range'), 'bytes 0-9/100');
  assert.equal(r.headers.get('content-type'), 'video/mp4');
  assert.equal((await r.arrayBuffer()).byteLength, 10);
  const todo = await pideArchivo({ HUB_R2: r2Falso(), HUB_FIRMA: SECRETO });
  assert.equal(todo.status, 200);
  assert.equal(todo.headers.get('accept-ranges'), 'bytes');
  assert.equal((await pideArchivo({ HUB_R2: r2Falso(), HUB_FIRMA: SECRETO }, { rango: 'bytes=500-' })).status, 416);
});

test('sin firma da 403 y sin R2 da 503', async () => {
  assert.equal((await pideArchivo({ HUB_R2: r2Falso(), HUB_FIRMA: SECRETO }, { firma: false })).status, 403);
  assert.equal((await pideArchivo({ HUB_FIRMA: SECRETO })).status, 503);
});

test('la clave nueva lleva tarjeta, tipo y extensión, y solo se aceptan claves con esa forma', async () => {
  const { claveNueva, claveValida } = await cargar();
  const k = claveNueva(7, 'borrador', 1795950000000);
  assert.match(k, /^7\/borrador\/1795950000000-[0-9a-f]{8}\.mp4$/);
  assert.equal(claveValida(k), true);
  assert.equal(claveValida('../secreto.txt'), false);
  assert.equal(claveValida('7/virus/1-0a1b2c3d.exe'), false);
  assert.match(claveNueva(3, 'miniatura', 1), /\.jpg$/);
});

// ── Parte 3 ──
test('acepta claves de datos y tira', async () => {
  const { claveNueva, claveValida, TIPOS_MIME } = await cargar();
  assert.match(claveNueva(7, 'datos', 1), /^7\/datos\/1-[0-9a-f]{8}\.json$/);
  assert.match(claveNueva(7, 'tira', 1), /^7\/tira\/1-[0-9a-f]{8}\.jpg$/);
  assert.equal(claveValida('7/datos/1-0a1b2c3d.json'), true);
  assert.equal(claveValida('7/datos/1-0a1b2c3d.jpg'), false);
  assert.equal(TIPOS_MIME.datos, 'application/json');
});
test('la copia del render final se guarda como .mp4 y se puede abrir (antes salía «.undefined»)', async () => {
  const { claveNueva, claveValida, TIPOS_MIME } = await cargar();
  const k = claveNueva(15, 'final', 1);
  assert.match(k, /^15\/final\/1-[0-9a-f]{8}\.mp4$/);
  assert.equal(claveValida(k), true);
  assert.equal(claveValida('15/final/1-0a1b2c3d.undefined'), false);
  assert.equal(TIPOS_MIME.final, 'video/mp4');
  for (const tipo of Object.keys(TIPOS_MIME)) assert.equal(claveValida(claveNueva(1, tipo, 1)), true, tipo + ' debe dar una clave válida');
});
test('el archivo manda CORS al origen del tablero y no a otros', async () => {
  const { sirveArchivo, firmaArchivo } = await cargar();
  const clave = '7/borrador/1-0a1b2c3d.mp4', ahora = 1795950000000, e = ahora + 3600e3, f = await firmaArchivo(clave, e, SECRETO);
  const env = { HUB_R2: r2Falso(), HUB_FIRMA: SECRETO, ORIGENES: 'https://atomiccastle.github.io' };
  const r2 = { head: async () => env.HUB_R2.head('c'), get: async (k, o) => env.HUB_R2.get('c', o) };
  const pide = origin => sirveArchivo(new Request('https://ultron/hub/archivo/' + clave + '?e=' + e + '&f=' + f, { headers: { origin } }), { ...env, HUB_R2: r2 }, clave, ahora);
  assert.equal((await pide('https://atomiccastle.github.io')).headers.get('access-control-allow-origin'), 'https://atomiccastle.github.io');
  assert.equal((await pide('https://otro.com')).headers.get('access-control-allow-origin'), null);
});
test('subir-foto pide la llave del sitio y rechaza más de 2 MB', async () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const js = fs.readFileSync(path.join(__dirname, '..', 'ultron-worker/src/index.js'), 'utf8');
  const sutil = { digest: (...x) => crypto.subtle.digest(...x), timingSafeEqual: (a, b) => a.byteLength === b.byteLength && a.every((v, i) => v === b[i]) };
  const w = vm.createContext({ crypto: { subtle: sutil, getRandomValues: x => crypto.getRandomValues(x) }, TextEncoder, Response, Request, URL });
  vm.runInContext(js.replace(/^export \{ MemoriaProduccion .*$/m, '').replace(/^export \{ MemoriaHub .*$/m, '').replace(/^import HABILIDAD .*$/m, 'const HABILIDAD = "";')
    .replace(/^import \* as TikTokMCP .*$/m, 'const TikTokMCP = {};').replace(/^import \* as TikTokPermiso .*$/m, 'const TikTokPermiso = {};').replace(/^import \* as Archivos .*$/m, 'const Archivos = {};').replace(/^import \* as Opina .*$/m, 'const Opina = {};').replace(/^import \* as ComAuto .*$/m, 'const ComAuto = {};').replace(/^import [*] as HubMem .*$/m, 'const HubMem = { siguienteEtapa: e => e && e.aprobado && e.aprobado.miniatura ? (e.aprobado.texto ? "publicar" : "texto") : "miniatura" };').replace('export default {', 'const api = {'), w);
  const api = vm.runInContext('api', w);
  const env = { SITIO_TOKEN: 'sitio', HUB_TOKEN: 'despertador', ORIGENES: 'https://atomiccastle.github.io', HUB_R2: {} };
  const pide = (llave, bytes) => api.fetch(new Request('https://local/hub/subir-foto?n=7', { method: 'PUT', headers: { authorization: 'Bearer ' + llave, 'content-length': String(bytes) }, body: 'x' }), env);
  assert.equal((await pide('despertador', 10)).status, 401);
  assert.equal((await pide('sitio', 3 * 1024 * 1024)).status, 413);
});

// 28-dic-2026: cada /hub/estado leía unas 370,000 filas (por cada archivo recorría toda la lista) y el hub se cayó al pasar el tope de Cloudflare
test('el estado busca la última versión de cada archivo con el índice, sin recorrer toda la lista por cada uno', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const { MemoriaHub } = await import('../ultron-worker/src/hub.js');
  const db = new DatabaseSync(':memory:'), consultas = [];
  const storage = { sql: { exec: (q, ...a) => { consultas.push(q); const f = db.prepare(q).all(...a); return { toArray: () => f }; } }, transactionSync: fn => fn() };
  const m = new MemoriaHub({ storage }, {});
  for (const [n, tipo, version] of [[1, 'borrador', 1], [1, 'borrador', 2], [1, 'datos', 1], [2, 'borrador', 1]])
    db.prepare('INSERT INTO archivos (clave, n, tipo, version, bytes, creado) VALUES (?, ?, ?, ?, 1, 1)').run(n + tipo + version, n, tipo, version);
  const r = await (await m.fetch(new Request('https://local/hub', { method: 'POST', body: JSON.stringify({ accion: 'estado' }) }))).json();
  assert.deepEqual(r.archivos.map(x => x.clave), ['1borrador2', '1datos1', '2borrador1']);
  const q = consultas.find(x => /^SELECT \* FROM archivos a/.test(x));
  const plan = db.prepare('EXPLAIN QUERY PLAN ' + q).all().map(x => x.detail).join(' / ');
  assert.match(plan, /SEARCH b USING COVERING INDEX archivos_ultimo/);
});
