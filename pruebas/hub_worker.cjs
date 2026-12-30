// Video Hub (parte 2): la memoria del hub en Ultron. Ejecutar con node --test pruebas/*.cjs. Sin servicios externos.
const test = require('node:test');
const assert = require('node:assert/strict');

// Un storage de Durable Object hecho con node:sqlite (como pruebas/produccion.cjs)
async function memoria() {
  const { DatabaseSync } = require('node:sqlite');
  const { MemoriaHub } = await import('../ultron-worker/src/hub.js');
  const db = new DatabaseSync(':memory:');
  const storage = {
    sql: { exec: (q, ...args) => { const filas = db.prepare(q).all(...args); return { toArray: () => filas }; } },
    transactionSync: fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
  };
  const m = new MemoriaHub({ storage }, {});
  const pide = async cuerpo => { const r = await m.fetch(new Request('https://local/hub', { method: 'POST', body: JSON.stringify(cuerpo) })); return { status: r.status, j: await r.json() }; };
  return pide;
}

test('crea un trabajo y no lo duplica', async () => {
  const pide = await memoria();
  const a = await pide({ accion: 'crear', n: 0, tipo: 'prueba' });
  const b = await pide({ accion: 'crear', n: 0, tipo: 'prueba' });
  assert.equal(a.status, 200);
  assert.equal(a.j.trabajo.estado, 'pendiente');
  assert.equal(b.j.trabajo.id, a.j.trabajo.id);
});

test('rechaza tipos desconocidos', async () => {
  const pide = await memoria();
  assert.equal((await pide({ accion: 'crear', n: 0, tipo: 'publicar' })).status, 400);
  assert.equal((await pide({ accion: 'crear', n: -1, tipo: 'prueba' })).status, 400);
});

test('el latido toma el más viejo y solo uno a la vez', async () => {
  const pide = await memoria();
  const viejo = (await pide({ accion: 'crear', n: 1, tipo: 'prueba' })).j.trabajo;
  await pide({ accion: 'crear', n: 2, tipo: 'prueba' });
  const l1 = await pide({ accion: 'latido', version: 't', trabajo: null });
  assert.equal(l1.j.trabajo.id, viejo.id);
  assert.equal(l1.j.trabajo.estado, 'tomado');
  const l2 = await pide({ accion: 'latido', version: 't', trabajo: viejo.id });
  assert.equal(l2.j.trabajo, null);
  const e = (await pide({ accion: 'estado' })).j;
  assert.equal(e.latido.trabajo, viejo.id);
  assert.equal(e.latido.version, 't');
});

test('un trabajo interrumpido pasa a error', async () => {
  const pide = await memoria();
  const t = (await pide({ accion: 'crear', n: 3, tipo: 'prueba' })).j.trabajo;
  await pide({ accion: 'latido', version: 't', trabajo: null });   // lo toma
  const l2 = await pide({ accion: 'latido', version: 't', trabajo: null });   // se reinició: ya no dice que trabaja
  assert.equal(l2.j.avisos.length, 1);
  assert.equal(l2.j.avisos[0].url, './#hub/3');
  assert.equal(l2.j.avisos[0].clave, 'hub:' + t.id + ':interrumpido');
  assert.equal(l2.j.avisos[0].cuerpo, 'Se interrumpió: la compu se reinició o el despertador se cerró.');
  const e = (await pide({ accion: 'estado' })).j;
  const x = e.trabajos.find(y => y.id === t.id);
  assert.equal(x.estado, 'error');
  assert.equal(x.mensaje, 'Se interrumpió: la compu se reinició o el despertador se cerró.');
});

test('fin da el aviso con la dirección de la tarjeta', async () => {
  const pide = await memoria();
  const t = (await pide({ accion: 'crear', n: 7, tipo: 'prueba', datos: { nombre: 'La olla exprés' } })).j.trabajo;
  await pide({ accion: 'latido', version: 't', trabajo: null });
  assert.equal((await pide({ accion: 'avance', id: t.id, avance: 1.5 })).status, 400);
  assert.equal((await pide({ accion: 'avance', id: t.id, avance: 0.4, mensaje: 'a medias' })).status, 200);
  const f = await pide({ accion: 'fin', id: t.id, estado: 'hecho', mensaje: 'Claude respondió: listo' });
  assert.equal(f.status, 200);
  assert.equal(f.j.aviso.url, './#hub/7');
  assert.equal(f.j.aviso.clave, 'hub:' + t.id + ':hecho');
  assert.match(f.j.aviso.titulo, /La olla exprés/);
  assert.equal(f.j.aviso.cuerpo, 'Claude respondió: listo');
  assert.equal((await pide({ accion: 'fin', id: 'no-existe', estado: 'hecho', mensaje: 'x' })).status, 404);
});

test('archivo numera versiones por tarjeta y tipo', async () => {
  const pide = await memoria();
  const a = await pide({ accion: 'archivo', clave: '7/borrador/1-aaaaaaaa.mp4', n: 7, tipo: 'borrador', bytes: 10 });
  const b = await pide({ accion: 'archivo', clave: '7/borrador/2-bbbbbbbb.mp4', n: 7, tipo: 'borrador', bytes: 20 });
  assert.deepEqual([a.j.version, b.j.version], [1, 2]);
  assert.equal((await pide({ accion: 'archivo', clave: 'x', n: 7, tipo: 'virus', bytes: 1 })).status, 400);
  const e = (await pide({ accion: 'estado' })).j;
  assert.equal(e.archivos.length, 1);
  assert.equal(e.archivos[0].clave, '7/borrador/2-bbbbbbbb.mp4');
  assert.equal(e.archivos[0].version, 2);
});

// ── Las rutas del hub en index.js: cada quien con su llave ──
function worker() {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const js = fs.readFileSync(path.join(__dirname, '..', 'ultron-worker/src/index.js'), 'utf8');
  // Cloudflare agrega crypto.subtle.timingSafeEqual; Node no lo tiene
  const sutil = { digest: (...x) => crypto.subtle.digest(...x), importKey: (...x) => crypto.subtle.importKey(...x), sign: (...x) => crypto.subtle.sign(...x),
    timingSafeEqual: (a, b) => a.byteLength === b.byteLength && a.every((v, i) => v === b[i]) };
  const cripto = { subtle: sutil, getRandomValues: x => crypto.getRandomValues(x), randomUUID: () => crypto.randomUUID() };
  const w = vm.createContext({ crypto: cripto, TextEncoder, Response, Request, URL });
  vm.runInContext(js.replace(/^export \{ MemoriaProduccion .*$/m, '').replace(/^export \{ MemoriaHub .*$/m, '').replace(/^import HABILIDAD .*$/m, 'const HABILIDAD = "";')
    .replace(/^import \* as TikTokMCP .*$/m, 'const TikTokMCP = {};').replace(/^import \* as TikTokPermiso .*$/m, 'const TikTokPermiso = {};').replace(/^import \* as Archivos .*$/m, 'const Archivos = {};').replace(/^import \* as Opina .*$/m, 'const Opina = {};').replace(/^import \* as ComAuto .*$/m, 'const ComAuto = {};').replace(/^import [*] as HubMem .*$/m, 'const HubMem = { siguienteEtapa: e => e && e.aprobado && e.aprobado.miniatura ? (e.aprobado.texto ? "publicar" : "texto") : "miniatura" };').replace('export default {', 'const api = {'), w);
  const api = vm.runInContext('api', w); api.__ctx = w;
  return api;
}
test('las rutas del despertador piden su propia llave', async () => {
  const api = worker();
  const env = { SITIO_TOKEN: 'sitio', HUB_TOKEN: 'despertador', ORIGENES: 'https://atomiccastle.github.io', COLA: { get: async () => null } };
  const pide = (ruta, llave, metodo = 'POST') => api.fetch(new Request('https://local' + ruta, { method: metodo, headers: llave ? { authorization: 'Bearer ' + llave } : {}, body: metodo === 'POST' ? '{}' : undefined }), env);
  assert.equal((await pide('/hub/latido', null)).status, 401);
  assert.equal((await pide('/hub/latido', 'sitio')).status, 401);
  assert.equal((await pide('/hub/tarjetas', 'sitio', 'GET')).status, 401);
  assert.equal((await pide('/hub/estado', 'despertador', 'GET')).status, 401);
  assert.equal((await pide('/hub/trabajo', 'despertador')).status, 401);
  assert.equal((await pide('/hub/firma', 'despertador')).status, 401);
  assert.equal((await pide('/hub/subir', 'sitio', 'PUT')).status, 401);
});

// ── Parte 3: las notas del borrador ──
const notaBase = { n: 7, version: 2, t: 12.5, frame: 375, para: 'Animación', texto: 'que el rodillo gire más lento', zona: { x: 0.2, y: 0.3, w: 0.3, h: 0.2 } };
test('crea, edita y lista notas en orden de tiempo', async () => {
  const pide = await memoria();
  const a = (await pide({ accion: 'nota', nota: notaBase })).j.nota;
  await pide({ accion: 'nota', nota: { ...notaBase, t: 3, frame: 90, para: 'Audio', texto: 'baja la música', zona: null } });
  assert.match(a.id, /^nh[0-9a-z]{10}$/);
  assert.equal(a.estado, 'pendiente');
  const editada = (await pide({ accion: 'nota', nota: { id: a.id, texto: 'que gire aún más lento' } })).j.nota;
  assert.equal(editada.texto, 'que gire aún más lento');
  assert.equal(editada.para, 'Animación');
  const lista = (await pide({ accion: 'notas', n: 7 })).j.notas;
  assert.deepEqual(lista.map(x => x.t), [3, 12.5]);
  await pide({ accion: 'nota', nota: { id: a.id, estado: 'borrada' } });
  assert.equal((await pide({ accion: 'notas', n: 7 })).j.notas.length, 1);
  assert.equal((await pide({ accion: 'estado' })).j.notas_pendientes['7'], 1);
});
test('rechaza un Para que no existe o una zona fuera del cuadro', async () => {
  const pide = await memoria();
  assert.equal((await pide({ accion: 'nota', nota: { ...notaBase, para: 'Música' } })).status, 400);
  assert.equal((await pide({ accion: 'nota', nota: { ...notaBase, zona: { x: 0.9, y: 0, w: 0.3, h: 0.1 } } })).status, 400);
  assert.equal((await pide({ accion: 'nota', nota: { ...notaBase, texto: '' } })).status, 400);
  assert.equal((await pide({ accion: 'nota', nota: { id: 'hnoexiste00', texto: 'x' } })).status, 404);
});
test('el id de una nota del hub pasa el filtro de la vista previa (si no, al guardar ahí se borra)', async () => {
  const pide = await memoria();
  const a = (await pide({ accion: 'nota', nota: notaBase })).j.nota;
  // Los filtros de la vista previa, leídos de su código: «… && /<filtro>/.test(n.id)» y «if (!/<filtro>/.test(id))»
  const lee = (archivo, antes, despues) => {
    const s = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', '..', 'vista-previa', archivo), 'utf8');
    const fin = s.indexOf(despues), ini = s.lastIndexOf(antes, fin);
    assert.ok(fin > 0 && ini > 0, 'no encontré el filtro de ids en vista-previa/' + archivo);
    return new RegExp(s.slice(ini + antes.length, fin));
  };
  assert.match(a.id, lee('server.js', 'n && /', '/.test(n.id)'));
  assert.match(a.id, lee('notas.js', 'if (!/', '/.test(id))'));
});
test('notasHechas solo toca notas pendientes o reabiertas (no pisa respuestas ni revive borradas)', async () => {
  const pide = await memoria();
  const a = (await pide({ accion: 'nota', nota: notaBase })).j.nota;
  const b = (await pide({ accion: 'nota', nota: { ...notaBase, t: 20, frame: 600 } })).j.nota;
  const c = (await pide({ accion: 'nota', nota: { ...notaBase, t: 30, frame: 900 } })).j.nota;
  await pide({ accion: 'notasHechas', n: 7, hechas: [{ id: a.id, respuesta: 'subí la luz' }] });
  await pide({ accion: 'nota', nota: { id: b.id, estado: 'borrada' } });
  await pide({ accion: 'nota', nota: { id: c.id, estado: 'reabierta' } });
  await pide({ accion: 'notasHechas', n: 7, hechas: [{ id: a.id, respuesta: 'Hecha por Claude' }, { id: b.id, respuesta: 'x' }, { id: c.id, respuesta: 'lo moví' }] });
  const lista = (await pide({ accion: 'notas', n: 7 })).j.notas;
  assert.equal(lista.find(x => x.id === a.id).respuesta, 'subí la luz');
  assert.equal(lista.find(x => x.id === b.id), undefined);
  assert.equal(lista.find(x => x.id === c.id).estado, 'hecha');
  assert.equal(lista.find(x => x.id === c.id).respuesta, 'lo moví');
});
test('notasHechas marca hechas con su respuesta y no toca las de otra tarjeta', async () => {
  const pide = await memoria();
  const a = (await pide({ accion: 'nota', nota: notaBase })).j.nota;
  const otra = (await pide({ accion: 'nota', nota: { ...notaBase, n: 8 } })).j.nota;
  await pide({ accion: 'notasHechas', n: 7, hechas: [{ id: a.id, respuesta: 'acerqué la cámara' }, { id: otra.id, respuesta: 'x' }] });
  assert.equal((await pide({ accion: 'notas', n: 7 })).j.notas[0].estado, 'hecha');
  assert.equal((await pide({ accion: 'notas', n: 7 })).j.notas[0].respuesta, 'acerqué la cámara');
  assert.equal((await pide({ accion: 'notas', n: 8 })).j.notas[0].estado, 'pendiente');
});
test('las rutas de notas piden la llave correcta', async () => {
  const api = worker();
  const env = { SITIO_TOKEN: 'sitio', HUB_TOKEN: 'despertador', ORIGENES: 'https://atomiccastle.github.io', COLA: { get: async () => null } };
  const pide = (ruta, llave, metodo = 'POST') => api.fetch(new Request('https://local' + ruta, { method: metodo, headers: llave ? { authorization: 'Bearer ' + llave } : {}, body: metodo === 'POST' ? '{}' : undefined }), env);
  assert.equal((await pide('/hub/nota', 'despertador')).status, 401);
  assert.equal((await pide('/hub/notas?n=7', 'despertador', 'GET')).status, 401);
  assert.equal((await pide('/hub/nota/borrar', 'despertador')).status, 401);
  assert.equal((await pide('/hub/notas-de?n=7', 'sitio', 'GET')).status, 401);
  assert.equal((await pide('/hub/notas-hechas', 'sitio')).status, 401);
});
test('archivosDe da todas las versiones de la tarjeta, de la más nueva a la más vieja', async () => {
  const pide = await memoria();
  for (const v of [1, 2, 3]) await pide({ accion: 'archivo', clave: '7/borrador/' + v + '-0000000' + v + '.mp4', n: 7, tipo: 'borrador', bytes: v });
  await pide({ accion: 'archivo', clave: '7/datos/1-00000001.json', n: 7, tipo: 'datos', bytes: 1 });
  const r = (await pide({ accion: 'archivosDe', n: 7 })).j.archivos;
  assert.deepEqual(r.filter(a => a.tipo === 'borrador').map(a => a.version), [3, 2, 1]);
  assert.equal(r.filter(a => a.tipo === 'datos').length, 1);
});
test('aprendizaje junta las notas de todas las tarjetas (también las quitadas) en el resumen', async () => {
  const pide = await memoria();
  const a = (await pide({ accion: 'nota', nota: { ...notaBase, texto: 'El letrero más grande' , para: 'Texto en pantalla' } })).j.nota;
  await pide({ accion: 'nota', nota: { ...notaBase, n: 8, texto: 'La letra del inglés más grande', para: 'Texto en pantalla' } });
  const q = (await pide({ accion: 'nota', nota: { ...notaBase, texto: 'Plano casi quieto 0:24–0:29 (5.2 s): que se mueva algo (cámara o pieza)' } })).j.nota;
  await pide({ accion: 'nota', nota: { id: q.id, estado: 'borrada' } });
  const r = (await pide({ accion: 'aprendizaje' })).j.resumen;
  assert.equal(r.total, 2);
  assert.equal(r.videos, 2);
  assert.equal(r.temas[0].tema, 'Letreros (lugar y tamaño)');
  assert.deepEqual(r.sugeridas.quietos, { agregadas: 0, quitadas: 1 });
  assert.ok(a.id);
});
test('/hub/aprendizaje acepta la llave del sitio o la del despertador, y ninguna otra', async () => {
  const api = worker();
  const env = { SITIO_TOKEN: 'sitio', HUB_TOKEN: 'despertador', ORIGENES: 'https://atomiccastle.github.io', COLA: { get: async () => null } };
  const pide = llave => api.fetch(new Request('https://local/hub/aprendizaje', { headers: llave ? { authorization: 'Bearer ' + llave } : {} }), env);
  assert.equal((await pide('otra')).status, 401);
  assert.equal((await pide(null)).status, 401);
});

// ── Render final ──
test('render_final es un trabajo válido y fin dice de qué tarjeta y tipo era', async () => {
  const pide = await memoria();
  const t = (await pide({ accion: 'crear', n: 15, tipo: 'render_final', datos: { nombre: 'La serie de luces' } })).j.trabajo;
  assert.equal(t.tipo, 'render_final');
  await pide({ accion: 'latido', version: 't', trabajo: null });
  const f = await pide({ accion: 'fin', id: t.id, estado: 'hecho', mensaje: 'Tu render final de serie-luces está listo.' });
  assert.equal(f.j.n, 15);
  assert.equal(f.j.tipo, 'render_final');
  assert.match(f.j.aviso.titulo, /El render final/);
  // la copia del render final se guarda como archivo «final»
  assert.equal((await pide({ accion: 'archivo', clave: '15/final/1-aaaaaaaa.mp4', n: 15, tipo: 'final', bytes: 10 })).status, 200);
});
test('al terminar el render final, Ultron pasa la tarjeta de Render final a Miniatura (y no toca otra etapa)', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const { MemoriaProduccion } = await import('../ultron-worker/src/produccion.js');
  const db = new DatabaseSync(':memory:');
  const storage = { sql: { exec: (q, ...args) => { const filas = db.prepare(q).all(...args); return { toArray: () => filas }; } },
    transactionSync: fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
  const mp = new MemoriaProduccion({ storage });
  const env = { PRODUCCION: { idFromName: () => 'x', get: () => ({ fetch: (u, o) => mp.fetch(new Request('https://produccion/', o)) }) } };
  const pon = (n, etapa) => mp.fetch(new Request('https://produccion/', { method: 'POST', body: JSON.stringify({ desde: 0, cambios: [{ clave: 'hub:' + n, orden: '000000000000002-' + crypto.randomUUID(), valor: { nombre: 'X', etapa, estado: 'trabaja', creado: '2026-11-29' } }] }) }));
  await pon(15, 'render'); await pon(16, 'texto');
  const avanza = require('node:vm').runInContext('avanzaTarjeta', worker().__ctx);
  await avanza(env, 15, 'render', 'miniatura'); await avanza(env, 16, 'render', 'miniatura');
  const todo = await (await mp.fetch(new Request('https://produccion/', { method: 'POST', body: JSON.stringify({ desde: 0, cambios: [] }) }))).json();
  const de = n => todo.cambios.find(c => c.clave === 'hub:' + n).valor;
  assert.deepEqual([de(15).etapa, de(15).estado], ['miniatura', 'espera']);
  assert.equal(de(15).nombre, 'X');
  assert.equal(de(16).etapa, 'texto');            // estaba en otra etapa: no se toca
});

// ── El guion en el hub ──
const datosGuion = { titulo: 'T', parrafos: [[{ id: 'p1f1', texto: 'Hola.' }]], otras: [] };
test('guiones: versiones por tarjeta, una edición por frase, deshacer, notas, aplicadas y nada de otra tarjeta', async () => {
  const pide = await memoria();
  const v1 = await pide({ accion: 'guion_subir', n: 15, archivo: 'serie-de-luces.md', huella: 'abcdef012345', datos: datosGuion });
  const v2 = await pide({ accion: 'guion_subir', n: 15, archivo: 'serie-de-luces.md', huella: 'abcdef012346', datos: datosGuion });
  await pide({ accion: 'guion_subir', n: 7, archivo: 'otro.md', huella: '000000000000', datos: datosGuion });
  assert.deepEqual([v1.j.version, v2.j.version], [1, 2]);
  await pide({ accion: 'guion_editar', n: 15, version: 2, frase: 'p1f1', antes: 'Hola.', despues: 'Hola tú.', quien: 'tu' });
  await pide({ accion: 'guion_editar', n: 15, version: 2, frase: 'p1f1', antes: 'Hola.', despues: 'Buenas.', quien: 'tu' });
  await pide({ accion: 'guion_editar', n: 7, version: 1, frase: 'p1f1', antes: 'Hola.', despues: 'X.', quien: 'tu' });
  await pide({ accion: 'guion_nota', n: 15, version: 2, frase: 'p1f1', texto: 'Más corta' });
  const g = (await pide({ accion: 'guion', n: 15 })).j;
  assert.equal(g.guion.version, 2);
  assert.equal(g.guion.huella, 'abcdef012346');
  assert.deepEqual(g.versiones, [2, 1]);
  assert.equal(g.guion.datos.titulo, 'T');
  assert.equal(g.ediciones.length, 1);
  assert.equal(g.ediciones[0].despues, 'Buenas.');
  assert.equal(g.ediciones[0].aplicada, false);
  assert.equal(g.notas.length, 1);
  assert.equal(g.notas[0].texto, 'Más corta');
  await pide({ accion: 'guion_deshacer', id: g.ediciones[0].id });
  assert.equal((await pide({ accion: 'guion', n: 15 })).j.ediciones.length, 0);
  const e = (await pide({ accion: 'guion_editar', n: 15, version: 2, frase: 'p1f1', antes: 'Hola.', despues: '', quien: 'ultron' })).j.edicion;
  assert.equal(e.quien, 'ultron');
  await pide({ accion: 'guion_aplicadas', n: 15, ids: [e.id] });
  assert.equal((await pide({ accion: 'guion', n: 15 })).j.ediciones[0].aplicada, true);
  await pide({ accion: 'guion_nota_estado', id: g.notas[0].id, estado: 'borrada' });
  assert.equal((await pide({ accion: 'guion', n: 15 })).j.notas.length, 0);
  assert.equal((await pide({ accion: 'guion', n: 99 })).j.guion, null);
});
test('guion_subir rechaza más de 64 KB, datos sin párrafos y huellas raras', async () => {
  const pide = await memoria();
  const grande = { ...datosGuion, otras: [{ titulo: 'x', md: 'a'.repeat(70000) }] };
  assert.equal((await pide({ accion: 'guion_subir', n: 15, archivo: 'a.md', huella: 'abcdef012345', datos: grande })).status, 400);
  assert.equal((await pide({ accion: 'guion_subir', n: 15, archivo: 'a.md', huella: 'abcdef012345', datos: { titulo: 'T' } })).status, 400);
  assert.equal((await pide({ accion: 'guion_subir', n: 15, archivo: 'a.md', huella: 'no', datos: datosGuion })).status, 400);
  assert.equal((await pide({ accion: 'guion_editar', n: 15, version: 1, frase: 'p1f1', antes: 'a', despues: 'b'.repeat(601), quien: 'tu' })).status, 400);
});
test('las rutas del guion: la página con la llave del sitio y la compu con la suya', async () => {
  const api = worker();
  const env = { SITIO_TOKEN: 'sitio', HUB_TOKEN: 'despertador', ORIGENES: 'https://atomiccastle.github.io', COLA: { get: async () => null } };
  const pide = (ruta, llave, metodo = 'POST') => api.fetch(new Request('https://local' + ruta, { method: metodo, headers: llave ? { authorization: 'Bearer ' + llave } : {}, body: metodo === 'POST' ? '{}' : undefined }), env);
  assert.equal((await pide('/hub/guion?n=15', 'despertador', 'GET')).status, 401);
  for (const r of ['/hub/guion/editar', '/hub/guion/deshacer', '/hub/guion/nota', '/hub/guion/nota-estado']) assert.equal((await pide(r, 'despertador')).status, 401, r);
  assert.equal((await pide('/hub/guion/subir', 'sitio')).status, 401);
  assert.equal((await pide('/hub/guion-de?n=15', 'sitio', 'GET')).status, 401);
  assert.equal((await pide('/hub/guion/aplicadas', 'sitio')).status, 401);
});
test('guardar_guion es un trabajo válido', async () => {
  const pide = await memoria();
  assert.equal((await pide({ accion: 'crear', n: 21, tipo: 'guardar_guion', datos: { nombre: 'La alarma de la ropa' } })).j.trabajo.tipo, 'guardar_guion');
});

// ── Ultron opina del guion ──
test('ordenOpina le da a Ultron las frases con su id, las fuentes y la regla de no inventar datos', async () => {
  const { ordenOpina } = await import('../ultron-worker/src/guion_opina.js');
  const m = ordenOpina({ titulo: 'La alarma', parrafos: [[{ id: 'p1f1', texto: 'Tu lavadora tiene una alarma.' }]], otras: [{ titulo: 'Datos del guion y sus fuentes', md: '- El sensor (manual)' }, { titulo: 'Títulos', md: 'x' }] }, '- Sueles pedir: ganchos más cortos.');
  assert.equal(m[0].role, 'system');
  assert.match(m[0].content, /Nunca agregues cifras/);
  assert.match(m[0].content, /ganchos más cortos/);
  assert.match(m[1].content, /p1f1: Tu lavadora tiene una alarma\./);
  assert.match(m[1].content, /El sensor \(manual\)/);
  assert.doesNotMatch(m[1].content, /Títulos/);
});
test('leeOpinion: notas de 0 a 10, solo frases que existen, «dato» sin propuesta y una propuesta con cifra nueva pasa a «dato»', async () => {
  const { leeOpinion } = await import('../ultron-worker/src/guion_opina.js');
  const frases = new Map([['p1f1', 'Tu lavadora tiene una alarma.'], ['p1f2', 'Suena a los 5 minutos.']]);
  const o = leeOpinion('Aquí va: ' + JSON.stringify({ gancho: { nota: 12, porque: 'directo' }, primera: { nota: '7', porque: 'clara' }, sugerencias: [
    { frase: 'p1f1', tipo: 'palabras', texto: 'Más corto', propuesta: 'Tu lavadora esconde una alarma.' },
    { frase: 'p1f2', tipo: 'dato', texto: '¿De dónde sale?', propuesta: 'algo' },
    { frase: 'p1f2', tipo: 'palabras', texto: 'Más exacto', propuesta: 'Suena a los 7 minutos.' },
    { frase: 'p9f9', tipo: 'ritmo', texto: 'no existe' }, { frase: 'p1f1', tipo: 'otro', texto: 'x' }] }), frases);
  assert.deepEqual(o.opinion.gancho, { nota: 10, porque: 'directo' });
  assert.equal(o.opinion.primera.nota, 7);
  assert.deepEqual(o.sugerencias.map(s => [s.frase, s.tipo, s.propuesta]), [['p1f1', 'palabras', 'Tu lavadora esconde una alarma.'], ['p1f2', 'dato', null], ['p1f2', 'dato', null]]);
  assert.equal(leeOpinion('no es json', frases), null);
  assert.equal(leeOpinion('{"roto": ', frases), null);
});
test('la calificación del gancho y de la primera frase trae su frase mejorada, sin cifras nuevas', async () => {
  const { leeOpinion, ordenOpina } = await import('../ultron-worker/src/guion_opina.js');
  assert.match(ordenOpina({ parrafos: [[{ id: 'p1f1', texto: 'x' }]] })[0].content, /"propuesta":"[^"]*primera frase/);
  const frases = new Map([['p1f1', 'Mientras tu olla tiene presión, no se abre.'], ['p1f2', 'Llega a 121 grados.']]);
  const o = leeOpinion(JSON.stringify({ gancho: { nota: 9, porque: 'claro', propuesta: 'Con presión, tu olla no se abre.' }, primera: { nota: 8, porque: 'larga', propuesta: 'Tu olla no se abre a 121 grados.' }, sugerencias: [] }), frases);
  assert.deepEqual(o.opinion.gancho, { nota: 9, porque: 'claro', propuesta: 'Con presión, tu olla no se abre.' });
  assert.deepEqual(o.opinion.primera, { nota: 8, porque: 'larga' }, 'una cifra que no está en la primera frase no entra');
  const diez = leeOpinion(JSON.stringify({ gancho: { nota: 10, porque: 'perfecto', propuesta: 'Otra cosa.' } }), frases);
  assert.deepEqual(diez.opinion.gancho, { nota: 10, porque: 'perfecto' }, 'con 10 no hace falta cambiarla');
});
test('la memoria del hub guarda la frase mejorada de la calificación y rechaza una muy larga', async () => {
  const pide = await memoria();
  const op = { gancho: { nota: 9, porque: 'claro', propuesta: 'Con presión, tu olla no se abre.' }, primera: { nota: 8, porque: 'larga' } };
  assert.equal((await pide({ accion: 'guion_opinion', n: 7, version: 1, opinion: op, sugerencias: [] })).status, 200);
  assert.equal((await pide({ accion: 'guion_opinion', n: 7, version: 1, opinion: { ...op, primera: { nota: 8, porque: 'x', propuesta: 'y'.repeat(601) } }, sugerencias: [] })).status, 400);
});
test('la opinión se guarda por versión con sus sugerencias; aceptar, descartar y las reglas decididas quedan guardadas', async () => {
  const pide = await memoria();
  await pide({ accion: 'guion_subir', n: 21, archivo: 'a.md', huella: 'abcdef012345', datos: datosGuion });
  const r = await pide({ accion: 'guion_opinion', n: 21, version: 1, opinion: { gancho: { nota: 8, porque: 'x' }, primera: null }, sugerencias: [{ frase: 'p1f1', tipo: 'palabras', texto: 'Más corto', propuesta: 'Hola tú.' }] });
  assert.equal(r.status, 200);
  const g = (await pide({ accion: 'guion', n: 21 })).j;
  assert.equal(g.opinion.gancho.nota, 8);
  assert.equal(g.sugerencias.length, 1);
  assert.equal(g.sugerencias[0].estado, 'nueva');
  await pide({ accion: 'guion_sugerencia', id: g.sugerencias[0].id, estado: 'aceptada' });
  await pide({ accion: 'guion_sugerencia', n: 21, version: 1, frase: 'p1f1', tipo: 'regla', regla: 'larga', texto: 'Frase de 24 palabras', estado: 'descartada' });
  const g2 = (await pide({ accion: 'guion', n: 21 })).j;
  assert.deepEqual(g2.sugerencias.map(s => [s.tipo, s.estado]).sort(), [['palabras', 'aceptada'], ['regla', 'descartada']]);
  assert.equal((await pide({ accion: 'guion_sugerencia', id: g.sugerencias[0].id, estado: 'rara' })).status, 400);
});
test('las rutas de la opinión y las sugerencias piden la llave del sitio', async () => {
  const api = worker();
  const env = { SITIO_TOKEN: 'sitio', HUB_TOKEN: 'despertador', ORIGENES: 'https://atomiccastle.github.io', COLA: { get: async () => null } };
  const pide = (ruta, llave) => api.fetch(new Request('https://local' + ruta, { method: 'POST', headers: llave ? { authorization: 'Bearer ' + llave } : {}, body: '{}' }), env);
  assert.equal((await pide('/hub/guion/opina', 'despertador')).status, 401);
  assert.equal((await pide('/hub/guion/sugerencia', 'despertador')).status, 401);
});
test('el corpus de guiones que sube la compu se guarda y sale en el aprendizaje con las ediciones y decisiones', async () => {
  const pide = await memoria();
  await pide({ accion: 'guion_subir', n: 21, archivo: 'a.md', huella: 'abcdef012345', datos: datosGuion });
  await pide({ accion: 'guion_editar', n: 21, version: 1, frase: 'p1f1', antes: 'Ve al contacto.', despues: 'Ve al tomacorriente.', quien: 'tu' });
  await pide({ accion: 'guion_sugerencia', n: 21, version: 1, frase: 'p1f1', regla: 'larga', texto: 'x', estado: 'descartada' });
  assert.equal((await pide({ accion: 'aprendizaje_guion', corpus: { mejores: [{ gancho: 'A la moneda', video: 'Máquina', veces: 294 }], peores: [], ultimos: ['A la moneda'] } })).status, 200);
  assert.equal((await pide({ accion: 'aprendizaje_guion', corpus: { mejores: 'x'.repeat(20000) } })).status, 400);
  const a = (await pide({ accion: 'aprendizaje' })).j;
  assert.ok(a.resumen);
  assert.deepEqual(a.guiones.ultimos, ['A la moneda']);
  assert.deepEqual(a.guiones.palabras[0], { antes: 'contacto', despues: 'tomacorriente', veces: 1 });
  assert.deepEqual(a.guiones.reglas.larga, { quitadas: 1, aceptadas: 0 });
});
test('la ruta del corpus de guiones pide la llave del despertador', async () => {
  const api = worker();
  const env = { SITIO_TOKEN: 'sitio', HUB_TOKEN: 'despertador', ORIGENES: 'https://atomiccastle.github.io', COLA: { get: async () => null } };
  const r = await api.fetch(new Request('https://local/hub/aprendizaje-guion', { method: 'POST', headers: { authorization: 'Bearer sitio' }, body: '{}' }), env);
  assert.equal(r.status, 401);
});

// ── Dos filas: la pesada (la tarjeta de video) y la ligera (guiones) ──
test('dos filas: con el despertador nuevo, un guion corre al mismo tiempo que un render', async () => {
  const pide = await memoria();
  const render = (await pide({ accion: 'crear', n: 15, tipo: 'render_final' })).j.trabajo;
  const guion = (await pide({ accion: 'crear', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma' } })).j.trabajo;
  const l1 = (await pide({ accion: 'latido', version: 't', trabajo: null, ligero: null })).j;
  assert.equal(l1.trabajo.id, render.id);
  assert.equal(l1.ligero.id, guion.id);
  // a la mitad del render llega otro guion: el despertador dice que corre los dos; al terminar el guion, toma el siguiente ligero
  const otro = (await pide({ accion: 'crear', n: 1, tipo: 'escribir_guion' })).j.trabajo;
  const l2 = (await pide({ accion: 'latido', version: 't', trabajo: render.id, ligero: guion.id })).j;
  assert.equal(l2.trabajo, null); assert.equal(l2.ligero, null);
  await pide({ accion: 'fin', id: guion.id, estado: 'hecho', mensaje: 'listo' });
  const l3 = (await pide({ accion: 'latido', version: 't', trabajo: render.id, ligero: null })).j;
  assert.equal(l3.ligero.id, otro.id);
  // si el despertador se reinicia a la mitad del guion, solo se corta el guion (el render sigue)
  const l4 = (await pide({ accion: 'latido', version: 't', trabajo: render.id, ligero: null })).j;
  const e = (await pide({ accion: 'estado' })).j;
  assert.equal(e.trabajos.find(t => t.id === otro.id).estado, 'error');
  assert.equal(e.trabajos.find(t => t.id === render.id).estado, 'tomado');
  assert.equal(l4.avisos.length, 1);
});
test('dos filas: el despertador de antes (sin «ligero») sigue igual, un trabajo a la vez', async () => {
  const pide = await memoria();
  const render = (await pide({ accion: 'crear', n: 15, tipo: 'render_final' })).j.trabajo;
  await pide({ accion: 'crear', n: 2, tipo: 'escribir_guion' });
  const l1 = (await pide({ accion: 'latido', version: 'viejo', trabajo: null })).j;
  assert.equal(l1.trabajo.id, render.id);
  const l2 = (await pide({ accion: 'latido', version: 'viejo', trabajo: render.id })).j;
  assert.equal(l2.trabajo, null);                 // no le da el guion mientras renderiza
  const e = (await pide({ accion: 'estado' })).j;
  assert.equal(e.trabajos.find(t => t.id === render.id).estado, 'tomado');   // y no corta el render
});
// ── 11-dic-2026: subir un borrador ya armado (datos.listo) va en la fila ligera, no detrás de un render ──
test('subida lista: con el despertador-6 corre en la fila ligera al mismo tiempo que un trabajo pesado', async () => {
  const pide = await memoria();
  const escenas = (await pide({ accion: 'crear', n: 48, tipo: 'cuadros_escenas' })).j.trabajo;
  assert.equal((await pide({ accion: 'latido', version: 'despertador-6', trabajo: null, ligero: null })).j.trabajo.id, escenas.id);
  const sube = (await pide({ accion: 'crear', n: 45, tipo: 'subir_borrador', datos: { nombre: 'elevador', listo: true } })).j.trabajo;
  const l = (await pide({ accion: 'latido', version: 'despertador-6', trabajo: escenas.id, ligero: null })).j;
  assert.equal(l.ligero.id, sube.id); assert.equal(l.trabajo, null);
});
test('subida lista: un borrador sin «listo» sigue en la fila pesada', async () => {
  const pide = await memoria();
  const escenas = (await pide({ accion: 'crear', n: 48, tipo: 'cuadros_escenas' })).j.trabajo;
  await pide({ accion: 'latido', version: 'despertador-6', trabajo: null, ligero: null });
  await pide({ accion: 'crear', n: 45, tipo: 'subir_borrador', datos: { nombre: 'elevador' } });
  assert.equal((await pide({ accion: 'latido', version: 'despertador-6', trabajo: escenas.id, ligero: null })).j.ligero, null);
  // al acabar el pesado, lo toma la fila pesada
  await pide({ accion: 'fin', id: escenas.id, estado: 'hecho', mensaje: 'listo' });
  assert.equal((await pide({ accion: 'latido', version: 'despertador-6', trabajo: null, ligero: null })).j.trabajo.tipo, 'subir_borrador');
});
test('subida lista: el despertador-5 (de antes) la deja en la fila pesada', async () => {
  const pide = await memoria();
  const escenas = (await pide({ accion: 'crear', n: 48, tipo: 'cuadros_escenas' })).j.trabajo;
  await pide({ accion: 'latido', version: 'despertador-5', trabajo: null, ligero: null });
  await pide({ accion: 'crear', n: 45, tipo: 'subir_borrador', datos: { listo: true } });
  assert.equal((await pide({ accion: 'latido', version: 'despertador-5', trabajo: escenas.id, ligero: null })).j.ligero, null);
  await pide({ accion: 'fin', id: escenas.id, estado: 'hecho', mensaje: 'listo' });
  assert.equal((await pide({ accion: 'latido', version: 'despertador-5', trabajo: null, ligero: null })).j.trabajo.tipo, 'subir_borrador');
});
test('subida lista: pedirla otra vez con el video armado la pasa de la fila pesada a la ligera', async () => {
  const pide = await memoria();
  const escenas = (await pide({ accion: 'crear', n: 48, tipo: 'cuadros_escenas' })).j.trabajo;
  await pide({ accion: 'latido', version: 'despertador-6', trabajo: null, ligero: null });
  const viejo = (await pide({ accion: 'crear', n: 45, tipo: 'subir_borrador', datos: { nombre: 'elevador' } })).j.trabajo;
  const otra = (await pide({ accion: 'crear', n: 45, tipo: 'subir_borrador', datos: { nombre: 'elevador', listo: true } })).j.trabajo;
  assert.equal(otra.id, viejo.id, 'no se duplica');
  assert.equal((await pide({ accion: 'latido', version: 'despertador-6', trabajo: escenas.id, ligero: null })).j.ligero.id, viejo.id);
});
test('subida lista: el ayudante no la toma; el despertador sí, aunque el ayudante esté vivo, y no se la corta', async () => {
  const pide = await memoria();
  const escenas = (await pide({ accion: 'crear', n: 48, tipo: 'cuadros_escenas' })).j.trabajo;
  const sube = (await pide({ accion: 'crear', n: 45, tipo: 'subir_borrador', datos: { listo: true } })).j.trabajo;
  assert.equal((await pide({ accion: 'latido', version: 'despertador-6', ayudante: true, ligero: null })).j.ligero, null);
  const d = (await pide({ accion: 'latido', version: 'despertador-6', trabajo: null, ligero: null })).j;
  assert.equal(d.trabajo.id, escenas.id); assert.equal(d.ligero.id, sube.id);
  await pide({ accion: 'latido', version: 'despertador-6', ayudante: true, ligero: null });
  await pide({ accion: 'latido', version: 'despertador-6', trabajo: escenas.id, ligero: sube.id });
  const e = (await pide({ accion: 'estado' })).j;
  assert.equal(e.trabajos.find(t => t.id === sube.id).estado, 'tomado');
});
test('escribir_guion es un trabajo válido', async () => {
  const pide = await memoria();
  assert.equal((await pide({ accion: 'crear', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma' } })).j.trabajo.tipo, 'escribir_guion');
});

// ── El ayudante de guiones: un segundo programa en la compu que solo escribe guiones, al lado del despertador ──
test('ayudante: escribe guiones al lado del despertador de antes sin cortar su render', async () => {
  const pide = await memoria();
  const render = (await pide({ accion: 'crear', n: 15, tipo: 'render_final' })).j.trabajo;
  assert.equal((await pide({ accion: 'latido', version: 'viejo', trabajo: null })).j.trabajo.id, render.id);
  const guion = (await pide({ accion: 'crear', n: 2, tipo: 'escribir_guion' })).j.trabajo;
  const a1 = (await pide({ accion: 'latido', version: 'ayu', ayudante: true, ligero: null })).j;
  assert.equal(a1.ligero.id, guion.id);
  assert.equal(a1.trabajo, null, 'al ayudante nunca le toca un trabajo pesado');
  assert.equal((await pide({ accion: 'latido', version: 'viejo', trabajo: render.id })).j.trabajo, null);
  let e = (await pide({ accion: 'estado' })).j;
  assert.equal(e.trabajos.find(t => t.id === guion.id).estado, 'tomado');
  assert.equal(e.latido.ligero, guion.id, 'la página ve que se escribe un guion');
  assert.equal(e.latido.trabajo, render.id);
  // acaba el render: el despertador de antes queda libre, pero no corta el guion del ayudante ni toma guiones
  await pide({ accion: 'fin', id: render.id, estado: 'hecho', mensaje: 'listo' });
  const otro = (await pide({ accion: 'crear', n: 1, tipo: 'escribir_guion' })).j.trabajo;
  assert.equal((await pide({ accion: 'latido', version: 'viejo', trabajo: null })).j.trabajo, null);
  e = (await pide({ accion: 'estado' })).j;
  assert.equal(e.trabajos.find(t => t.id === guion.id).estado, 'tomado');
  // el ayudante acaba y toma el siguiente; si se reinicia a la mitad, solo se corta su guion
  await pide({ accion: 'fin', id: guion.id, estado: 'hecho', mensaje: 'listo' });
  assert.equal((await pide({ accion: 'latido', version: 'ayu', ayudante: true, ligero: null })).j.ligero.id, otro.id);
  const a3 = (await pide({ accion: 'latido', version: 'ayu', ayudante: true, ligero: null })).j;
  assert.equal(a3.avisos.length, 1);
  e = (await pide({ accion: 'estado' })).j;
  assert.equal(e.trabajos.find(t => t.id === otro.id).estado, 'error');
});
test('ayudante: con el despertador nuevo, el nuevo deja los guiones al ayudante y no se los corta', async () => {
  const pide = await memoria();
  const render = (await pide({ accion: 'crear', n: 15, tipo: 'render_final' })).j.trabajo;
  const guion = (await pide({ accion: 'crear', n: 2, tipo: 'escribir_guion' })).j.trabajo;
  assert.equal((await pide({ accion: 'latido', version: 'ayu', ayudante: true, ligero: null })).j.ligero.id, guion.id);
  const n1 = (await pide({ accion: 'latido', version: 'nuevo', trabajo: null, ligero: null })).j;
  assert.equal(n1.trabajo.id, render.id);
  assert.equal(n1.ligero, null);
  const e = (await pide({ accion: 'estado' })).j;
  assert.equal(e.trabajos.find(t => t.id === guion.id).estado, 'tomado');
  assert.equal(e.latido.ligero, guion.id);
});

// ── Parte 5: la entrega del video (texto, miniaturas, lo aprobado y el pedido de publicar) ──
const textoBueno = () => ({ youtube: { titulo: 'Título', descripcion: 'Desc #Shorts' }, meta: { texto: 'Hola #a' }, tiktok: { texto: 'Hola #a' } });
const opcion = (id, v = '') => ({ id, nombre: 'por dentro', es: '15/miniatura/' + id + v + '.jpg', en: '15/miniatura/' + id + v + 'en.jpg', calif: { puntos: 4, de: 5 } });

test('entrega: los 4 trabajos nuevos existen y la fila ligera atiende primero los de entrega', async () => {
  const pide = await memoria();
  for (const tipo of ['escribir_texto', 'guardar_texto', 'hacer_miniaturas', 'corregir_miniaturas']) assert.equal((await pide({ accion: 'crear', n: 15, tipo })).status, 200, tipo);
  const pide2 = await memoria();
  await pide2({ accion: 'crear', n: 7, tipo: 'escribir_guion' });
  const mini = (await pide2({ accion: 'crear', n: 15, tipo: 'hacer_miniaturas' })).j.trabajo;
  assert.equal((await pide2({ accion: 'latido', version: 'despertador-4', ayudante: true, ligero: null })).j.ligero.id, mini.id);
});

test('entrega: guarda las opciones de título de Claude (sin repetidas, de 100 letras como máximo, hasta 8)', async () => {
  const pide = await memoria();
  const largo = 'x'.repeat(101);
  await pide({ accion: 'entrega_texto', n: 15, huella: 'abcdef012345', datos: { ...textoBueno(), titulos: ['Uno', 'Dos', 'Uno', largo, 7] }, srt: null });
  let e = (await pide({ accion: 'entrega', n: 15 })).j.entrega;
  assert.deepEqual(e.texto.datos.titulos, ['Uno', 'Dos']);
  await pide({ accion: 'entrega_texto', n: 15, huella: 'abcdef012346', datos: textoBueno(), srt: null });
  e = (await pide({ accion: 'entrega', n: 15 })).j.entrega;
  assert.equal(e.texto.datos.titulos, undefined);
});

test('entrega: el texto sube con versión y las ediciones se aplican', async () => {
  const pide = await memoria();
  assert.equal((await pide({ accion: 'entrega_texto', n: 15, huella: 'abcdef012345', datos: textoBueno(), srt: { archivo: 'x.es.srt', lineas: 103 } })).j.version, 1);
  const ed = (await pide({ accion: 'entrega_editar', n: 15, campo: 'youtube.titulo', despues: 'Nuevo' })).j.edicion;
  assert.equal(ed.antes, 'Título');
  assert.equal((await pide({ accion: 'entrega_editar', n: 15, campo: 'otro', despues: 'x' })).status, 400);
  let e = (await pide({ accion: 'entrega', n: 15 })).j.entrega;
  assert.equal(e.texto.version, 1);
  assert.equal(e.ediciones.filter(x => !x.aplicada).length, 1);
  const v2 = (await pide({ accion: 'entrega_texto', n: 15, huella: 'abcdef012346', datos: { ...textoBueno(), youtube: { titulo: 'Nuevo', descripcion: 'Desc #Shorts' } }, srt: { archivo: 'x.es.srt', lineas: 103 }, ids: [ed.id] })).j;
  assert.equal(v2.version, 2);
  e = (await pide({ accion: 'entrega', n: 15 })).j.entrega;
  assert.equal(e.ediciones.filter(x => !x.aplicada).length, 0);
  assert.equal(e.texto.datos.youtube.titulo, 'Nuevo');
});

test('entrega: subir solo la B deja la A y la C igual', async () => {
  const pide = await memoria();
  await pide({ accion: 'entrega_miniaturas', n: 15, opciones: [opcion('A'), opcion('B'), opcion('C')] });
  await pide({ accion: 'entrega_miniaturas', n: 15, opciones: [opcion('B', '2')] });
  const ops = (await pide({ accion: 'entrega', n: 15 })).j.entrega.miniaturas.opciones;
  assert.deepEqual(ops.map(o => [o.id, o.version]), [['A', 1], ['B', 2], ['C', 1]]);
  assert.equal(ops[1].es, '15/miniatura/B2.jpg');
  assert.equal((await pide({ accion: 'entrega_miniaturas', n: 15, opciones: [opcion('D')] })).status, 400);
});

test('entrega: aprobar una opción que no existe no se puede', async () => {
  const pide = await memoria();
  await pide({ accion: 'entrega_miniaturas', n: 15, opciones: [opcion('A'), opcion('B'), opcion('C')] });
  assert.equal((await pide({ accion: 'entrega_aprobar', n: 15, que: 'miniatura', opcion: 'Z', idioma: 'es' })).status, 400);
  assert.equal((await pide({ accion: 'entrega_aprobar', n: 15, que: 'miniatura', opcion: 'A', idioma: 'es' })).status, 200);
  assert.equal((await pide({ accion: 'entrega_aprobar', n: 15, que: 'texto' })).status, 400, 'sin texto no se aprueba');
});

test('entrega: la siguiente etapa es la primera sin aprobar', async () => {
  const { siguienteEtapa } = await import('../ultron-worker/src/hub.js');
  assert.equal(siguienteEtapa(null), 'miniatura');
  assert.equal(siguienteEtapa({ aprobado: { miniatura: { opcion: 'A', idioma: 'es' } } }), 'texto');
  assert.equal(siguienteEtapa({ aprobado: { texto: { version: 1 } } }), 'miniatura');
  assert.equal(siguienteEtapa({ aprobado: { miniatura: { opcion: 'A', idioma: 'es' }, texto: { version: 1 } } }), 'publicar');
});

test('entrega: pedir publicar solo con todo aprobado y el render final', async () => {
  const pide = await memoria();
  await pide({ accion: 'entrega_miniaturas', n: 15, opciones: [opcion('A'), opcion('B'), opcion('C')] });
  await pide({ accion: 'entrega_aprobar', n: 15, que: 'miniatura', opcion: 'B', idioma: 'es' });
  const sin = await pide({ accion: 'entrega_publicar', n: 15, nombre: 'La serie', cuando: 'ahora', fechas: {}, hayFinal: true });
  assert.equal(sin.status, 409);
  assert.deepEqual(sin.j.faltan, ['el texto', 'los subtítulos']);
  await pide({ accion: 'entrega_texto', n: 15, huella: 'abcdef012345', datos: textoBueno(), srt: { archivo: 'x.es.srt', lineas: 10 } });
  await pide({ accion: 'entrega_aprobar', n: 15, que: 'texto' });
  assert.deepEqual((await pide({ accion: 'entrega_publicar', n: 15, nombre: 'La serie', cuando: 'ahora', fechas: {}, hayFinal: false })).j.faltan, ['el video final']);
  const ok = await pide({ accion: 'entrega_publicar', n: 15, nombre: 'La serie', cuando: 'programar', fechas: { youtube: '2026-12-01' }, hayFinal: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.j.aviso.titulo, 'La serie está lista para publicar');
  assert.equal(ok.j.aviso.cuerpo, 'Confírmalo en Claude: abre la conversación Video Hub y escribe «publica La serie».');
  assert.equal(ok.j.aviso.url, './#hub/15');
  assert.equal((await pide({ accion: 'entrega', n: 15 })).j.entrega.publicar.cuando, 'programar');
});

test('entrega: un texto aprobado con ediciones nuevas ya no cuenta como aprobado', async () => {
  const pide = await memoria();
  await pide({ accion: 'entrega_texto', n: 15, huella: 'abcdef012345', datos: textoBueno(), srt: { archivo: 'x.es.srt', lineas: 10 } });
  assert.equal((await pide({ accion: 'entrega_aprobar', n: 15, que: 'texto' })).status, 200);
  await pide({ accion: 'entrega_editar', n: 15, campo: 'meta.texto', despues: 'Otro' });
  assert.equal((await pide({ accion: 'entrega', n: 15 })).j.entrega.aprobado.texto, undefined);
});

test('entrega: las notas de la B pasan a hechas con su respuesta', async () => {
  const pide = await memoria();
  await pide({ accion: 'entrega_miniaturas', n: 15, opciones: [opcion('A'), opcion('B'), opcion('C')] });
  const a = (await pide({ accion: 'entrega_nota', n: 15, opcion: 'B', texto: 'otro momento' })).j.nota;
  const b = (await pide({ accion: 'entrega_nota', n: 15, opcion: 'B', texto: 'título más corto' })).j.nota;
  assert.equal((await pide({ accion: 'entrega_nota', n: 15, opcion: 'Q', texto: 'x' })).status, 400);
  await pide({ accion: 'entrega_notas_hechas', n: 15, hechas: [{ id: a.id, respuesta: 'otro cuadro' }, { id: b.id, respuesta: 'dos palabras' }] });
  const notas = (await pide({ accion: 'entrega', n: 15 })).j.notas;
  assert.deepEqual(notas.map(x => [x.estado, x.respuesta]), [['hecha', 'otro cuadro'], ['hecha', 'dos palabras']]);
});

test('entrega: publicado guarda los enlaces', async () => {
  const pide = await memoria();
  assert.equal((await pide({ accion: 'entrega_publicado', n: 15, enlaces: ['https://youtube.com/shorts/x'] })).status, 200);
  assert.deepEqual((await pide({ accion: 'entrega', n: 15 })).j.entrega.publicado.enlaces, ['https://youtube.com/shorts/x']);
  assert.equal((await pide({ accion: 'entrega_publicado', n: 15, enlaces: ['javascript:alert(1)'] })).status, 400);
});

test('entrega: solo un despertador o ayudante que conoce los trabajos nuevos (despertador-4 o más) los toma', async () => {
  const pide = await memoria();
  const mini = (await pide({ accion: 'crear', n: 15, tipo: 'hacer_miniaturas' })).j.trabajo;
  assert.equal((await pide({ accion: 'latido', version: 'despertador-2', trabajo: null })).j.trabajo, null, 'el de una sola fila no la toma');
  assert.equal((await pide({ accion: 'latido', version: 'despertador-3', trabajo: null, ligero: null })).j.ligero, null, 'un despertador de antes tampoco');
  const guion = (await pide({ accion: 'crear', n: 7, tipo: 'escribir_guion' })).j.trabajo;
  assert.equal((await pide({ accion: 'latido', version: 'despertador-3', trabajo: null, ligero: null })).j.ligero.id, guion.id, 'los guiones sí');
  assert.equal((await pide({ accion: 'latido', version: 'despertador-3', ayudante: true, ligero: null })).j.ligero, null, 'un ayudante viejo no la toma');
  assert.equal((await pide({ accion: 'latido', version: 'despertador-4', ayudante: true, ligero: null })).j.ligero.id, mini.id);
});

// ── Los títulos que sugiere Ultron se califican: solo salen los de calificación perfecta ──
test('escogeAlternativas: solo los de 6 de 6, sin repetir ni el original; si ninguno llega, los que superan al original', () => {
  const escogeVm = require('node:vm').runInContext('escogeAlternativas', worker().__ctx), escoge = (...x) => JSON.parse(JSON.stringify(escogeVm(...x)));
  const ev = (titulo, puntos) => ({ titulo, puntos, de: 6 });
  const r = escoge('Mi título', 3, [ev('A', 6), ev('B', 3), ev('a', 6), ev('C', 6), ev('Mi título', 6), ev('D', 6), ev('E', 5)]);
  assert.deepEqual(r.lista.map(x => x.titulo), ['A', 'C', 'D']);
  assert.equal(r.perfectas, true);
  const r2 = escoge('Mi título', 3, [ev('B', 3), ev('E', 5), ev('F', 4), ev('G', 2)]);
  assert.deepEqual(r2.lista.map(x => [x.titulo, x.puntos]), [['E', 5], ['F', 4]]);
  assert.equal(r2.perfectas, false);
  assert.deepEqual(escoge('Mi título', 6, [ev('B', 5)]).lista, [], 'si el tuyo ya es perfecto, solo se sugieren otros perfectos');
});

// ── Rivales: «¿Cómo lo hago mejor?» ──
test('leeConsejo: aparato, por qué pega, tu ángulo y un gancho, sin cifras inventadas en el gancho', () => {
  const leeVm = require('node:vm').runInContext('leeConsejo', worker().__ctx), lee = (...x) => JSON.parse(JSON.stringify(leeVm(...x)));
  const r = lee('Va: ' + JSON.stringify({ aparato: 'el bolígrafo', por_que: 'Todos tienen uno y nadie sabe para qué es el hoyito.', angulo: 'Ábrelo en 3D y sigue el aire.', gancho: 'Tu bolígrafo tiene un hoyito que te salva la vida.', titulo: '¿Cómo sabe tu bolígrafo…?' }));
  assert.deepEqual(r, { aparato: 'el bolígrafo', por_que: 'Todos tienen uno y nadie sabe para qué es el hoyito.', angulo: 'Ábrelo en 3D y sigue el aire.', gancho: 'Tu bolígrafo tiene un hoyito que te salva la vida.' });
  assert.equal(lee(JSON.stringify({ aparato: 'x', por_que: 'y', angulo: 'z', gancho: 'Muere 1 de cada 3 personas.' })).gancho, null, 'un gancho con cifras no entra');
  assert.equal(leeVm('no es json'), null);
  assert.equal(leeVm(JSON.stringify({ aparato: '' })), null);
});

test('guion_notas_hechas marca hechas solo las notas pendientes de esa tarjeta', async () => {
  const pide = await memoria();
  await pide({ accion: 'guion_subir', n: 40, archivo: 'x.md', huella: 'aaaaaaaaaaaa', datos: datosGuion });
  await pide({ accion: 'guion_nota', n: 40, version: 1, frase: 'p1f1', texto: 'cámbiala' });
  const id = (await pide({ accion: 'guion', n: 40 })).j.notas[0].id;
  assert.equal((await pide({ accion: 'guion_notas_hechas', n: 40, ids: [id] })).status, 200);
  assert.equal((await pide({ accion: 'guion', n: 40 })).j.notas[0].estado, 'hecha');
  assert.equal((await pide({ accion: 'guion_notas_hechas', n: 40, ids: 'mal' })).status, 400);
});

test('cancelar: en fila se cancela al instante; corriendo queda «cancelando», el latido lo pide y su fin lo deja cancelado sin aviso', async () => {
  const pide = await memoria();
  const a = (await pide({ accion: 'crear', n: 5, tipo: 'render_final' })).j.trabajo;
  const b = (await pide({ accion: 'crear', n: 6, tipo: 'subir_borrador' })).j.trabajo;
  assert.equal((await pide({ accion: 'cancelar', id: b.id })).j.trabajo.estado, 'cancelado');   // estaba en fila
  const l1 = await pide({ accion: 'latido', version: 'despertador-5', trabajo: null });
  assert.equal(l1.j.trabajo.id, a.id, 'el cancelado ya no se toma');
  assert.equal((await pide({ accion: 'cancelar', id: a.id })).j.trabajo.estado, 'cancelando');
  const l2 = await pide({ accion: 'latido', version: 'despertador-5', trabajo: a.id });
  assert.deepEqual(JSON.parse(JSON.stringify(l2.j.cancelar)), [a.id]);
  const fin = await pide({ accion: 'fin', id: a.id, estado: 'error', mensaje: 'Lo cancelaste.' });
  assert.equal(fin.j.aviso, null);
  const t = (await pide({ accion: 'estado' })).j.trabajos.find(x => x.id === a.id);
  assert.equal(t.estado, 'cancelado'); assert.equal(t.mensaje, 'Lo cancelaste.');
  assert.equal((await pide({ accion: 'cancelar', id: a.id })).status, 409, 'ya terminó');
  assert.equal((await pide({ accion: 'cancelar', id: 'no-existe' })).status, 404);
});
test('corregir_guion y cuadros_escenas son trabajos válidos; corregir_guion va en la fila ligera', async () => {
  const pide = await memoria();
  assert.equal((await pide({ accion: 'crear', n: 27, tipo: 'corregir_guion' })).j.trabajo.tipo, 'corregir_guion');
  assert.equal((await pide({ accion: 'crear', n: 27, tipo: 'cuadros_escenas' })).j.trabajo.tipo, 'cuadros_escenas');
  const l = await pide({ accion: 'latido', version: 'despertador-5', trabajo: null, ligero: null });
  assert.equal(l.j.ligero.tipo, 'corregir_guion'); assert.equal(l.j.trabajo.tipo, 'cuadros_escenas');
});

test('audio_ingles es un trabajo válido de la fila ligera', async () => {
  const pide = await memoria();
  assert.equal((await pide({ accion: 'crear', n: 27, tipo: 'audio_ingles' })).j.trabajo.tipo, 'audio_ingles');
  assert.equal((await pide({ accion: 'latido', version: 'despertador-5', trabajo: null, ligero: null })).j.ligero.tipo, 'audio_ingles');
});

// ── Render final «esta noche» (18-dic-2026): de 10 p.m. a 6 a.m. del Pacífico y después de lo demás de la fila pesada ──
const conReloj = async (iso, f) => { const real = Date.now; Date.now = () => Date.parse(iso); try { return await f(); } finally { Date.now = real; } };
test('esDeNoche va de 10 p.m. a 6 a.m. en hora del Pacífico, también en verano', async () => {
  const { esDeNoche } = await import('../ultron-worker/src/hub.js'), es = iso => esDeNoche(Date.parse(iso));
  assert.deepEqual(['2026-12-18T21:59:00-08:00', '2026-12-18T22:00:00-08:00', '2026-12-19T00:30:00-08:00', '2026-12-19T05:59:00-08:00', '2026-12-19T06:00:00-08:00', '2026-12-19T15:00:00-08:00'].map(es), [false, true, true, true, false, false]);
  assert.deepEqual(['2027-07-01T22:00:00-07:00', '2027-07-01T21:30:00-07:00'].map(es), [true, false]);
});
test('el render de noche no se toma de día; de noche va después del borrador que llegó más tarde', async () => {
  const pide = await memoria(), late = trabajo => pide({ accion: 'latido', version: 'despertador-6', trabajo, ligero: null }).then(r => r.j.trabajo);
  const { final, borrador } = await conReloj('2026-12-18T15:00:00-08:00', async () => {
    const final = (await pide({ accion: 'crear', n: 45, tipo: 'render_final', datos: { nombre: 'El elevador', noche: true } })).j.trabajo;
    assert.equal(await late(null), null, 'de día espera');
    return { final };
  }).then(async x => ({ ...x, borrador: await conReloj('2026-12-18T21:50:00-08:00', async () => (await pide({ accion: 'crear', n: 50, tipo: 'corregir_borrador' })).j.trabajo) }));
  await conReloj('2026-12-18T22:01:00-08:00', async () => {
    assert.equal((await late(null)).id, borrador.id, 'primero la corrección');
    await pide({ accion: 'fin', id: borrador.id, estado: 'hecho', mensaje: 'listo' });
    assert.equal((await late(null)).id, final.id);
  });
  await conReloj('2026-12-19T07:30:00-08:00', async () => {
    assert.equal(await late(final.id), null);
    const f = await pide({ accion: 'fin', id: final.id, estado: 'hecho', mensaje: 'listo' });
    assert.equal(f.status, 200, 'si amanece, el que ya empezó termina igual');
  });
});
test('«Empezar ahora» adelanta el render que esperaba la noche sin duplicarlo; uno normal corre de día', async () => {
  const pide = await memoria(), late = () => pide({ accion: 'latido', version: 'despertador-6', trabajo: null, ligero: null }).then(r => r.j.trabajo);
  await conReloj('2026-12-18T15:00:00-08:00', async () => {
    const a = (await pide({ accion: 'crear', n: 45, tipo: 'render_final', datos: { nombre: 'El elevador', noche: true } })).j.trabajo;
    const b = (await pide({ accion: 'crear', n: 45, tipo: 'render_final', datos: { nombre: 'El elevador', noche: true } })).j.trabajo;
    assert.equal(b.id, a.id); assert.equal(await late(), null);
    const c = (await pide({ accion: 'crear', n: 45, tipo: 'render_final', datos: { nombre: 'El elevador' } })).j.trabajo;
    assert.equal(c.id, a.id); assert.equal(c.datos.noche, false);
    assert.equal((await late()).id, a.id);
  });
});

test('aplazar: las miniaturas regresan a la fila, no estorban a los guiones y salen al acabar el render', async () => {
  const pide = await memoria(), late = (trabajo, extra = {}) => pide({ accion: 'latido', version: 'despertador-7', trabajo, ligero: null, ...extra }).then(r => r.j);
  const render = (await pide({ accion: 'crear', n: 1, tipo: 'render_final' })).j.trabajo;
  const mini = (await pide({ accion: 'crear', n: 1, tipo: 'hacer_miniaturas' })).j.trabajo;
  const guion = (await pide({ accion: 'crear', n: 2, tipo: 'escribir_guion' })).j.trabajo;
  assert.equal((await late(null)).ligero.id, mini.id);
  const a = await pide({ accion: 'aplazar', id: mini.id, mensaje: 'Espera al render' });
  assert.equal(a.status, 200); assert.equal(a.j.aviso, undefined);
  const e = (await pide({ accion: 'estado' })).j, enFila = e.trabajos.find(t => t.id === mini.id);
  assert.equal(enFila.estado, 'pendiente'); assert.equal(enFila.mensaje, 'Espera al render'); assert.equal(e.latido.ligero, null);
  const l = await late(render.id, { aplaza: true });
  assert.equal(l.ligero.id, guion.id); assert.deepEqual(l.avisos, []);
  await pide({ accion: 'fin', id: guion.id, estado: 'hecho', mensaje: 'x' });
  assert.equal((await late(render.id, { aplaza: true })).ligero, null);
  await pide({ accion: 'fin', id: render.id, estado: 'hecho', mensaje: 'x' });
  assert.equal((await late(null)).ligero.id, mini.id);
});
test('aplazar uno que cancelaste lo deja cancelado; uno que no corre, 404', async () => {
  const pide = await memoria(), mini = (await pide({ accion: 'crear', n: 1, tipo: 'hacer_miniaturas' })).j.trabajo;
  assert.equal((await pide({ accion: 'aplazar', id: mini.id })).status, 404);
  await pide({ accion: 'latido', version: 'despertador-7', trabajo: null, ligero: null });
  await pide({ accion: 'cancelar', id: mini.id });
  await pide({ accion: 'aplazar', id: mini.id });
  assert.equal((await pide({ accion: 'estado' })).j.trabajos.find(t => t.id === mini.id).estado, 'cancelado');
});
