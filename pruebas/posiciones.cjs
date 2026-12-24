// node --test pruebas/posiciones.cjs — la tabla de posiciones en las cuatro redes (rivales de Facebook y TikTok, y el lugar del canal)
const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const c = require('../nicho_comun.js');

test('aNumero entiende como escribe cada red', () => {
  assert.equal(c.aNumero('7,7 mil'), 7700); assert.equal(c.aNumero('70 mil'), 70000);
  assert.equal(c.aNumero('168 mil seguidores'), 168000); assert.equal(c.aNumero('1,2 mill.'), 1200000);
  assert.equal(c.aNumero('7.7K'), 7700); assert.equal(c.aNumero('3.3M'), 3300000);
  assert.equal(c.aNumero('12,345'), 12345); assert.equal(c.aNumero('983'), 983);
  assert.equal(c.aNumero(''), null); assert.equal(c.aNumero('Reels'), null);
});
test('normal pide 5 videos', () => {
  assert.equal(c.normal([10, 20, 30, 40]), null); assert.equal(c.normal([10, 20, 30, 40, 50]), 30);
  assert.equal(c.normal([10, null, 20, 30, 40, 50, 60]), 35);
});
test('parecido no confunde cuentas', () => {
  assert.ok(c.parecido('Construyelo Wey', 'construyelowey')); assert.ok(c.parecido('Desarmado', 'Desarmado YouTube'));
  assert.ok(!c.parecido('Con Razón', 'Corazón de melón')); assert.ok(!c.parecido('Tele', 'Televisa'));
});
test('une conserva lo anterior si la lectura llegó vacía', () => {
  const r = c.une({ cuentas: [{ u: 'a', seguidores: 5, normal: 9 }] }, [{ u: 'a', error: 'frenado' }, { u: 'b', seguidores: 1, normal: null }], 'u');
  assert.deepEqual(r.find(x => x.u === 'a').normal, 9); assert.equal(r.length, 2);
});
test('leeLista lee el usuario, el idioma y las marcas', () => {
  const f = path.join(os.tmpdir(), 'lista-posiciones-' + process.pid + '.txt');
  fs.writeFileSync(f, '# título\n\nx.y-z_1   # [en] [revisar] nota\natomic   # [yo]\nsolo\n');
  try {
    assert.deepEqual(c.leeLista(f), [
      { u: 'x.y-z_1', idioma: 'en', yo: false, revisar: true, nota: 'nota' },
      { u: 'atomic', idioma: 'es', yo: true, revisar: false, nota: '' },
      { u: 'solo', idioma: 'es', yo: false, revisar: false, nota: '' }]);
    assert.deepEqual(c.leeLista(f + '.no-existe'), []);
  } finally { fs.unlinkSync(f); }
});

test('candidatos: los nombres de usuario que se prueban para hallar la cuenta de un canal', () => {
  assert.deepEqual(c.candidatos('@ConstruyeloWey', 'Construyelo Wey', ['construyelowey']), ['construyelowey']);
  assert.deepEqual(c.candidatos('@desarmado3d', 'Desarmado', ['desarmadoyoutube']), ['desarmadoyoutube', 'desarmado3d', 'desarmado']);
  assert.deepEqual(c.candidatos('', '¿Por Qué Funciona?', []), ['porquefunciona']);
  assert.deepEqual(c.candidatos('@ab', 'Ab', []), []);
});
test('Facebook: nombre y seguidores salen del texto de la página', () => {
  const f = require('../nicho_facebook.js');
  assert.deepEqual(f.deTexto('Iniciar sesión ¿Olvidaste la cuenta? Construyelo Wey 168 mil seguidores • 2 seguidos Más Publicaciones'), { nombre: 'Construyelo Wey', seguidores: 168000 });
  assert.deepEqual(f.deTexto('Log In Forgot Account? Desarmado 1.2M followers • 3 following'), { nombre: 'Desarmado', seguidores: 1200000 });
  assert.deepEqual(f.deTexto('Iniciar sesión ¿Olvidaste la cuenta? ¿Por Qué Funciona? 18 mil seguidores'), { nombre: '¿Por Qué Funciona?', seguidores: 18000 });
  assert.deepEqual(f.deTexto('Log In Forgot Account? Stupy Doo 12K likes • 15K followers'), { nombre: 'Stupy Doo', seguidores: 15000 });
  assert.deepEqual(f.deTexto('Iniciar sesión ¿Olvidaste la cuenta? Esta página no está disponible'), { nombre: null, seguidores: null });
});
test('Facebook: una página leída se vuelve una cuenta con su normal y sus reels con «veces»', () => {
  const f = require('../nicho_facebook.js');
  const leida = { u: 'rival', nombre: 'Rival', seguidores: 900, reels: [100, 200, 300, 400, 500, 3000].map((v, i) => ({ id: 'r' + i, vistas: v })) };
  const r = f.aCuenta(leida, { idioma: 'es', yo: false, revisar: false }, '2026-12-22T00:00:00.000Z');
  assert.deepEqual(r.cuenta, { u: 'rival', nombre: 'Rival', idioma: 'es', seguidores: 900, normal: 350, reels: 6, leido: '2026-12-22T00:00:00.000Z', leido_vistas: '2026-12-22T00:00:00.000Z' });
  assert.deepEqual(r.reels[5], { cuenta: 'rival', id: 'r5', enlace: 'https://www.facebook.com/reel/r5/', vistas: 3000, veces: 8.6 });
  const pocos = f.aCuenta({ u: 'nueva', nombre: 'Nueva', seguidores: 5, reels: [{ id: 'a', vistas: 10 }] }, { idioma: 'en', yo: false, revisar: true }, 'x');
  assert.equal(pocos.cuenta.normal, null); assert.equal(pocos.cuenta.revisar, true); assert.equal(pocos.cuenta.idioma, 'en'); assert.equal(pocos.reels[0].veces, null);
});

test('junta: pone las marcas de la lista, quita lo que ya no está en ella y conserva los videos de la cuenta que no se pudo leer', () => {
  const antes = { cuentas: [{ u: 'a', nombre: 'A', idioma: 'es', seguidores: 5, normal: 9, revisar: true }, { u: 'fuera', nombre: 'F', seguidores: 1, normal: 1 }], reels: [{ cuenta: 'a', id: 'viejo', veces: 2 }, { cuenta: 'b', id: 'viejo-b', veces: 1 }, { cuenta: 'fuera', id: 'x', veces: 1 }] };
  const lectura = { nuevas: [{ u: 'a', error: 'frenado' }, { u: 'b', nombre: 'B', seguidores: 7, normal: 3 }], items: [{ cuenta: 'b', id: 'nuevo-b', veces: 5 }], errores: ['a: frenado'] };
  const lista = [{ u: 'a', idioma: 'en', yo: false, revisar: false }, { u: 'b', idioma: 'es', yo: true, revisar: false }];
  const r = c.junta(antes, lectura, lista, 'reels');
  assert.deepEqual(r.cuentas, [{ u: 'a', nombre: 'A', idioma: 'en', seguidores: 5, normal: 9, error: 'frenado', fallas: 1 }, { u: 'b', nombre: 'B', idioma: 'es', yo: true, seguidores: 7, normal: 3 }]);
  assert.deepEqual(r.reels.map(x => x.id), ['nuevo-b', 'viejo']); assert.deepEqual(r.errores, ['a: frenado']); assert.ok(r.leido);
});
test('descubreCuentas: prueba candidatos, marca las dudosas, recuerda lo probado y respeta el máximo', async () => {
  const paginas = { construyelowey: { existe: true, nombre: 'Construyelo Wey', seguidores: 10, n: 8 }, desarmado: { existe: true, nombre: 'Otra cosa', seguidores: 3, n: 4 } };
  const abiertas = [], lee = async u => { abiertas.push(u); return paginas[u] || { existe: false }; };
  const canales = [{ id: 'A', titulo: 'Construyelo Wey', customUrl: '@construyelowey', idioma: 'es' }, { id: 'B', titulo: 'Desarmado', customUrl: '@desarmado3d', idioma: 'en' }, { id: 'C', titulo: 'Nadie Aquí', customUrl: '@nadieaqui', idioma: 'es' }];
  const memoria = {}, base = { canales, lee, memoria, extraDe: () => [], maximo: 3, pausaMs: 0, minimo: 5 };
  const r = await c.descubreCuentas({ ...base, enLista: new Set() });
  assert.deepEqual(abiertas, ['construyelowey', 'desarmado3d', 'desarmado']);
  assert.deepEqual(r.halladas[0], { u: 'construyelowey', idioma: 'es', revisar: false, titulo: 'Construyelo Wey', nombre: 'Construyelo Wey', seguidores: 10, n: 8 });
  assert.equal(r.halladas.length, 2); assert.equal(r.halladas[1].revisar, true); assert.equal(r.halladas[1].idioma, 'en');
  assert.equal(memoria.A.listo, true); assert.equal(memoria.B.dudosa, 'desarmado'); assert.equal(memoria.B.hallada, null); assert.equal(memoria.B.listo, true); assert.ok(!(memoria.C || {}).listo); assert.equal(r.faltan, 1);
  const r2 = await c.descubreCuentas({ ...base, enLista: new Set(['construyelowey', 'desarmado']) });
  assert.deepEqual(abiertas.slice(3), ['nadieaqui']); assert.equal(r2.faltan, 0); assert.equal(r2.halladas.length, 0);
});
test('descubreCuentas: si la red frena, para y no da por probado ese nombre', async () => {
  const memoria = {}, abiertas = [];
  const r = await c.descubreCuentas({ canales: [{ id: 'A', titulo: 'Canal Uno', customUrl: '@canaluno', idioma: 'es' }, { id: 'B', titulo: 'Canal Dos', customUrl: '@canaldos', idioma: 'es' }],
    lee: async u => { abiertas.push(u); return { frenado: true }; }, enLista: new Set(), memoria, extraDe: () => [], maximo: 9, pausaMs: 0, minimo: 5 });
  assert.deepEqual(abiertas, ['canaluno']); assert.deepEqual(memoria.A.probados, []); assert.equal(r.faltan, 2); assert.match(r.errores[0], /FRENADO/);
});
test('normalVigente: lo normal leído hace más de 14 días ya no cuenta', () => {
  const ahora = Date.parse('2026-12-22T12:00:00Z');
  assert.equal(c.normalVigente({ normal: 50, leido_vistas: '2026-12-10' }, ahora), 50);
  assert.equal(c.normalVigente({ normal: 50, leido_vistas: '2026-12-01' }, ahora), null);
  assert.equal(c.normalVigente({ normal: 50 }, ahora), 50); assert.equal(c.normalVigente({ normal: null, leido_vistas: '2026-12-22' }, ahora), null);
});
test('TikTok: lo normal sale de una lectura, sin los fijados', () => {
  const t = require('../nicho_tiktok.js');
  const v = [100, 200, 300, 400, 500].map((x, i) => ({ id: 'v' + i, vistas: x, fijado: false, titulo: 't' }));
  const r = t.deLectura({ cuenta: 'rival', nombre: 'Rival', seguidores: 10, videos: [{ id: 'f', vistas: 9e6, fijado: true }, ...v] }, '2026-12-22');
  assert.equal(r.cuenta.normal, 300); assert.equal(r.cuenta.leido_vistas, '2026-12-22'); assert.equal(r.cuenta.u, 'rival');
  assert.equal(r.videos.find(x => x.id === 'v4').veces, 1.7); assert.ok(!r.videos.some(x => x.id === 'f'));
  assert.equal(t.deLectura({ u: '@Otra.Cuenta', cuenta: 'Nombre Bonito', videos: [] }, 'x').cuenta.u, 'otra.cuenta');
});
test('TikTok: guardar una lectura pone lo normal sin perder los seguidores ya medidos ni los videos ya guardados', () => {
  const t = require('../nicho_tiktok.js');
  const antes = { cuentas: [{ u: 'rival', nombre: 'Rival', idioma: 'es', seguidores: 999, me_gusta: 5, videos: 40, normal: null, leido: 'ayer' }, { u: 'otra', nombre: 'Otra', seguidores: 1, normal: 7, leido_vistas: '2026-12-01' }], videos: [{ cuenta: 'otra', id: 'o1', veces: 1 }, { cuenta: 'rival', id: 'viejo', veces: 1 }] };
  const v = [100, 200, 300, 400, 500].map((x, i) => ({ id: 'v' + i, vistas: x, fijado: false, titulo: 't' }));
  const r = t.conLecturas(antes, [{ u: 'rival', seguidores: null, videos: v }, { u: 'desconocida', videos: v }], '2026-12-22');
  const rival = r.cuentas.find(x => x.u === 'rival');
  assert.equal(rival.normal, 300); assert.equal(rival.seguidores, 999); assert.equal(rival.leido_vistas, '2026-12-22'); assert.equal(rival.leido, 'ayer');
  assert.equal(r.cuentas.find(x => x.u === 'otra').normal, 7); assert.ok(!r.cuentas.some(x => x.u === 'desconocida'));
  assert.deepEqual(r.videos.map(x => x.id).sort(), ['o1', 'v0', 'v1', 'v2', 'v3', 'v4', 'viejo']); assert.deepEqual(r.sin_lista, ['desconocida']);
  assert.equal(r.videos.find(x => x.id === 'v4').veces, 1.7); assert.equal(r.videos.find(x => x.id === 'viejo').veces, 1);
  const otra = t.conLecturas(r, [{ u: 'rival', seguidores: 1200, videos: [] }], '2026-12-23');
  assert.equal(otra.cuentas.find(x => x.u === 'rival').seguidores, 1200); assert.equal(otra.cuentas.find(x => x.u === 'rival').normal, 300); assert.equal(otra.cuentas.find(x => x.u === 'rival').leido_vistas, '2026-12-22');
});

test('recorre: lee la lista con tope, para si la red frena o si salen 3 vacías seguidas, y entrega lo leído', async () => {
  const lista = ['a', 'b', 'c', 'd', 'e', 'f'].map(u => ({ u })), bien = async u => ({ existe: true, nombre: u.toUpperCase() });
  let r = await c.recorre({ lista, lee: bien, maximo: 4, pausaMs: 0, red: 'Facebook' });
  assert.deepEqual(r.leidas.map(x => x.c.u), ['a', 'b', 'c', 'd']); assert.equal(r.leidas[0].l.nombre, 'A'); assert.match(r.errores[0], /quedaron 2/);
  r = await c.recorre({ lista, lee: async u => u === 'c' ? { frenado: true } : bien(u), maximo: 40, pausaMs: 0, red: 'Facebook' });
  assert.deepEqual(r.leidas.map(x => x.c.u), ['a', 'b']); assert.match(r.errores[0], /FRENADO/); assert.deepEqual(r.vacias, []);
  r = await c.recorre({ lista, lee: async u => u === 'a' ? bien(u) : { existe: false }, maximo: 40, pausaMs: 0, red: 'Facebook' });
  assert.deepEqual(r.leidas.map(x => x.c.u), ['a']); assert.deepEqual(r.vacias.map(x => x.u), ['b', 'c', 'd']); assert.match(r.errores.at(-1), /FRENADO/);
  assert.equal(r.vacias[0].error, 'la página no salió');
});

test('TikTok: la fecha de un video sale de su número, y los de menos de 3 días no cuentan para lo normal', () => {
  const t = require('../nicho_tiktok.js'), id = s => String(BigInt(Math.floor(Date.parse(s) / 1000)) << 32n);
  assert.equal(t.fechaDeId(id('2026-12-01T10:00:00Z')), '2026-12-01T10:00:00.000Z'); assert.equal(t.fechaDeId('v0'), null); assert.equal(t.fechaDeId('123'), null);
  const viejos = [100, 200, 300, 400, 500].map((x, i) => ({ id: id('2026-12-0' + (i + 1) + 'T10:00:00Z'), vistas: x, fijado: false, titulo: 't' }));
  const r = t.deLectura({ u: 'rival', videos: [{ id: id('2026-12-21T10:00:00Z'), vistas: 5, fijado: false }, ...viejos] }, '2026-12-22T12:00:00.000Z');
  assert.equal(r.cuenta.normal, 300); assert.equal(r.videos.length, 6); assert.equal(r.videos[0].publicado, '2026-12-21T10:00:00.000Z'); assert.equal(r.videos[0].veces, 0);
});
test('posiciones: lugar por vistas por video, sin inglés, sin dudosas, sin las que no tienen normal', () => {
  const p = require('../posiciones.js');
  const r = p.lugarEn({ nombre: 'Yo', seguidores: 50, normal: 300 }, [
    { nombre: 'A', seguidores: 900, normal: 1000 }, { nombre: 'B', seguidores: 10, normal: 100 },
    { nombre: 'Inglés', idioma: 'en', seguidores: 1, normal: 9999 }, { nombre: 'Dudosa', revisar: true, seguidores: 1, normal: 9999 },
    { nombre: 'Nueva', seguidores: 5, normal: null }, { nombre: 'Yo misma', yo: true, seguidores: 50, normal: 99999 }]);
  assert.equal(r.lugar, 2); assert.equal(r.de, 3); assert.equal(r.lugar_seguidores, 2); assert.equal(r.de_seguidores, 4); assert.equal(r.siguiente.nombre, 'A');
  assert.equal(r.veces_para_el_primero, 3.3); assert.equal(r.veces_para_el_siguiente, 3.3); assert.deepEqual(r.sin_dato, ['Nueva']); assert.equal(r.aparte.length, 1);
  assert.deepEqual(r.tabla.map(x => x.nombre), ['A', 'Yo', 'B']); assert.equal(r.tabla[1].yo, true); assert.deepEqual(r.tabla.map(x => x.lugar), [1, 2, 3]);
  assert.deepEqual(r.arriba, r.tabla);
});
test('posiciones: sin número propio no hay lugar', () => {
  const r = require('../posiciones.js').lugarEn({ nombre: 'Yo', seguidores: 50, normal: null }, [{ nombre: 'A', seguidores: 9, normal: 10 }]);
  assert.equal(r.lugar, null); assert.equal(r.de, 1); assert.equal(r.siguiente, null); assert.equal(r.veces_para_el_primero, null); assert.equal(r.lugar_seguidores, 1);
});
test('posiciones: en primer lugar no hay nadie arriba', () => {
  const r = require('../posiciones.js').lugarEn({ nombre: 'Yo', seguidores: null, normal: 500 }, [{ nombre: 'A', seguidores: 9, normal: 10 }]);
  assert.equal(r.lugar, 1); assert.equal(r.siguiente, null); assert.equal(r.veces_para_el_primero, 1); assert.equal(r.veces_para_el_siguiente, null); assert.equal(r.lugar_seguidores, null);
});
test('posiciones: lo normal propio sale de los videos de 3 días o más, los últimos 30', () => {
  const p = require('../posiciones.js'), ahora = Date.parse('2026-12-22T12:00:00Z'), dia = n => new Date(ahora - n * 864e5).toISOString();
  const videos = [{ publicado: dia(1), vistas: 9e6 }, ...[10, 20, 30, 40, 50].map((v, i) => ({ publicado: dia(4 + i), vistas: v }))];
  assert.equal(p.normalPropio(videos, ahora), 30); assert.equal(p.normalPropio(videos.slice(0, 5), ahora), null); assert.equal(p.normalPropio(undefined, ahora), null);
  const muchos = Array.from({ length: 40 }, (_, i) => ({ publicado: dia(4 + i), vistas: i < 30 ? 100 : 5 }));
  assert.equal(p.normalPropio(muchos.reverse(), ahora), 100);
});
test('posiciones: el idioma de una cuenta sale de su marca o del canal de YouTube que se llama igual', () => {
  const p = require('../posiciones.js'), canales = [{ nombre: '8BitEngineering', idioma: 'en' }, { nombre: 'Desarmado', idioma: 'es' }];
  assert.equal(p.idiomaDe({ u: '8bitengineering', nombre: '8Bit Engineering' }, undefined, canales), 'en');
  assert.equal(p.idiomaDe({ u: 'desarmadoyoutube', nombre: 'Desarmado' }, { idioma: 'es' }, canales), 'es');
  assert.equal(p.idiomaDe({ u: 'x', nombre: 'Desarmado' }, { idioma: 'en' }, canales), 'en'); assert.equal(p.idiomaDe({ u: 'sola', nombre: 'Sola' }, undefined, canales), 'es');
});
test('posiciones: los ganadores son los videos de 5 veces lo normal para arriba, de cuentas confirmadas', () => {
  const p = require('../posiciones.js'), cuentas = [{ u: 'a', nombre: 'A', normal: 100 }, { u: 'd', nombre: 'D', normal: 100, revisar: true }, { u: 'e', nombre: 'E', idioma: 'en', normal: 10 }];
  const items = [{ cuenta: 'a', id: '1', vistas: 900, veces: 9, enlace: 'x' }, { cuenta: 'a', id: '2', vistas: 400, veces: 4 }, { cuenta: 'd', id: '3', vistas: 9000, veces: 90 }, { cuenta: 'e', id: '4', titulo: 'T', vistas: 700, veces: 70 }, { cuenta: 'fuera', id: '5', veces: 50 }];
  assert.deepEqual(p.ganadoresDe('facebook', items, cuentas, 5), [
    { red: 'facebook', cuenta: 'E', idioma: 'en', titulo: 'T', enlace: null, vistas: 700, veces: 70 }, { red: 'facebook', cuenta: 'A', idioma: 'es', titulo: null, enlace: 'x', vistas: 900, veces: 9 }]);
  assert.equal(p.ganadoresDe('facebook', items, cuentas, 1).length, 1);
  const viejo = [{ cuenta: 'a', id: '9', vistas: 900, veces: 9, publicado: '2026-10-01T00:00:00Z' }, { cuenta: 'a', id: '8', vistas: 800, veces: 8, publicado: '2026-12-20T00:00:00Z' }];
  assert.deepEqual(p.ganadoresDe('tiktok', viejo, cuentas, 5, Date.parse('2026-11-22T00:00:00Z')).map(x => x.vistas), [800]);
});
test('posiciones: el resumen dice el lugar, a quién hay que pasar y lo que falta medir', () => {
  const p = require('../posiciones.js'), red = p.lugarEn({ nombre: 'Atomic Castle', seguidores: 50, normal: 300 }, [{ nombre: 'A', seguidores: 900, normal: 1000 }, { nombre: 'Nueva', seguidores: 5, normal: null }]);
  const t = p.enTexto({ leido: '2026-12-22T20:00:00.000Z', redes: { youtube: { ...red, leido_red: '2026-12-22T19:00:00.000Z' }, tiktok: { ...p.lugarEn({ nombre: 'Atomic Castle', seguidores: 5, normal: null }, []), leido_red: null } }, ganadores: [{ red: 'youtube', cuenta: 'A', idioma: 'es', titulo: 'Un video', enlace: 'https://x', vistas: 9000, veces: 9 }] });
  assert.match(t, /## YouTube/); assert.match(t, /lugar 2 de 2/); assert.match(t, /\| 1 \| A \| 1,000 \| 900 \|/); assert.match(t, /\*\*Atomic Castle\*\*/); assert.match(t, /3\.3 veces/);
  assert.match(t, /Sin dato[^\n]*Nueva/); assert.match(t, /## TikTok[\s\S]*sin dato/i); assert.match(t, /Un video/); assert.ok(!/undefined|NaN|null/.test(t));
});
test('Facebook: la dirección de los reels de una página, con nombre de usuario o solo con número', () => {
  const f = require('../nicho_facebook.js');
  assert.equal(f.direccion('construyelowey'), 'https://www.facebook.com/construyelowey/reels/');
  assert.equal(f.direccion('104320402561274'), 'https://www.facebook.com/profile.php?id=104320402561274&sk=reels_tab');
  assert.equal(f.direccion('canal2024'), 'https://www.facebook.com/canal2024/reels/');
});
test('guardaBuscados: cada red guarda lo suyo sin borrar lo que otra red guardó mientras tanto', () => {
  const f = path.join(os.tmpdir(), 'buscados-' + process.pid + '.json');
  try {
    c.guardaBuscados(f, 'facebook', { A: { listo: true } });
    c.guardaBuscados(f, 'tiktok', { B: { listo: true } });
    c.guardaBuscados(f, 'facebook', { A: { listo: true }, C: { listo: false } });
    assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')), { facebook: { A: { listo: true }, C: { listo: false } }, tiktok: { B: { listo: true } } });
  } finally { try { fs.unlinkSync(f); } catch {} }
});
test('posiciones: el resumen dice cuántas vistas por video hacen falta para subir', () => {
  const p = require('../posiciones.js'), red = p.lugarEn({ nombre: 'Atomic Castle', seguidores: 50, normal: 26800 }, [{ nombre: 'Casi', seguidores: 900, normal: 27500 }, { nombre: 'Primero', seguidores: 9, normal: 604000 }]);
  const t = p.enTexto({ leido: '2026-12-22T20:00:00.000Z', redes: { youtube: { ...red, leido_red: '2026-12-22T19:00:00.000Z' } }, ganadores: [] });
  assert.match(t, /Para pasar a \*\*Casi\*\* \(el de arriba\) hay que sacar más de 27,500 vistas por video; hoy son 26,800\./);
  assert.match(t, /Para el primer lugar \(Primero\): 604,000 \(22\.5 veces lo de hoy\)\./); assert.ok(!/\b1 veces/.test(t));
});
test('TikTok: la lectura corta de Chrome (listas separadas por comas) se entiende igual que la larga', () => {
  const t = require('../nicho_tiktok.js');
  const corta = { u: 'rival', nombre: 'Rival', seguidores: 10, me_gusta: 99, ids: 'f,a,b,c,d,e', vistas: '9000000,100,200,300,400,', fijados: '1,0,0,0,0,0', titulos: { d: 'El que pegó' } };
  assert.deepEqual(t.deCorto(corta).videos, [{ id: 'f', vistas: 9000000, fijado: true, titulo: null }, { id: 'a', vistas: 100, fijado: false, titulo: null }, { id: 'b', vistas: 200, fijado: false, titulo: null },
    { id: 'c', vistas: 300, fijado: false, titulo: null }, { id: 'd', vistas: 400, fijado: false, titulo: 'El que pegó' }, { id: 'e', vistas: null, fijado: false, titulo: null }]);
  const larga = { u: 'x', videos: [{ id: '1', vistas: 5, fijado: false }] }; assert.equal(t.deCorto(larga), larga);
  assert.deepEqual(t.deCorto({ u: 'vacia', ids: '', vistas: '', fijados: '' }).videos, []);
  const r = t.deLectura({ ...corta, ids: 'f,a,b,c,d,e,g', vistas: '9000000,100,200,300,400,500,', fijados: '1,0,0,0,0,0,0' }, '2026-12-22');
  assert.equal(r.cuenta.normal, 300); assert.equal(r.videos.find(x => x.id === 'd').titulo, 'El que pegó'); assert.equal(r.videos.find(x => x.id === 'g').vistas, null);
});
test('descubreCuentas: un nombre de canal con saltos de línea no parte el renglón de la lista', async () => {
  const r = await c.descubreCuentas({ canales: [{ id: 'A', titulo: 'HealthPulse\n\n', customUrl: '@healthpulse', idioma: 'en' }], lee: async () => ({ existe: true, nombre: 'HEALTH\nPULSE', seguidores: 14, n: 5 }),
    enLista: new Set(), memoria: {}, extraDe: () => [], maximo: 5, pausaMs: 0 });
  assert.equal(r.halladas[0].titulo, 'HealthPulse'); assert.equal(r.halladas[0].nombre, 'HEALTH PULSE'); assert.equal(r.halladas[0].revisar, false);
});

const idDe = s => String(BigInt(Math.floor(Date.parse(s) / 1000)) << 32n);
const estadoEmbed = (u, info, videos, isError = false) => ({ source: { data: { ['/embed/@' + u]: { isError, userInfo: { uniqueId: u, ...info }, videoList: videos } } } });
test('TikTok: del recuadro público salen los seguidores, los me gusta y los últimos videos con sus vistas', () => {
  const t = require('../nicho_tiktok.js');
  const videos = [{ id: idDe('2026-12-01T00:00:00Z'), desc: 'Fijado  uno', playCount: 9000000 }, { id: idDe('2026-11-01T00:00:00Z'), desc: 'Fijado dos', playCount: 5000000 },
    { id: idDe('2026-12-20T00:00:00Z'), desc: 'El nuevo\ncon salto', playCount: 1954 }, { id: idDe('2026-12-10T00:00:00Z'), desc: 'Otro', playCount: 10600, privateItem: false }, { id: idDe('2026-12-09T00:00:00Z'), desc: 'Privado', playCount: 1, privateItem: true }];
  const r = t.deEmbed(estadoEmbed('StupyDoo', { nickname: 'Stupy Doo', followerCount: 397100, heartCount: 14700000, signature: 'Bio', code: 200 }, videos));
  assert.deepEqual({ ...r, videos: r.videos.length }, { existe: true, u: 'stupydoo', nombre: 'Stupy Doo', seguidores: 397100, me_gusta: 14700000, videos: 4 });
  assert.deepEqual(r.videos.map(v => v.fijado), [true, true, false, false]); assert.deepEqual(r.videos[2], { id: idDe('2026-12-20T00:00:00Z'), titulo: 'El nuevo con salto', vistas: 1954, fijado: false });
  assert.deepEqual(t.deEmbed(estadoEmbed('nadie', {}, [], true)), { existe: false }); assert.deepEqual(t.deEmbed(null), { existe: false }); assert.deepEqual(t.deEmbed({ source: {} }), { existe: false });
  assert.deepEqual(t.deEmbed(estadoEmbed('vacia', { nickname: 'Vacía', followerCount: 0, heartCount: 0, code: 200 }, [])), { existe: true, u: 'vacia', nombre: 'Vacía', seguidores: 0, me_gusta: 0, videos: [] });
});
test('TikTok: los videos se van juntando de una lectura a otra, y lo normal sale de los que se vieron con 3 días o más', () => {
  const t = require('../nicho_tiktok.js'), dia = d => '2026-12-' + String(d).padStart(2, '0') + 'T00:00:00.000Z';
  const v = (d, vistas, mas = {}) => ({ cuenta: 'a', id: idDe(dia(d)), vistas, visto: '2026-12-22T12:00:00.000Z', ...mas });
  const guardados = [v(10, 100, { visto: dia(15) }), v(11, 200, { visto: dia(15), titulo: 'Viejo' })], nuevos = [v(11, 250, { titulo: '' }), v(21, 5), v(10, null)];
  const juntos = t.mezclaVideos(guardados, nuevos);
  assert.deepEqual(juntos.map(x => x.vistas), [5, 250, 100]); assert.equal(juntos[1].titulo, 'Viejo'); assert.equal(juntos[1].visto, '2026-12-22T12:00:00.000Z');
  assert.equal(juntos[2].visto, dia(15)); assert.equal(t.mezclaVideos(guardados, nuevos, 2).length, 2);
  const cinco = [10, 11, 12, 13, 14].map(d => v(d, d * 10));
  assert.equal(t.normalDeVideos([...cinco, v(21, 9e6)]), 120); assert.equal(t.normalDeVideos(cinco.slice(1)), null);
  assert.equal(t.normalDeVideos([...cinco, v(1, 9e6, { fijado: true })]), 120);
  assert.equal(t.normalDeVideos(cinco.map((x, i) => ({ ...x, visto: dia(11 + i) }))), null);
  assert.equal(t.normalDeVideos(cinco.map(x => ({ ...x, visto: undefined }))), null);
});
test('TikTok: una cuenta que publica mucho junta su normal con los días', () => {
  const t = require('../nicho_tiktok.js'), antes = { cuentas: [{ u: 'a', nombre: 'a', seguidores: null, normal: null, leido_vistas: null }], videos: [] };
  const lectura = dias => ({ u: 'a', nombre: 'A', seguidores: 50, me_gusta: 9, videos: dias.map(d => ({ id: idDe('2026-12-' + d + 'T00:00:00Z'), titulo: 't', vistas: d * 100, fijado: false })) });
  const uno = t.conLecturas(antes, [lectura([22, 21, 20, 19, 18, 17])], '2026-12-22T12:00:00.000Z');
  assert.equal(uno.cuentas[0].normal, null); assert.equal(uno.cuentas[0].leido_vistas, null); assert.equal(uno.cuentas[0].seguidores, 50); assert.equal(uno.cuentas[0].nombre, 'A'); assert.equal(uno.videos.length, 6);
  const dos = t.conLecturas(uno, [lectura([24, 23, 22, 21, 20, 19])], '2026-12-24T12:00:00.000Z');
  assert.equal(dos.videos.length, 8); assert.equal(dos.cuentas[0].normal, 1900); assert.equal(dos.cuentas[0].leido_vistas, '2026-12-24T12:00:00.000Z');
  assert.equal(dos.videos.find(x => x.vistas === 2400).veces, 1.3); assert.equal(dos.videos.find(x => x.vistas === 1700).visto, '2026-12-22T12:00:00.000Z');
});
test('posiciones: un nombre con barra vertical o un título con salto de línea no rompen la tabla', () => {
  const p = require('../posiciones.js'), red = p.lugarEn({ nombre: 'Atomic Castle', seguidores: 50, normal: 300 }, [{ nombre: 'Con Razón | Aprendizaje', seguidores: 900, normal: 1000 }, { nombre: 'Sin | Número', seguidores: 5, normal: null }]);
  const t = p.enTexto({ leido: '2026-12-22T20:00:00.000Z', redes: { tiktok: { ...red, leido_red: '2026-12-22T19:00:00.000Z' } }, ganadores: [{ red: 'tiktok', cuenta: 'Con Razón | Aprendizaje', idioma: 'es', titulo: 'Uno\ncon salto', enlace: null, vistas: 9000, veces: 9 }] });
  for (const renglon of t.split('\n').filter(x => x.startsWith('| '))) assert.equal(renglon.split('|').length, 6, renglon);
  assert.match(t, /Para pasar a \*\*Con Razón · Aprendizaje\*\*/); assert.match(t, /Sin · Número/); assert.match(t, /TikTok · Con Razón · Aprendizaje: «Uno con salto»/);
});

// ---------- arreglos de la revisión final (22-dic-2026) ----------
test('orden de lectura: primero las nunca leídas y al final las que se leyeron o se intentaron hace menos', () => {
  const lista = ['muerta', 'vieja', 'nueva', 'reciente'].map(u => ({ u }));
  const antes = [{ u: 'muerta', leido: null, intento: '2026-12-22T10:00:00Z', fallas: 2 }, { u: 'vieja', leido: '2026-12-20T00:00:00Z' }, { u: 'reciente', leido: '2026-12-21T00:00:00Z', intento: '2026-12-19T00:00:00Z' }];
  assert.deepEqual(c.ordenDeLectura(lista, antes).map(x => x.u), ['nueva', 'vieja', 'reciente', 'muerta']);
  assert.deepEqual(c.ordenDeLectura(lista, null).map(x => x.u), ['muerta', 'vieja', 'nueva', 'reciente']);
});
test('la cuenta que no salió queda con la fecha del intento y cuántas corridas seguidas lleva sin salir', async () => {
  const r = await c.recorre({ lista: [{ u: 'a' }, { u: 'b' }], lee: async u => u === 'a' ? { existe: false } : { existe: true }, pausaMs: 0, red: 'TikTok', ahora: () => '2026-12-22T10:00:00.000Z' });
  assert.deepEqual(r.vacias, [{ u: 'a', nombre: 'a', error: 'la página no salió', intento: '2026-12-22T10:00:00.000Z' }]);
  const uno = c.une({ cuentas: [{ u: 'a', seguidores: 5, normal: 9, leido: 'x' }] }, r.vacias);
  assert.deepEqual(uno, [{ u: 'a', seguidores: 5, normal: 9, leido: 'x', intento: '2026-12-22T10:00:00.000Z', error: 'la página no salió', fallas: 1 }]);
  const dos = c.une({ cuentas: uno }, [{ ...r.vacias[0], intento: '2026-12-23T10:00:00.000Z' }]);
  assert.equal(dos[0].fallas, 2); assert.equal(dos[0].intento, '2026-12-23T10:00:00.000Z'); assert.equal(dos[0].normal, 9);
  assert.deepEqual(c.une({ cuentas: dos }, [{ u: 'a', seguidores: 6, normal: 10 }]), [{ u: 'a', seguidores: 6, normal: 10 }]);
  assert.equal(c.une({ cuentas: [] }, r.vacias)[0].fallas, 1);
  assert.equal(c.avisoDeCaidas([{ u: 'a', fallas: 3 }, { u: 'b', nombre: 'B', fallas: 4 }, { u: 'c', fallas: 2 }]), 'Llevan 3 corridas o más sin salir (puede que se hayan borrado o cambiado de nombre): a, b.');
  assert.equal(c.avisoDeCaidas([{ u: 'c', fallas: 2 }]), null); assert.equal(c.avisoDeCaidas(null), null);
});
test('TikTok: la cuenta que no salió se anota y la que volvió a salir se limpia', () => {
  const t = require('../nicho_tiktok.js');
  const cuentas = [{ u: 'a', normal: 5, fallas: 2, error: 'x', intento: 'ayer' }, { u: 'b', normal: 7 }, { u: 'c' }];
  t.conIntentos(cuentas, [{ u: 'b', error: 'la página no salió', intento: 'hoy' }, { u: 'no-esta', error: 'x', intento: 'hoy' }], ['a']);
  assert.deepEqual(cuentas, [{ u: 'a', normal: 5 }, { u: 'b', normal: 7, intento: 'hoy', error: 'la página no salió', fallas: 1 }, { u: 'c' }]);
});
test('Facebook: una página que sale sin seguidores ni reels no cuenta como leída', () => {
  const f = require('../nicho_facebook.js'), cabeza = 'Iniciar sesión ¿Olvidaste la cuenta? ', en = 'https://www.facebook.com/rival/reels/';
  assert.deepEqual(f.aLeida('rival', { final: en, h1: 'Rival', texto: cabeza + 'Rival 168 mil seguidores • 2 seguidos', reels: [{ id: '1', texto: '7,7 mil' }, { id: '1', texto: '7,7 mil' }, { id: null, texto: 'x' }] }),
    { u: 'rival', existe: true, nombre: 'Rival', seguidores: 168000, reels: [{ id: '1', vistas: 7700 }] });
  assert.deepEqual(f.aLeida('rival', { final: en, h1: 'Rival', texto: 'Rival', reels: [] }), { u: 'rival', error: 'la página salió sin seguidores ni reels' });
  assert.deepEqual(f.aLeida('nadie', { final: en, h1: '', texto: cabeza + 'Esta página no está disponible', reels: [] }), { u: 'nadie', existe: false });
  assert.deepEqual(f.aLeida('rival', { final: 'https://www.facebook.com/login/?next=x', h1: '', texto: '', reels: [] }), { u: 'rival', frenado: true });
  assert.equal(f.aCuenta({ u: 'r', nombre: 'R', seguidores: 1, reels: [1, 2, 3, 4, 5].map(v => ({ id: 'r' + v, vistas: v })) }, { idioma: 'es' }, 'HOY').cuenta.leido_vistas, 'HOY');
  assert.equal(f.aCuenta({ u: 'r', nombre: 'R', seguidores: 1, reels: [] }, { idioma: 'es' }, 'HOY').cuenta.leido_vistas, null);
});
test('junta: una lectura a medias no borra lo normal ni los reels que ya se tenían', () => {
  const antes = { cuentas: [{ u: 'a', nombre: 'A', idioma: 'es', seguidores: 5, normal: 9, reels: 10, leido: '2026-12-20', leido_vistas: '2026-12-20' }], reels: [{ cuenta: 'a', id: 'viejo', veces: 2 }] };
  const con = nueva => c.junta(antes, { nuevas: [{ u: 'a', nombre: 'A', leido: '2026-12-22', ...nueva }], items: [{ cuenta: 'a', id: 'nuevo', veces: null }], errores: [] }, [{ u: 'a', idioma: 'es' }], 'reels');
  const pocos = con({ seguidores: 7, normal: null, reels: 2, leido_vistas: null });
  assert.deepEqual(pocos.cuentas, [{ u: 'a', nombre: 'A', leido: '2026-12-22', seguidores: 7, normal: 9, reels: 10, leido_vistas: '2026-12-20', idioma: 'es' }]); assert.deepEqual(pocos.reels.map(x => x.id), ['viejo']);
  const nada = con({ seguidores: null, normal: null, reels: 2, leido_vistas: null });
  assert.deepEqual(nada.cuentas, [{ u: 'a', nombre: 'A', idioma: 'es', seguidores: 5, normal: 9, reels: 10, leido: '2026-12-20', leido_vistas: '2026-12-20', error: 'llegó sin seguidores ni lo normal', fallas: 1 }]); assert.deepEqual(nada.reels.map(x => x.id), ['viejo']);
  const bien = con({ seguidores: 8, normal: 12, reels: 10, leido_vistas: '2026-12-22' });
  assert.equal(bien.cuentas[0].normal, 12); assert.equal(bien.cuentas[0].leido_vistas, '2026-12-22'); assert.deepEqual(bien.reels.map(x => x.id), ['nuevo']);
});
test('TikTok: una lectura con videos sin vistas no renueva la fecha de lo normal, y los números escritos como texto se entienden', () => {
  const t = require('../nicho_tiktok.js');
  const viejos = [10, 11, 12, 13, 14].map(d => ({ cuenta: 'a', id: idDe('2026-12-' + d + 'T00:00:00Z'), vistas: d * 10, visto: '2026-12-20T00:00:00.000Z' }));
  const antes = { cuentas: [{ u: 'a', nombre: 'A', normal: 120, leido_vistas: '2026-12-20T00:00:00.000Z' }], videos: viejos };
  const r = t.conLecturas(antes, [{ u: 'a', videos: viejos.map(v => ({ id: v.id, vistas: null, fijado: false })) }], '2026-12-30T00:00:00.000Z');
  assert.equal(r.cuentas[0].leido_vistas, '2026-12-20T00:00:00.000Z'); assert.equal(r.cuentas[0].normal, 120);
  const e = t.deEmbed(estadoEmbed('a', { nickname: 'A', followerCount: '397100', heartCount: 5 }, [{ id: idDe('2026-12-20T00:00:00Z'), desc: 'x', playCount: '1954' }, { id: idDe('2026-12-19T00:00:00Z'), desc: 'y', playCount: 'muchas' }]));
  assert.equal(e.seguidores, 397100); assert.deepEqual(e.videos.map(v => v.vistas), [1954, null]);
  assert.deepEqual(t.revisada({ existe: true, u: 'a', videos: [{ id: '1', vistas: null }, { id: '2', vistas: null }] }, 'a'), { u: 'a', error: 'los videos vinieron sin vistas' });
  const buena = { existe: true, u: 'a', videos: [{ id: '1', vistas: 5 }, { id: '2', vistas: null }] }, sinVideos = { existe: true, u: 'a', videos: [] }, noHay = { existe: false };
  assert.equal(t.revisada(buena, 'a'), buena); assert.equal(t.revisada(sinVideos, 'a'), sinVideos); assert.equal(t.revisada(noHay, 'a'), noHay);
});
test('posiciones: de cuándo son las lecturas de una red y qué avisos lleva', () => {
  const p = require('../posiciones.js');
  assert.deepEqual(p.lecturasDe([{ leido: '2026-12-20T00:00:00Z' }, { leido: '2026-12-10T00:00:00Z' }, { leido: null }, {}]), { desde: '2026-12-10T00:00:00Z', hasta: '2026-12-20T00:00:00Z' });
  assert.equal(p.lecturasDe([{}, { leido: null }]), null); assert.equal(p.lecturasDe(undefined), null);
  assert.deepEqual(p.avisosDeRed({ errores: ['quedaron 2 cuentas para la siguiente corrida (máximo 40 por corrida)', 'a: la página no salió', 'b: timeout', 'FRENADO: 3 páginas seguidas sin nada en TikTok; se guarda lo leído'] }, [{ u: 'a', fallas: 3 }, { u: 'b', fallas: 1 }]),
    ['FRENADO: 3 páginas seguidas sin nada en TikTok; se guarda lo leído', 'quedaron 2 cuentas para la siguiente corrida (máximo 40 por corrida)', 'En la última corrida no salieron 2 cuentas: a, b.', 'Llevan 3 corridas o más sin salir (puede que se hayan borrado o cambiado de nombre): a.']);
  assert.deepEqual(p.avisosDeRed({ errores: [] }, []), []); assert.deepEqual(p.avisosDeRed(null, null), []);
});
test('posiciones: el resumen dice de cuándo es la lectura más vieja, los avisos de cada red y los errores', () => {
  const p = require('../posiciones.js'), red = p.lugarEn({ nombre: 'Atomic Castle', seguidores: 50, normal: 300 }, [{ nombre: 'A', seguidores: 900, normal: 1000 }]);
  const base = { ...red, leido_red: '2026-12-22T19:00:00.000Z' };
  const t = p.enTexto({ leido: '2026-12-22T20:00:00.000Z', redes: { facebook: { ...base, leido_cuentas: { desde: '2026-12-10T19:00:00.000Z', hasta: '2026-12-22T19:00:00.000Z' }, avisos: ['FRENADO: Facebook pidió entrar', 'Llevan 3 corridas o más sin salir: x.'] } }, ganadores: [], errores: ['instagram propio: falló'] });
  assert.match(t, /Medido: 22 dic 2026[^\n]*\. La lectura más vieja que entra es del 10 dic 2026\./);
  assert.match(t, /Avisos de esta red:\n\n- FRENADO: Facebook pidió entrar\n- Llevan 3 corridas/); assert.match(t, /## Avisos\n\n- instagram propio: falló/);
  assert.match(t, /Entran las cuentas que están en las listas del nicho/);
  const alDia = p.enTexto({ leido: '2026-12-22T20:00:00.000Z', redes: { facebook: { ...base, leido_cuentas: { desde: '2026-12-22T10:00:00.000Z', hasta: '2026-12-22T19:00:00.000Z' }, avisos: [] } }, ganadores: [], errores: [] });
  assert.ok(!/más vieja/.test(alDia)); assert.ok(!/Avisos/.test(alDia));
});
test('posiciones: con cuentas sin medir no se dice «primer lugar»', () => {
  const p = require('../posiciones.js'), yo = { nombre: 'Atomic Castle', seguidores: 50, normal: 3000 }, rival = { nombre: 'A', seguidores: 900, normal: 1000 };
  const texto = cuentas => p.enTexto({ leido: '2026-12-22T20:00:00.000Z', redes: { tiktok: { ...p.lugarEn(yo, cuentas), leido_red: '2026-12-22T19:00:00.000Z' } }, ganadores: [] });
  const faltan = texto([rival, { nombre: 'Nueva', seguidores: 5, normal: null }, { nombre: 'Otra', seguidores: 5, normal: null }]);
  assert.match(faltan, /## TikTok — lugar 1 de 2 medidas \(faltan 2\)/); assert.ok(!/Primer lugar/.test(faltan));
  assert.match(faltan, /Va arriba de la única cuenta medida; faltan 2 por medir, así que todavía no se puede decir que es el primer lugar\./);
  const una = texto([rival, { nombre: 'Nueva', seguidores: 5, normal: null }]);
  assert.match(una, /lugar 1 de 2 medidas \(falta 1\)/); assert.match(una, /; falta 1 por medir, así que/);
  const todas = texto([rival, { nombre: 'B', seguidores: 1, normal: 10 }]);
  assert.match(todas, /## TikTok — lugar 1 de 3\n/); assert.match(todas, /Primer lugar: nadie del nicho en español saca más vistas por video\./);
});
test('posiciones: las cuentas de cada red entran con lo normal solo si es reciente y salió de 5 videos o más, y con sus marcas', () => {
  const p = require('../posiciones.js'), ahora = Date.parse('2026-12-22T12:00:00Z');
  assert.deepEqual(p.cuentasDeFacebook({ cuentas: [{ u: 'a', normal: 50, leido: '2026-12-01T00:00:00Z' }, { u: 'b', normal: 60, leido: '2026-12-01T00:00:00Z', leido_vistas: '2026-12-20T00:00:00Z' }, { u: 'c', normal: 70, leido: '2026-12-21T00:00:00Z' }] }, ahora).map(x => x.normal), [null, 60, 70]);
  assert.deepEqual(p.cuentasDeYoutube({ canales: [{ id: 'UC1', nombre: 'A', idioma: 'es', subs: 9, mediana: 100, shorts: 30 }, { id: 'UC2', nombre: 'B', idioma: 'en', subs: 1, mediana: 5000, shorts: 3 }, { id: 'UC3', nombre: 'C', idioma: 'es', mediana: 7 }] }),
    [{ u: 'UC1', nombre: 'A', idioma: 'es', seguidores: 9, normal: 100 }, { u: 'UC2', nombre: 'B', idioma: 'en', seguidores: 1, normal: null }, { u: 'UC3', nombre: 'C', idioma: 'es', seguidores: null, normal: 7 }]);
  const marcas = new Map([['dudosa', { u: 'dudosa', idioma: 'es', yo: false, revisar: true }]]);
  const ig = p.cuentasDeInstagram({ cuentas: [{ u: 'Dudosa', nombre: 'D', seguidores: 1, normal: 10, reels: 30 }, { u: 'AtomicCastle', nombre: 'Atomic Castle', seguidores: 2, normal: 20, reels: 30 }, { u: 'pocos', nombre: 'P', seguidores: 3, normal: 30, reels: 4 }, { u: 'bien', nombre: 'Bien', seguidores: 4, normal: 40, reels: 12 }] }, marcas, [{ nombre: 'Bien', idioma: 'en' }]);
  assert.deepEqual(ig.map(x => [x.u, x.revisar === true, x.yo === true, x.normal, x.idioma]), [['Dudosa', true, false, 10, 'es'], ['AtomicCastle', false, true, 20, 'es'], ['pocos', false, false, null, 'es'], ['bien', false, false, 40, 'en']]);
});
test('descubreCuentas: después de una dudosa sigue probando, lo no hallado se vuelve a buscar a los 30 días y 3 errores seguidos lo paran', async () => {
  const paginas = { canal3d: { existe: true, nombre: 'Otra cosa', seguidores: 3, n: 4 }, canaluno: { existe: true, nombre: 'Canal Uno', seguidores: 9, n: 8 } };
  const abiertas = [], lee = async u => { abiertas.push(u); return paginas[u] || { existe: false }; }, hoy = Date.parse('2026-12-22T00:00:00Z'), memoria = {};
  const r = await c.descubreCuentas({ canales: [{ id: 'A', titulo: 'Canal Uno', customUrl: '@canal3d', idioma: 'es' }], lee, memoria, enLista: new Set(), extraDe: () => [], maximo: 9, pausaMs: 0, minimo: 5, ahoraMs: hoy });
  assert.deepEqual(abiertas, ['canal3d', 'canaluno']); assert.deepEqual(r.halladas.map(h => [h.u, h.revisar]), [['canal3d', true], ['canaluno', false]]);
  assert.equal(memoria.A.hallada, 'canaluno'); assert.equal(memoria.A.dudosa, 'canal3d'); assert.equal(memoria.A.listo, true);
  const m2 = {}, base = { canales: [{ id: 'B', titulo: 'Nadie Aquí', customUrl: '@nadieaqui', idioma: 'es' }], lee, memoria: m2, enLista: new Set(), extraDe: () => [], maximo: 9, pausaMs: 0, minimo: 5 };
  await c.descubreCuentas({ ...base, ahoraMs: hoy }); assert.equal(m2.B.listo, true); const antes = abiertas.length;
  await c.descubreCuentas({ ...base, ahoraMs: hoy + 10 * 864e5 }); assert.equal(abiertas.length, antes);
  await c.descubreCuentas({ ...base, ahoraMs: hoy + 31 * 864e5 }); assert.deepEqual(abiertas.slice(antes), ['nadieaqui']);
  const vistos = [], tres = await c.descubreCuentas({ canales: ['uno', 'dos', 'tres', 'cuatro', 'cinco'].map(x => ({ id: x, titulo: 'Canal ' + x, customUrl: '@canal' + x, idioma: 'es' })), lee: async u => { vistos.push(u); return { error: 'timeout' }; }, memoria: {}, enLista: new Set(), extraDe: () => [], maximo: 40, pausaMs: 0, minimo: 5, ahoraMs: hoy });
  assert.equal(vistos.length, 3); assert.match(tres.errores.at(-1), /FRENADO: 3 errores seguidos/);
});
test('leeLista: entiende @usuario y la dirección del perfil, y avisa de los renglones que no entendió', () => {
  const f = path.join(os.tmpdir(), 'lista8-' + process.pid + '.txt');
  fs.writeFileSync(f, '# título\n@Con.Arroba   # [en]\nhttps://www.tiktok.com/@stupydoo?lang=es   # nota\nhttps://www.facebook.com/construyelowey/reels/\nfacebook.com/profile.php?id=104320402561274&sk=reels_tab # [yo]\nmal renglón con espacios\n¿qué?\n');
  try {
    const l = c.leeLista(f);
    assert.deepEqual(l.map(x => x.u), ['Con.Arroba', 'stupydoo', 'construyelowey', '104320402561274']); assert.equal(l[0].idioma, 'en'); assert.equal(l[3].yo, true); assert.equal(l[1].nota, 'nota');
    assert.deepEqual(l.saltados, [{ renglon: 6, texto: 'mal renglón con espacios' }, { renglon: 7, texto: '¿qué?' }]); assert.equal(l.falta, false);
    const no = c.leeLista(f + '.no-existe'); assert.deepEqual(no, []); assert.equal(no.falta, true); assert.deepEqual(no.saltados, []);
    assert.equal(c.listaUsable(l, 'rivales/x.txt'), null); assert.match(c.listaUsable(no, 'rivales/x.txt'), /rivales\/x\.txt no se pudo leer/); assert.match(c.listaUsable(Object.assign([], { falta: false, saltados: [] }), 'rivales/x.txt'), /está vacía/);
  } finally { fs.unlinkSync(f); }
});
test('posiciones: cada corrida deja los seguidores y lo normal de cada cuenta en la historia, un renglón por día', () => {
  const p = require('../posiciones.js');
  const pos = { redes: { youtube: { tabla: [{ nombre: 'A', seguidores: 900, normal: 1000 }, { nombre: 'Atomic Castle', seguidores: 50, normal: 300, yo: true }], aparte: [{ nombre: 'Inglés', seguidores: 7, normal: 70 }] }, tiktok: { tabla: [], aparte: [] } } };
  const h = p.conHistoria({ dias: { '2026-12-21': { youtube: { A: [890, 990] } } } }, pos, '2026-12-22');
  assert.deepEqual(h.dias['2026-12-22'], { youtube: { A: [900, 1000], 'Atomic Castle': [50, 300], 'Inglés': [7, 70] } }); assert.deepEqual(h.dias['2026-12-21'], { youtube: { A: [890, 990] } });
  assert.deepEqual(Object.keys(p.conHistoria(null, pos, '2026-12-22').dias), ['2026-12-22']);
  const muchos = { dias: Object.fromEntries(Array.from({ length: 500 }, (_, i) => ['2025-' + String(i).padStart(3, '0'), {}])) };
  const corto = p.conHistoria(muchos, pos, '2026-12-22'); assert.equal(Object.keys(corto.dias).length, 400); assert.ok(corto.dias['2026-12-22']); assert.ok(!corto.dias['2025-000']);
});

// ---------- 23-dic-2026: quién crece más por video subido ----------
test('posiciones: las cuentas llevan cuántos videos tienen (YouTube e Instagram lo dan) y la historia lo guarda', () => {
  const p = require('../posiciones.js');
  assert.equal(p.cuentasDeYoutube({ canales: [{ id: 'c1', nombre: 'A', idioma: 'es', subs: 900, mediana: 1000, shorts: 30, videos: 210 }] })[0].videos, 210);
  assert.ok(!('videos' in p.cuentasDeYoutube({ canales: [{ id: 'c1', nombre: 'A', idioma: 'es', subs: 900, mediana: 1000, shorts: 30 }] })[0]));   // sin el dato, sin el campo
  assert.equal(p.cuentasDeInstagram({ cuentas: [{ u: 'a', nombre: 'A', seguidores: 5, normal: 9, reels: 30, publicaciones: 77 }] }, new Map(), [])[0].videos, 77);
  const r = p.lugarEn({ nombre: 'Atomic Castle', seguidores: 50, normal: 300 }, [{ u: 'c1', nombre: 'A', seguidores: 900, normal: 1000, videos: 210 }, { u: 'c2', nombre: 'B', seguidores: 10, normal: 100 }]);
  assert.equal(r.tabla.find(x => x.nombre === 'A').videos, 210); assert.ok(!('videos' in r.tabla.find(x => x.nombre === 'B')));
  const h = p.conHistoria(null, { redes: { youtube: r } }, '2026-12-23');
  assert.deepEqual(h.dias['2026-12-23'].youtube, { A: [900, 1000, 210], 'Atomic Castle': [50, 300], B: [10, 100] });
});

test('crecen: con menos de 14 días de historia todavía no se dice quién crece más', () => {
  const p = require('../posiciones.js');
  const historia = { dias: { '2026-12-22': { youtube: { A: [100, 10, 50] } }, '2026-12-23': { youtube: { A: [110, 10, 51] } } } };
  assert.deepEqual(p.crecen(historia, '2026-12-23'), { listo: false, desde: '2026-12-22', lleva: 1, hacen_falta: 14 });
  assert.deepEqual(p.crecen(null, '2026-12-23'), { listo: false, desde: null, lleva: 0, hacen_falta: 14 });
  // un día con 13 de diferencia no alcanza; con 14 justos, sí
  assert.equal(p.crecen({ dias: { '2026-12-10': { youtube: { A: [1, 1, 1] } }, '2026-12-23': { youtube: { A: [2, 1, 2] } } } }, '2026-12-23').listo, false);
  assert.equal(p.crecen({ dias: { '2026-12-09': { youtube: { A: [1, 1, 1] } }, '2026-12-23': { youtube: { A: [2, 1, 2] } } } }, '2026-12-23').listo, true);
});

test('crecen: seguidores ganados entre videos subidos, cuenta por cuenta; sin saber los videos, solo los seguidores', () => {
  const p = require('../posiciones.js');
  const historia = { dias: {
    '2026-11-01': { youtube: { A: [1, 1, 1] } },   // de hace más de 28 días: no se usa de base
    '2026-12-05': { youtube: { A: [1000, 500, 100], B: [5000, 900, 300], 'Atomic Castle': [400, 200], C: [70, 10, 20], Nueva: [null, 5, 3] }, tiktok: { T: [2000, 100], U: [300, 50] } },
    '2026-12-20': { youtube: { A: [1100, 500, 104] } },
    '2026-12-23': { youtube: { A: [1600, 520, 110], B: [5900, 910, 330], 'Atomic Castle': [520, 210], C: [60, 10, 20], Nueva: [80, 5, 9], Sin: [9, 9, 9] }, tiktok: { T: [2600, 100], U: [250, 50] } },
  } };
  // el canal propio no trae su total de videos: sus subidos salen de las fechas de sus videos (los del 5 al 23 de diciembre)
  const propios = { youtube: ['2026-12-01T10:00:00Z', '2026-12-06T10:00:00Z', '2026-12-15T10:00:00Z', '2026-12-22T10:00:00Z'] };
  const r = p.crecen(historia, '2026-12-23', { propios, yo: 'Atomic Castle' });
  assert.equal(r.listo, true); assert.equal(r.hasta, '2026-12-23'); assert.deepEqual([r.redes.youtube.desde, r.redes.youtube.dias], ['2026-12-05', 18]); assert.deepEqual([r.redes.tiktok.desde, r.redes.tiktok.dias], ['2026-12-05', 18]);
  // YouTube: A ganó 600 con 10 videos (60 por video); el canal propio, 120 con 3 (40); B, 900 con 30 (30). C perdió seguidores y no subió nada.
  assert.deepEqual(r.redes.youtube.por_video.map(x => [x.nombre, x.ganados, x.subidos, x.por_video]), [['A', 600, 10, 60], ['Atomic Castle', 120, 3, 40], ['B', 900, 30, 30]]);
  assert.equal(r.redes.youtube.por_video[1].yo, true);
  assert.deepEqual(r.redes.youtube.sin_videos.map(x => [x.nombre, x.ganados, x.subidos]), [['C', -10, 0]]);
  // «Nueva» no tenía seguidores medidos el primer día y «Sin» no estaba: no entran
  assert.ok(!JSON.stringify(r.redes.youtube).includes('Nueva')); assert.ok(!JSON.stringify(r.redes.youtube).includes('"Sin"'));
  // TikTok no da cuántos videos tiene cada cuenta: solo seguidores ganados, del que más al que menos
  assert.deepEqual(r.redes.tiktok.por_video, []);
  assert.deepEqual(r.redes.tiktok.solo_seguidores.map(x => [x.nombre, x.ganados]), [['T', 600], ['U', -50]]);
  // Si los primeros días de la historia no traen cuántos videos tenía cada cuenta (se empezó a guardar después), la red arranca desde
  // su primer día que sí lo trae; la red que nunca lo trae arranca desde el día más viejo.
  const tarde = { dias: {
    '2026-12-05': { youtube: { A: [1000, 500], B: [5000, 900] }, tiktok: { T: [2000, 100] } },
    '2026-12-08': { youtube: { A: [1100, 500, 100], B: [5200, 900, 300] }, tiktok: { T: [2100, 100] } },
    '2026-12-23': { youtube: { A: [1600, 520, 110], B: [5900, 910, 330] }, tiktok: { T: [2600, 100] } } } };
  const rt = p.crecen(tarde, '2026-12-23');
  assert.deepEqual([rt.redes.youtube.desde, rt.redes.youtube.dias], ['2026-12-08', 15]); assert.deepEqual(rt.redes.youtube.por_video.map(x => [x.nombre, x.ganados, x.subidos]), [['A', 500, 10], ['B', 700, 30]]);
  assert.deepEqual([rt.redes.tiktok.desde, rt.redes.tiktok.solo_seguidores[0].ganados], ['2026-12-05', 600]);
  // solo las cuentas que se piden (las de la tabla en español)
  assert.deepEqual(p.crecen(historia, '2026-12-23', { propios, yo: 'Atomic Castle', solo: { youtube: ['B', 'Atomic Castle'] } }).redes.youtube.por_video.map(x => x.nombre), ['Atomic Castle', 'B']);
});

test('posiciones: el resumen dice quién crece más por video subido, o cuánto falta para poder decirlo', () => {
  const p = require('../posiciones.js');
  const base = { leido: '2026-12-23T17:00:00.000Z', redes: { youtube: p.lugarEn({ nombre: 'Atomic Castle', seguidores: 520, normal: 210 }, [{ u: 'a', nombre: 'A', seguidores: 1600, normal: 520 }]) }, ganadores: [], errores: [] };
  const falta = p.enTexto({ ...base, crecen: { listo: false, desde: '2026-12-22', lleva: 1, hacen_falta: 14 } });
  assert.match(falta, /## Quién crece más por video subido/);
  assert.match(falta, /Todavía no se puede decir: hacen falta 14 días de historia y va 1 \(se guarda desde el 22 dic 2026\)\./);
  const listo = p.enTexto({ ...base, crecen: { listo: true, hasta: '2026-12-23', redes: {
    youtube: { desde: '2026-12-05', dias: 18, por_video: [{ nombre: 'A', ganados: 600, subidos: 10, por_video: 60 }, { nombre: 'Atomic Castle', ganados: 120, subidos: 3, por_video: 40, yo: true }], sin_videos: [{ nombre: 'C', ganados: -10, subidos: 0 }], solo_seguidores: [] },
    tiktok: { desde: '2026-12-08', dias: 15, por_video: [], sin_videos: [], solo_seguidores: [{ nombre: 'T', ganados: 600 }, { nombre: 'U', ganados: -50 }] } } } });
  assert.match(listo, /### YouTube — del 5 dic 2026 al 23 dic 2026 \(18 días\)/); assert.match(listo, /### TikTok — del 8 dic 2026 al 23 dic 2026 \(15 días\)/);
  assert.match(listo, /\| 1 \| A \| 60 \| 600 \| 10 \|/); assert.match(listo, /\| 2 \| \*\*Atomic Castle\*\* \| 40 \| 120 \| 3 \|/);
  assert.match(listo, /No subieron videos en esos días: C \(-10 seguidores\)\./);
  assert.match(listo, /TikTok no dice cuántos videos tiene cada cuenta: aquí van solo los seguidores ganados\. T \(600\), U \(-50\)\./);
  // sin esa parte (una tabla guardada antes) el resumen sale igual que siempre
  assert.doesNotMatch(p.enTexto(base), /Quién crece más/);
});

// ---------- 24-dic-2026: quién va arriba de ti (para el aviso «ya lo sacó uno de arriba» del Banco) ----------
test('arribaDeTi: las cuentas que van arriba de ti en la tabla de una red, cada una con su lugar', () => {
  const p = require('../posiciones.js'), pos = { redes: { youtube: { tabla: [{ lugar: 1, nombre: 'A', normal: 900 }, { lugar: 2, nombre: 'B', normal: 500 }, { lugar: 3, nombre: 'Yo', normal: 300, yo: true }, { lugar: 4, nombre: 'C', normal: 100 }] },
    tiktok: { tabla: [{ lugar: 1, nombre: 'T', normal: 5 }] }, instagram: { tabla: [{ lugar: 1, nombre: 'Yo', normal: 9, yo: true }, { lugar: 2, nombre: 'I', normal: 5 }] } } };
  assert.deepEqual(p.arribaDeTi(pos, 'youtube'), { A: 1, B: 2 });
  assert.deepEqual(p.arribaDeTi(pos, 'instagram'), {});   // vas primero: nadie arriba
  assert.equal(p.arribaDeTi(pos, 'tiktok'), null);   // sin tu lugar no se sabe quién va arriba
  assert.equal(p.arribaDeTi(pos, 'facebook'), null); assert.equal(p.arribaDeTi(null, 'youtube'), null);
});

// «Tu lugar en cada red» interactivo (24-dic-2026): la flecha de «subiste o bajaste desde ayer»
test('movimiento: compara tu lugar de hoy con el de la medición anterior, solo entre las cuentas que estaban los dos días', () => {
  const p = require('../posiciones.js');
  const tabla = [{ nombre: 'Grande', normal: 9000 }, { nombre: 'Yo', normal: 500, yo: true }, { nombre: 'Vecina', normal: 450 }, { nombre: 'Recién agregada', normal: 700 }, { nombre: 'Chica', normal: 20 }];
  const historia = { dias: {
    '2026-01-01': { youtube: { Grande: [1, 9500], Yo: [1, 100], Vecina: [1, 400], Chica: [1, 300] } },
    '2026-01-02': { youtube: { Grande: [1, 9200], Yo: [1, 380], Vecina: [1, 400], Chica: [1, 30], 'En inglés': [1, 99999] }, tiktok: { Yo: [1, 5] } },
    '2026-01-03': { youtube: { Grande: [1, 9000], Yo: [1, 500], Vecina: [1, 450], 'Recién agregada': [1, 700], Chica: [1, 20] } } } };
  // ayer (2 de enero) ibas detrás de Grande y de Vecina; hoy solo detrás de Grande. La recién agregada no cuenta: ayer no se medía
  assert.deepStrictEqual(p.movimiento(historia, 'youtube', tabla), { dia: '2026-01-02', hace: 1, cambio: 1, pasaste: ['Vecina'], te_pasaron: [] });
  // al revés: hoy te pasó la vecina
  const baja = [{ nombre: 'Grande', normal: 9000 }, { nombre: 'Vecina', normal: 450 }, { nombre: 'Yo', normal: 390, yo: true }, { nombre: 'Chica', normal: 20 }];
  const antes = { dias: { '2026-01-01': { youtube: { Grande: [1, 9000], Yo: [1, 500], Vecina: [1, 450], Chica: [1, 20] } }, '2026-01-03': { youtube: {} } } };
  assert.deepStrictEqual(p.movimiento(antes, 'youtube', baja), { dia: '2026-01-01', hace: 2, cambio: -1, pasaste: [], te_pasaron: ['Vecina'] });
  // sin cambio
  const igual = { dias: { '2026-01-02': { youtube: { Grande: [1, 9100], Yo: [1, 480], Vecina: [1, 300], Chica: [1, 20] } }, '2026-01-03': {} } };
  assert.deepStrictEqual(p.movimiento(igual, 'youtube', tabla), { dia: '2026-01-02', hace: 1, cambio: 0, pasaste: [], te_pasaron: [] });
});
test('movimiento: sin una medición anterior de esa red, o sin tu número de ese día, no hay flecha', () => {
  const p = require('../posiciones.js'), tabla = [{ nombre: 'Grande', normal: 9000 }, { nombre: 'Yo', normal: 500, yo: true }];
  assert.equal(p.movimiento(null, 'youtube', tabla), null);
  assert.equal(p.movimiento({ dias: { '2026-01-03': { youtube: { Grande: [1, 9000], Yo: [1, 500] } } } }, 'youtube', tabla), null, 'un solo día');
  assert.equal(p.movimiento({ dias: { '2026-01-02': { tiktok: { Yo: [1, 5] } }, '2026-01-03': {} } }, 'youtube', tabla), null, 'ese día no se midió esta red');
  assert.equal(p.movimiento({ dias: { '2026-01-02': { youtube: { Grande: [1, 9000], Yo: [1, null] } }, '2026-01-03': {} } }, 'youtube', tabla), null, 'sin tu número de ese día');
  assert.equal(p.movimiento({ dias: { '2026-01-02': { youtube: { Grande: [1, 9000], Yo: [1, 100] } }, '2026-01-03': {} } }, 'youtube', [{ nombre: 'Grande', normal: 9000 }]), null, 'sin ti en la tabla');
  // se toma la medición anterior más cercana que sí tenga la red
  const h = { dias: { '2026-01-01': { youtube: { Grande: [1, 9000], Yo: [1, 100] } }, '2026-01-02': { tiktok: {} }, '2026-01-03': {} } };
  assert.equal(p.movimiento(h, 'youtube', tabla).dia, '2026-01-01'); assert.equal(p.movimiento(h, 'youtube', tabla).hace, 2);
});
test('lugaresParaLaPagina: de cada red con lugar pasa lo que la página enseña, con su lista completa y la flecha', () => {
  const p = require('../posiciones.js');
  const tabla = [{ lugar: 1, nombre: 'Grande', seguidores: 9, normal: 9000, videos: 4 }, { lugar: 2, nombre: 'Yo', seguidores: 5, normal: 500, yo: true }, { lugar: 3, nombre: 'Vecina', seguidores: 2, normal: 450 }];
  const pos = { leido: '2026-01-03T10:00:00Z', redes: {
    youtube: { lugar: 2, de: 3, siguiente: tabla[0], tabla, arriba: tabla, aparte: [{ nombre: 'En inglés', normal: 99999 }], nota: 'Ojo' },
    facebook: { lugar: null, de: 2, tabla: [{ lugar: 1, nombre: 'Otra', normal: 10 }] },
    tiktok: { lugar: 1, de: 1, siguiente: null, tabla: [{ lugar: 1, nombre: 'Yo', normal: 70, yo: true }] }, instagram: null } };
  const historia = { dias: { '2026-01-02': { youtube: { Grande: [9, 9100], Yo: [5, 400], Vecina: [2, 450] } }, '2026-01-03': {} } };
  const r = p.lugaresParaLaPagina(pos, historia);
  assert.equal(r.leido, pos.leido); assert.deepStrictEqual(Object.keys(r.redes), ['youtube', 'tiktok'], 'sin lugar no pasa');
  const y = r.redes.youtube;
  assert.equal(y.lugar, 2); assert.equal(y.de, 3); assert.equal(y.normal, 500); assert.equal(y.siguiente.nombre, 'Grande'); assert.equal(y.nota, 'Ojo');
  assert.deepStrictEqual(y.tabla, [{ nombre: 'Grande', normal: 9000 }, { nombre: 'Yo', normal: 500, yo: true }, { nombre: 'Vecina', normal: 450 }], 'la lista va en su orden, sin seguidores ni inglés');
  assert.deepStrictEqual(y.mov, { dia: '2026-01-02', hace: 1, cambio: 1, pasaste: ['Vecina'], te_pasaron: [] });
  assert.deepStrictEqual(y.arriba, p.arribaDeTi(pos, 'youtube'));
  const t = r.redes.tiktok; assert.equal(t.mov, null); assert.equal(t.siguiente, null); assert.equal(t.nota, null); assert.ok(!('arriba' in t), 'quién va arriba solo se pasa de YouTube');
  assert.deepStrictEqual(p.lugaresParaLaPagina(pos, null).redes.youtube.mov, null);
});
