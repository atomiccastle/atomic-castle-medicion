// node --test pruebas/aprende.cjs — aprender de lo publicado (pieza 3 del sistema SEO): a los 3 días de cada video, qué lugar tomó,
// con qué palabras llegó la gente y qué se repite en 10 videos o más
const test = require('node:test');
const assert = require('node:assert/strict');
const a = require('../aprende.js');

const H = 36e5, DIA = 24 * H, PUB = '2026-12-01T10:00:00.000Z', P = Date.parse(PUB);

// ---------- Task 1: las vistas a los 3 días y el lugar de cada video ----------
test('historiaDe y aLasHoras: las vistas a los 3 días son la lectura más cercana a las 72 horas, con 3 horas de margen', () => {
  const csv = ['fecha_utc,red,id,vistas,me_gusta,comentarios,compartidos',
    new Date(P + 80 * H).toISOString() + ',youtube,A,900,1,1,',
    new Date(P + 71.5 * H).toISOString() + ',youtube,A,700,1,1,',
    new Date(P + 24 * H).toISOString() + ',youtube,A,100,1,1,',
    new Date(P + 73 * H).toISOString() + ',youtube,A,,1,1,',
    new Date(P + 72 * H).toISOString() + ',tiktok,A,5,,,', ''].join('\n');
  const h = a.historiaDe(csv);
  assert.deepEqual(h.get('youtube:A').map(x => x[1]), [100, 700, 900]); assert.deepEqual(h.get('tiktok:A').map(x => x[1]), [5]);
  assert.equal(a.aLasHoras(h.get('youtube:A'), PUB), 700);
  assert.equal(a.aLasHoras(h.get('youtube:A').slice(0, 1), PUB), null);   // todavía no cumple 3 días
  assert.equal(a.aLasHoras([[P + 76 * H, 900]], PUB), null);               // la historia empezó después de sus 3 días
  assert.equal(a.aLasHoras([[P + 75 * H, 900]], PUB), 900); assert.equal(a.aLasHoras([[P + 72 * H, 0]], PUB), 0);
  assert.equal(a.aLasHoras(undefined, PUB), null); assert.equal(a.aLasHoras([[P + 72 * H, 9]], null), null);
  assert.equal(a.historiaDe('').size, 0); assert.equal(a.historiaDe(null).size, 0);
});

test('empareja: los videos de las cuatro redes se juntan por nombres.json y, los nuevos, por el título y la hora', () => {
  const ultima = { youtube: { videos: [{ id: 'y1', titulo: 'Por qué NO puedes engañar a una máquina expendedora', publicado: '2026-11-26T10:00:00Z', vistas: 10 }, { id: 'y2', titulo: 'Tu clutch patina a propósito cada vez que arrancas #clutch', publicado: '2026-12-22T03:57:00Z', vistas: 3 }] },
    facebook: { videos: [{ id: 'f1', titulo: 'A la moneda con hilo, la máquina la corta', publicado: '2026-11-26T10:05:00+0000', vistas: 20 }, { id: 'f2', titulo: 'Sueltas el clutch de golpe, tu carro brinca', publicado: '2026-12-22T03:55:00+0000', vistas: 4 }] },
    instagram: { videos: [] }, tiktok: { videos: [{ id: 't9', titulo: 'Un video que no tiene pareja', publicado: '2026-10-01T00:00:00Z', vistas: 1 }] } };
  const g = a.empareja(ultima, [{ nombre: 'Máquina expendedora', youtube: 'y1', facebook: 'f1', tiktok: 'noEsta' }]);
  assert.deepEqual(g.map(x => [!!x.nuevo, Object.entries(x.redes).map(([r, v]) => r + ':' + v.id).join(' ')]), [[false, 'youtube:y1 facebook:f1'], [true, 'youtube:y2 facebook:f2'], [true, 'tiktok:t9']]);
  assert.equal(g[0].nombre, 'Máquina expendedora'); assert.equal(g[1].nombre, 'Tu clutch patina a propósito cada vez que arrancas'); assert.equal(g[2].nombre, 'Un video que no tiene pareja');
  assert.deepEqual(a.empareja({}, []), []); assert.deepEqual(a.empareja(null, null), []);
});

test('aLos3: cada red por separado, con «veces lo normal» solo si hay 5 videos o más medidos a los 3 días', () => {
  const ahora = P + 30 * DIA;
  const vid = (id, pub, hoy) => ({ id, titulo: 'T ' + id, publicado: new Date(pub).toISOString(), vistas: hoy });
  const grupos = [1, 2, 3, 4, 5, 6].map(i => ({ nombre: 'V' + i, redes: { youtube: vid('y' + i, P + i * DIA, 1000 * i), ...(i <= 4 ? { tiktok: vid('t' + i, P + i * DIA, 50 * i) } : {}) } }));
  grupos.push({ nombre: 'Joven', nuevo: true, redes: { youtube: vid('yJ', ahora - 10 * H, 77) } }, { nombre: 'Solo TikTok', redes: { tiktok: vid('t9', P - 100 * DIA, 5) } });
  const historia = new Map();
  [100, 200, 300, 400, 500].forEach((n, k) => historia.set('youtube:y' + (k + 1), [[P + (k + 1) * DIA + 72 * H, n]]));   // de y6 ya no hay historia
  [10, 20, 30, 40].forEach((n, k) => historia.set('tiktok:t' + (k + 1), [[P + (k + 1) * DIA + 72 * H, n]]));
  historia.set('youtube:yJ', [[ahora - H, 70]]);
  const r = a.aLos3(grupos, historia, ahora, { y6: { redes: { youtube: { a3: 600 } } } }), de = k => r.find(x => x.clave === k);
  assert.deepEqual(r.map(x => x.clave), ['yJ', 'y6', 'y5', 'y4', 'y3', 'y2', 'y1', 'tiktok:t9']);   // los más nuevos primero
  const y5 = de('y5').redes.youtube;   // a los 3 días: 100, 200, 300, 400, 500 y 600 → lo normal es 350
  assert.deepEqual({ id: y5.id, a3: y5.a3, veces: y5.veces, lugar: y5.lugar, de: y5.de, hoy: y5.hoy, madura: y5.madura }, { id: 'y5', a3: 500, veces: 1.4, lugar: 2, de: 6, hoy: 5000, madura: true });
  assert.equal(de('y6').redes.youtube.a3, 600); assert.equal(de('y6').redes.youtube.lugar, 1);   // ya no hay historia: se conserva lo guardado
  assert.equal(de('y1').redes.youtube.veces, 0.29); assert.equal(de('y5').nombre, 'V5'); assert.equal(de('y5').publicado, new Date(P + 5 * DIA).toISOString());
  const t2 = de('y2').redes.tiktok; assert.deepEqual({ a3: t2.a3, veces: t2.veces, lugar: t2.lugar, de: t2.de }, { a3: 20, veces: null, lugar: 3, de: 4 });   // 4 videos: sin «veces»
  const joven = de('yJ'); assert.deepEqual({ a3: joven.redes.youtube.a3, veces: joven.redes.youtube.veces, lugar: joven.redes.youtube.lugar, madura: joven.redes.youtube.madura, nuevo: joven.nuevo }, { a3: null, veces: null, lugar: null, madura: false, nuevo: true });
  assert.equal(de('tiktok:t9').redes.tiktok.a3, null); assert.equal(de('tiktok:t9').redes.tiktok.madura, true);
  assert.deepEqual(a.aLos3([], new Map(), ahora), []); assert.deepEqual(a.aLos3(null, null, ahora), []);
});

test('contraRivales: a cuántas cuentas medidas del nicho les gana un video con esas vistas (sin contar la propia)', () => {
  const tabla = [{ nombre: 'A', normal: 1000 }, { nombre: 'Yo', normal: 500, yo: true }, { nombre: 'B', normal: 300 }, { nombre: 'C', normal: null }, { nombre: 'D', normal: 300 }];
  assert.deepEqual(a.contraRivales(300, tabla), { le_gana_a: 0, de: 3 }); assert.deepEqual(a.contraRivales(301, tabla), { le_gana_a: 2, de: 3 }); assert.deepEqual(a.contraRivales(5000, tabla), { le_gana_a: 3, de: 3 });
  assert.equal(a.contraRivales(null, tabla), null); assert.equal(a.contraRivales(10, []), null); assert.equal(a.contraRivales(10, null), null);
});

// ---------- Task 2: el lugar en la búsqueda y las palabras con que llegó la gente ----------
test('lugarEnBusqueda y palabrasDe: en qué lugar sale el video al buscar y con qué palabras llegó la gente', () => {
  const res = [{ id: 'x' }, { error: 'e' }, { id: 'mio' }, { id: 'z' }];
  assert.deepEqual(a.lugarEnBusqueda(res, 'mio'), { lugar: 2, de: 3 }); assert.deepEqual(a.lugarEnBusqueda(res, 'no'), { lugar: null, de: 3 }); assert.deepEqual(a.lugarEnBusqueda(null, 'mio'), { lugar: null, de: 0 });
  const p = a.palabrasDe([{ palabra: 'como usar la regla', vistas: 11 }, { palabra: 'como | medir\nuna mesa', vistas: 14 }, { palabra: '', vistas: 99 }, { palabra: 'carpintero', vistas: 6 }, { palabra: 'x', vistas: null }], 2);
  assert.deepEqual(p, { total: 31, lista: [{ palabra: 'como | medir una mesa', vistas: 14 }, { palabra: 'como usar la regla', vistas: 11 }] });
  assert.deepEqual(a.palabrasDe(null), { total: 0, lista: [] });
});

test('contraLaFicha: cuántas vistas trajo cada frase de la ficha y qué palabras llegaron que no estaban en ella', () => {
  const lista = [{ palabra: 'nivel laser', vistas: 20 }, { palabra: 'como funciona un nivel láser', vistas: 9 }, { palabra: 'nivelador laser 16 lineas', vistas: 4 }, { palabra: 'gatitos', vistas: 3 }];
  assert.deepEqual(a.contraLaFicha(lista, ['nivel láser', 'nivelador láser', 'péndulo']), { de_la_ficha: [{ frase: 'nivel láser', vistas: 29, busquedas: 2 }, { frase: 'nivelador láser', vistas: 4, busquedas: 1 }, { frase: 'péndulo', vistas: 0, busquedas: 0 }], fuera: [{ palabra: 'gatitos', vistas: 3 }] });
  assert.deepEqual(a.contraLaFicha([], ['x']), { de_la_ficha: [{ frase: 'x', vistas: 0, busquedas: 0 }], fuera: [] }); assert.deepEqual(a.contraLaFicha(lista, []), { de_la_ficha: [], fuera: lista });
});

test('fichaDe y frasesABuscar: la ficha de un video publicado y las frases con que se busca su lugar (dos como mucho)', () => {
  const fichas = [{ carpeta: 'el-nivel-laser', decisiones: { frase_principal: 'nivel láser', secundarias: ['péndulo'], titulos: [{ titulo: 'Uno' }, { titulo: '¿Cómo sabe un nivel láser que lo pusiste chueco?' }], titulo_escogido: 2 }, datos: { palabras: ['nivel láser', 'nivelador láser'], sugerencias: [{ busqueda: 'nivel láser', lista: ['nivel láser', 'nivel laser truper'] }] } },
    { carpeta: 'otra', decisiones: { frase_principal: 'cerillo', video: 'yCer' }, datos: { palabras: ['cerillo'] } }, { carpeta: 'sin-escoger', decisiones: { frase_principal: 'x', titulos: [{ titulo: 'Tu clutch' }], titulo_escogido: null }, datos: {} }];
  const f = a.fichaDe({ clave: 'yN', redes: { youtube: { titulo: '¿Cómo sabe un nivel LÁSER que lo pusiste chueco? ' } } }, fichas);
  assert.equal(f.carpeta, 'el-nivel-laser'); assert.equal(f.principal, 'nivel láser'); assert.deepEqual(f.frases, ['nivel láser', 'péndulo', 'nivelador láser']); assert.equal(f.sugerencias.length, 2);
  assert.equal(a.fichaDe({ clave: 'yCer', redes: { youtube: { titulo: 'Otro título' } } }, fichas).carpeta, 'otra');
  assert.equal(a.fichaDe({ clave: 'yZ', redes: { youtube: { titulo: 'Tu clutch' } } }, fichas), null);   // sin título escogido no se liga sola
  assert.equal(a.fichaDe({ clave: 'yZ', redes: {} }, fichas), null); assert.equal(a.fichaDe({ clave: 'y' }, null), null);
  const palabras = { lista: [{ palabra: 'como medir una esquina', vistas: 21 }, { palabra: 'x', vistas: 2 }] };
  assert.deepEqual(a.frasesABuscar(f, palabras), [{ frase: 'nivel láser', de_donde: 'ficha' }, { frase: 'como medir una esquina', de_donde: 'llegada' }]);
  assert.deepEqual(a.frasesABuscar(null, palabras), [{ frase: 'como medir una esquina', de_donde: 'llegada' }]);
  assert.deepEqual(a.frasesABuscar(null, { lista: [{ palabra: 'gatitos', vistas: 4 }] }), []);   // menos de 5 vistas no dice nada
  assert.deepEqual(a.frasesABuscar(f, { lista: [{ palabra: 'Nivel Laser', vistas: 50 }] }), [{ frase: 'nivel láser', de_donde: 'ficha' }]);   // la misma frase no se busca dos veces
  assert.deepEqual(a.frasesABuscar(null, null), []);
});

test('leeVideo: pide las palabras y el lugar en la búsqueda; lo que falla queda anotado y no tumba lo demás', async () => {
  const pedidos = [];
  const privado = args => { pedidos.push('privado ' + args.join(' ')); return { ok: [{ palabra: 'como medir una esquina', vistas: 21 }, { palabra: 'carpintero', vistas: 6 }] }; };
  const yt = args => { pedidos.push('yt ' + args.join(' ')); return args[1] === 'nivel láser' ? { error: 'YouTube no dio la búsqueda (429)' } : { ok: [{ id: 'otro' }, { id: 'yN' }] }; };
  const ficha = { carpeta: 'f', principal: 'nivel láser', frases: ['nivel láser'], sugerencias: [] }, ahora = () => '2026-12-22T21:00:00.000Z';
  const r = await a.leeVideo({ clave: 'yN', redes: { youtube: { id: 'yN' } } }, ficha, { privado, yt, ahora });
  assert.deepEqual(pedidos, ['privado busquedas yN --dias 90', 'yt buscar nivel láser --max 20', 'yt buscar como medir una esquina --max 20']);
  assert.deepEqual(r.palabras, { leido: '2026-12-22T21:00:00.000Z', dias: 90, total: 27, lista: [{ palabra: 'como medir una esquina', vistas: 21 }, { palabra: 'carpintero', vistas: 6 }] });
  assert.deepEqual(r.busqueda, [{ frase: 'como medir una esquina', de_donde: 'llegada', lugar: 2, de: 2, leido: '2026-12-22T21:00:00.000Z' }]);
  assert.deepEqual(r.falto, ['El lugar al buscar «nivel láser»: YouTube no dio la búsqueda (429)']);
  const sin = await a.leeVideo({ clave: 'yN', redes: { youtube: { id: 'yN' } } }, null, { privado: () => ({ error: 'el permiso de Google ya no sirve' }), yt, ahora });
  assert.equal(sin.palabras, null); assert.equal(sin.busqueda, null); assert.deepEqual(sin.falto, ['Las palabras con que llegó la gente: el permiso de Google ya no sirve']);
  assert.deepEqual(await a.leeVideo({ clave: 'tiktok:9', redes: { tiktok: { id: '9' } } }, null, { privado, yt, ahora }), { palabras: null, busqueda: null, falto: [], busqueda_falta: false });   // no está en YouTube: no hay qué preguntar
  const raro = await a.leeVideo({ clave: 'yN', redes: { youtube: { id: 'yN' } } }, null, { privado: () => ({ ok: { raro: 1 }, avisos: ['AVISO: quedan pocas lecturas hoy'] }), yt, ahora });
  assert.equal(raro.palabras, null); assert.deepEqual(raro.falto, ['Las palabras con que llegó la gente: no vino una lista', 'Aviso del lector: AVISO: quedan pocas lecturas hoy']);
});

test('leeVarios: lee los videos uno por uno y, si YouTube falla dos videos seguidos, deja de leer y lo dice', async () => {
  const v = k => ({ clave: k, redes: { youtube: { id: k } } }), pedidos = [], pausas = [];
  const dep = { privado: args => { pedidos.push(args[1]); return args[1] === 'a' ? { ok: [{ palabra: 'uno', vistas: 9 }] } : { error: 'YouTube frenó la lectura' }; }, yt: () => ({ ok: [{ id: 'z' }, { id: 'a' }] }), ahora: () => 'h', pausa: async () => { pausas.push(1); } };
  const r = await a.leeVarios([v('a'), v('b'), v('c'), v('d'), v('e')], () => null, dep);
  assert.deepEqual(pedidos, ['a', 'b', 'c']); assert.deepEqual([...r.leidos.keys()], ['a', 'b', 'c']);
  assert.equal(r.leidos.get('a').palabras.total, 9); assert.deepEqual(r.leidos.get('a').busqueda, [{ frase: 'uno', de_donde: 'llegada', lugar: 2, de: 2, leido: 'h' }]); assert.equal(r.leidos.get('b').palabras, null);
  assert.equal(pausas.length, 1);   // una pausa antes de cada página de búsqueda
  assert.deepEqual(r.falto, ['b: Las palabras con que llegó la gente: YouTube frenó la lectura', 'c: Las palabras con que llegó la gente: YouTube frenó la lectura', 'Se dejó de leer después de 2 videos seguidos con fallas: faltaron 2 (se leen en la siguiente corrida).']);
  const bien = await a.leeVarios([{ ...v('a'), nombre: 'Loseta' }, v('a')], () => null, dep); assert.deepEqual(bien.falto, []); assert.equal(bien.leidos.size, 1);
  const una = await a.leeVarios([{ ...v('b'), nombre: 'Loseta' }, v('a'), v('c')], () => null, dep);   // una falla suelta no detiene nada
  assert.deepEqual(una.falto, ['Loseta: Las palabras con que llegó la gente: YouTube frenó la lectura', 'c: Las palabras con que llegó la gente: YouTube frenó la lectura']); assert.equal(una.leidos.size, 3);
  assert.deepEqual((await a.leeVarios([], () => null, dep)).falto, []);
});

// ---------- Task 3: lo que se repite ----------
test('rasgosDe: lo que se puede leer del título o del texto de un video', () => {
  assert.deepEqual(a.rasgosDe('¿Cómo sabe un albañil que la esquina quedó a 90?'), { pregunta: true, te_habla: false, niega: false, numero: true, secreto: false, emoji: false, nombra: null, con_busqueda: null });
  assert.deepEqual(a.rasgosDe('Tu clutch patina a propósito cada vez que arrancas'), { pregunta: false, te_habla: true, niega: false, numero: false, secreto: false, emoji: false, nombra: null, con_busqueda: null });
  const r = a.rasgosDe('Por qué NO debes confiar en el botón rojo 🚗 La verdad', { principal: 'botón rojo', sugerencias: [{ busqueda: 'boton rojo', lugar: 1, frase: 'boton rojo' }, { busqueda: 'boton rojo', lugar: 2, frase: 'confiar en el boton rojo' }] });
  assert.deepEqual(r, { pregunta: false, te_habla: false, niega: true, numero: false, secreto: true, emoji: true, nombra: true, con_busqueda: true });
  assert.equal(a.rasgosDe('El nopal y el piano', { principal: 'cerillo', sugerencias: [] }).nombra, false); assert.equal(a.rasgosDe('El nopal y el piano', { principal: 'cerillo', sugerencias: [] }).con_busqueda, false);
  assert.equal(a.rasgosDe('El nopal y el piano').niega, false);   // «no» dentro de otra palabra no es negar
  assert.equal(a.rasgosDe('Esto nunca te lo dijeron').niega, true); assert.equal(a.rasgosDe('Esto nunca te lo dijeron').te_habla, true); assert.equal(a.rasgosDe(null), null); assert.equal(a.rasgosDe('  '), null);
});

test('fisher: la probabilidad exacta de que una diferencia así salga por pura casualidad', () => {
  const r = (x, n = 1e6) => Math.round(x * n) / n;
  assert.equal(r(a.fisher(3, 1, 1, 3), 1000), 0.486); assert.equal(r(a.fisher(10, 0, 0, 10)), 0.000011); assert.equal(r(a.fisher(5, 5, 5, 5)), 1); assert.equal(a.fisher(0, 0, 0, 0), 1);
  assert.equal(r(a.fisher(10, 2, 1, 7), 1000), r(a.fisher(1, 7, 10, 2), 1000));
});

const vids = (n, rasgo, veces, red = 'youtube') => Array.from({ length: n }, () => ({ redes: { [red]: { veces, rasgos: { pregunta: rasgo } } } }));
test('seRepite: solo se propone lo que pasa en 10 videos o más y cuya diferencia no puede ser casualidad', () => {
  const claro = [...vids(10, true, 2), ...vids(2, true, 0.5), ...vids(1, false, 1.5), ...vids(7, false, 0.4)];   // 12 con pregunta (ganan 10), 8 sin (gana 1)
  const r = a.seRepite(claro).find(x => x.rasgo === 'pregunta' && x.red === 'youtube');
  assert.deepEqual({ con: r.con, sin: r.sin, propuesta: r.propuesta, sentido: r.sentido }, { con: { n: 12, ganaron: 10, mediana: 2 }, sin: { n: 8, ganaron: 1, mediana: 0.4 }, propuesta: true, sentido: 'hacer' });
  assert.ok(r.casualidad < 0.05);
  assert.equal(a.seRepite([...vids(9, true, 3), ...vids(9, false, 0.2)])[0].propuesta, false);   // 9 videos: aunque ganen todos, no llega a 10
  const chico = a.seRepite([...vids(6, true, 2), ...vids(6, true, 0.5), ...vids(4, false, 2), ...vids(4, false, 0.5)])[0];   // la misma proporción con y sin
  assert.equal(chico.propuesta, false); assert.equal(chico.sentido, null); assert.ok(chico.casualidad > 0.5);
  const alReves = a.seRepite([...vids(1, true, 2), ...vids(6, true, 0.3), ...vids(11, false, 2), ...vids(1, false, 0.5)])[0];   // lo que conviene es no llevarlo
  assert.equal(alReves.propuesta, true); assert.equal(alReves.sentido, 'evitar');
  // un video sin «veces» o con el rasgo en null no cuenta; cada red por separado
  const mezcla = a.seRepite([...claro, { redes: { youtube: { veces: null, rasgos: { pregunta: true } } } }, { redes: { youtube: { veces: 9, rasgos: { pregunta: null } } } }, ...vids(3, true, 5, 'tiktok')]);
  assert.equal(mezcla.find(x => x.red === 'youtube').con.n, 12); assert.deepEqual(mezcla.find(x => x.red === 'tiktok').con, { n: 3, ganaron: 3, mediana: 5 }); assert.equal(mezcla.find(x => x.red === 'tiktok').propuesta, false);
  assert.equal(mezcla[0].red, 'youtube');   // las propuestas van primero
  assert.deepEqual(a.seRepite([]), []); assert.deepEqual(a.seRepite(null), []);
});

test('estadoDe: una propuesta es costumbre solo si el usuario dijo que sí', () => {
  const c = { aprobadas: [{ rasgo: 'pregunta', red: 'youtube', sentido: 'hacer', desde: '2026-12-22', dijo: 'sí' }], rechazadas: [{ rasgo: 'emoji', red: 'tiktok', sentido: 'hacer' }] };
  assert.equal(a.estadoDe({ rasgo: 'pregunta', red: 'youtube', sentido: 'hacer' }, c), 'costumbre'); assert.equal(a.estadoDe({ rasgo: 'emoji', red: 'tiktok', sentido: 'hacer' }, c), 'no');
  assert.equal(a.estadoDe({ rasgo: 'pregunta', red: 'youtube', sentido: 'evitar' }, c), 'propuesta'); assert.equal(a.estadoDe({ rasgo: 'pregunta', red: 'facebook', sentido: 'hacer' }, null), 'propuesta');
});

// ---------- Task 4: el resumen y el programa ----------
test('pendientes y conLoLeido: qué videos se leen en una corrida, y lo que no se pudo leer conserva lo guardado', () => {
  const v = (clave, madura, extra = {}) => ({ clave, redes: { youtube: { id: clave, madura } }, ...extra });
  const ahoraMs = P + 40 * DIA, hace = d => ({ leido: new Date(ahoraMs - d * DIA).toISOString() });
  const videos = [v('joven', false), v('a', true), v('b', true, { palabras: hace(3) }), v('c', true), { clave: 'tiktok:1', redes: { tiktok: { id: '1', madura: true } } }, v('d', true, { palabras: hace(15) }), v('e', true, { palabras: hace(30) })];
  // primero los que nunca se han leído; luego los que se leyeron hace 14 días o más (las palabras siguen llegando), el más viejo primero
  assert.deepEqual(a.pendientes(videos, { max: 5, ahoraMs }).map(x => x.clave), ['a', 'c', 'e', 'd']); assert.deepEqual(a.pendientes(videos, { max: 1, ahoraMs }).map(x => x.clave), ['a']);
  assert.deepEqual(a.pendientes(videos, { max: 3, ahoraMs }).map(x => x.clave), ['a', 'c', 'e']);
  assert.deepEqual(a.pendientes(videos, { max: 5, otraVez: 'b', ahoraMs }).map(x => x.clave), ['b']); assert.deepEqual(a.pendientes(videos, { max: 5, otraVez: 'joven', ahoraMs }).map(x => x.clave), ['joven']); assert.deepEqual(a.pendientes(null, {}), []);
  const antes = { palabras: { leido: 'v', lista: [1] }, busqueda: [{ frase: 'nivel láser', de_donde: 'ficha', lugar: 4, de: 20, leido: 'v' }, { frase: 'vieja', de_donde: 'llegada', lugar: 1, de: 20, leido: 'v' }] };
  assert.deepEqual(a.conLoLeido(antes, { palabras: null, busqueda: null, falto: [] }), { ...antes, busqueda_falta: false, aviso: null });
  const r = a.conLoLeido(antes, { palabras: { leido: 'n', lista: [] }, busqueda: [{ frase: 'nueva', de_donde: 'llegada', lugar: null, de: 20, leido: 'n' }], falto: [] });
  assert.deepEqual(r.palabras, { leido: 'n', lista: [] }); assert.deepEqual(r.busqueda.map(b => b.frase), ['nivel láser', 'nueva']);
  assert.deepEqual(a.conLoLeido(undefined, { palabras: null, busqueda: [], falto: [] }), { palabras: null, busqueda: [], busqueda_falta: false, aviso: null });
});

const APR = { leido: '2026-12-22T21:00:00.000Z', falto: ['El lugar al buscar «x | y»: YouTube no dio la búsqueda (429)'], videos: [
  { clave: 'y2', nombre: 'Clutch', publicado: '2026-12-22T03:57:00Z', ficha: null, redes: { youtube: { id: 'y2', titulo: 'Tu clutch', a3: null, hoy: 3276, veces: null, lugar: null, de: 17, madura: false, rivales: null } }, palabras: null, busqueda: null },
  { clave: 'y1', nombre: 'Loseta | esquina', publicado: '2026-12-06T18:00:00Z', ficha: null, busqueda_pct: 0.4,
    redes: { youtube: { id: 'y1', titulo: '¿Cómo sabe un albañil que la esquina\nquedó a 90?', a3: 96743, hoy: 268176, veces: 5.6, lugar: 2, de: 17, madura: true, rivales: { le_gana_a: 40, de: 46 } }, tiktok: { id: 't1', titulo: 'Tu última fila', a3: 462401, hoy: 716011, veces: null, lugar: 1, de: 4, madura: true, rivales: null } },
    palabras: { leido: '2026-12-22T21:00:00.000Z', dias: 90, total: 120, lista: [{ palabra: 'como medir | una esquina', vistas: 21 }, { palabra: 'carpintero', vistas: 6 }] },
    busqueda: [{ frase: 'como medir | una esquina', de_donde: 'llegada', lugar: 3, de: 20, leido: '2026-12-22T21:00:00.000Z' }], contra_ficha: null },
  { clave: 'y3', nombre: 'Viejo', publicado: '2026-11-19T18:00:00Z', ficha: 'el-nivel-laser', redes: { youtube: { id: 'y3', titulo: 'Viejo', a3: null, hoy: 76846, veces: null, lugar: null, de: 17, madura: true, rivales: null } },
    palabras: { leido: 'x', dias: 90, total: 0, lista: [] }, busqueda: [{ frase: 'nivel láser', de_donde: 'ficha', lugar: null, de: 20, leido: 'x' }], contra_ficha: { de_la_ficha: [{ frase: 'nivel láser', vistas: 0, busquedas: 0 }, { frase: 'péndulo', vistas: 12, busquedas: 2 }], fuera: [{ palabra: 'gatitos', vistas: 3 }] } }] };
const REP = [{ rasgo: 'pregunta', red: 'youtube', con: { n: 12, ganaron: 10, mediana: 2 }, sin: { n: 8, ganaron: 1, mediana: 0.4 }, casualidad: 0.0012, propuesta: true, sentido: 'hacer' },
  { rasgo: 'niega', red: 'facebook', con: { n: 6, ganaron: 1, mediana: 0.3 }, sin: { n: 12, ganaron: 11, mediana: 2 }, casualidad: 0.03, propuesta: true, sentido: 'evitar' },
  { rasgo: 'emoji', red: 'tiktok', con: { n: 3, ganaron: 3, mediana: 5 }, sin: { n: 9, ganaron: 4, mediana: 0.8 }, casualidad: 0.2, propuesta: false, sentido: null },
  { rasgo: 'numero', red: 'youtube', con: { n: 11, ganaron: 6, mediana: 1.1 }, sin: { n: 9, ganaron: 4, mediana: 0.9 }, casualidad: 0.67, propuesta: false, sentido: null }];

test('resumen: primero lo que se repite (propuestas con su prueba), luego video por video con sus datos o «sin dato»', () => {
  const t = a.enTexto({ aprendido: APR, repetido: REP, costumbres: null });
  assert.match(t, /^# Lo que se aprende de lo publicado/); assert.ok(t.indexOf('## Lo que se repite') < t.indexOf('## Video por video'));
  assert.match(t, /### Se propone como costumbre \(tú dices sí o no\)\n\n- \*\*YouTube — el título es una pregunta:\*\* de 12 videos así, 10 le ganaron a lo normal \(mediana: 2 veces lo normal\); de los 8 que no, 1 \(mediana: 0\.4\)\. Si el rasgo no importara, una diferencia así saldría menos de 1 de cada 100 veces\.\n/);
  assert.match(t, /- \*\*Facebook — el inicio del texto no lleva un «NO», un «nunca» ni un «jamás»:\*\* de 12 videos así, 11 le ganaron a lo normal \(mediana: 2 veces lo normal\); de los 6 que no, 1 \(mediana: 0\.3\)\. Si el rasgo no importara, una diferencia así saldría 3 de cada 100 veces\.\n/);
  assert.match(t, /### Lo que todavía no se puede decir[\s\S]*\| TikTok \| el inicio del texto lleva un emoji \| 3 de 3 \| 4 de 9 \| 20 de cada 100 \| la diferencia puede ser casualidad; con el rasgo van 3 videos y hacen falta 10 \|/);
  assert.match(t, /\| YouTube \| el título lleva una cifra \| 6 de 11 \| 4 de 9 \| 67 de cada 100 \| la diferencia puede ser casualidad \|/);
  assert.match(t, /Se miraron 4 cruces/); assert.match(t, /Nada se vuelve costumbre sin tu sí/);
  assert.match(t, /### Loseta · esquina — publicado el 6 dic 2026\n\n«¿Cómo sabe un albañil que la esquina quedó a 90\?»\n/);
  assert.match(t, /\| YouTube \| 96,743 \| 5\.6 \| 2 de 17 \| 40 de 46 \| 268,176 \|/); assert.match(t, /\| TikTok \| 462,401 \| sin dato \| 1 de 4 \| sin dato \| 716,011 \|/);
  assert.match(t, /Al buscar «como medir · una esquina» \(la frase con que más llegó la gente\) sale en el lugar 3 de los primeros 20\./);
  assert.match(t, /Con qué palabras llegó la gente \(búsqueda de YouTube, últimos 90 días\): «como medir · una esquina» \(21\) · «carpintero» \(6\)\./);
  assert.match(t, /Por búsqueda llegó el 0\.4 % de sus vistas de YouTube\./);
  assert.match(t, /### Clutch — publicado el 21 dic 2026\n\n«Tu clutch»\n\nTodavía no cumple 3 días: se mira el 24 dic 2026\./);
  assert.match(t, /### Viejo[\s\S]*\| YouTube \| sin dato \| sin dato \| sin dato \| sin dato \| 76,846 \|/); assert.match(t, /No hay lectura guardada de sus 3 días/);
  assert.match(t, /Al buscar «nivel láser» \(la frase de su ficha\) no sale en los primeros 20\./); assert.match(t, /Casi nadie llegó por la búsqueda de YouTube/);
  assert.match(t, /De su ficha: «nivel láser» no trajo vistas; «péndulo» trajo 12 en 2 búsquedas\. Llegaron además con: «gatitos» \(3\)\./);
  assert.match(t, /## Lo que faltó leer\n\n- El lugar al buscar «x · y»: YouTube no dio la búsqueda \(429\)\n/);
  for (const renglon of t.split('\n').filter(x => x.startsWith('| YouTube |') || x.startsWith('| TikTok |') || x.startsWith('| Facebook |'))) assert.ok([7, 8].includes(renglon.split('|').length), renglon);
  assert.ok(!/undefined|NaN|\bnull\b|\[object/.test(t));
});

test('resumen: sin nada que proponer, con costumbres ya aprobadas o rechazadas, y sin videos', () => {
  const nada = a.enTexto({ aprendido: APR, repetido: REP.slice(2), costumbres: null });
  assert.match(nada, /Todavía nada pasa la prueba/); assert.ok(!nada.includes('### Se propone como costumbre'));
  const con = a.enTexto({ aprendido: APR, repetido: REP, costumbres: { aprobadas: [{ rasgo: 'pregunta', red: 'youtube', sentido: 'hacer', desde: '2026-12-23', dijo: 'Sí, que así sea' }], rechazadas: [{ rasgo: 'niega', red: 'facebook', sentido: 'evitar', desde: '2026-12-23' }] } });
  assert.match(con, /### Ya son costumbre \(con tu sí\)\n\n- \*\*YouTube — el título es una pregunta\*\* \(desde el 2026-12-23\): de 12 videos así, 10 le ganaron a lo normal/); assert.match(con, /### Dijiste que no\n\n- Facebook — el inicio del texto no lleva un «NO», un «nunca» ni un «jamás»/);
  assert.ok(!con.includes('### Se propone como costumbre')); assert.match(con, /No hay propuestas nuevas/);
  const vacio = a.enTexto({ aprendido: { leido: '2026-12-22T21:00:00.000Z', videos: [] }, repetido: [], costumbres: null });
  assert.match(vacio, /No hay videos medidos todavía/); assert.ok(!/undefined|NaN|\bnull\b/.test(vacio));
});

test('arma: junta lo medido, la tabla de posiciones, la ficha y lo ya aprendido de cada video', () => {
  const ahora = P + 10 * DIA;
  const ultima = { youtube: { videos: [{ id: 'yA', titulo: '¿Cómo sabe un nivel láser que lo pusiste chueco?', publicado: PUB, vistas: 900 }] }, tiktok: { videos: [{ id: 'tA', titulo: 'Inclinas tu nivel láser 📐', publicado: PUB, vistas: 50 }] } };
  const csv = 'fecha_utc,red,id,vistas\n' + new Date(P + 72 * H).toISOString() + ',youtube,yA,700\n';
  const posiciones = { redes: { youtube: { tabla: [{ nombre: 'R1', normal: 100 }, { nombre: 'R2', normal: 5000 }, { nombre: 'Yo', normal: 1, yo: true }] } } };
  const privado = { videos: [{ id: 'yA', fuentes: [{ fuente: 'Feed de Shorts', vistas: 90, pct: 97.5 }, { fuente: 'Búsqueda de YouTube', vistas: 3, pct: 2.5 }] }] };
  const fichas = [{ carpeta: 'el-nivel-laser', decisiones: { frase_principal: 'nivel láser', video: 'yA' }, datos: { palabras: ['nivel láser'], sugerencias: [{ busqueda: 'nivel láser', lista: ['nivel láser', 'un nivel laser que'] }] } }];
  const antes = { videos: [{ clave: 'yA', palabras: { leido: 'v', dias: 90, total: 9, lista: [{ palabra: 'nivel laser', vistas: 9 }] }, busqueda: [{ frase: 'nivel láser', de_donde: 'ficha', lugar: 4, de: 20, leido: 'v' }], redes: { tiktok: { a3: 40 } } }] };
  const [v] = a.arma({ ultima, nombres: [{ nombre: 'Nivel láser', youtube: 'yA', tiktok: 'tA' }], csv, posiciones, privado, antes, fichas, ahoraMs: ahora });
  assert.equal(v.clave, 'yA'); assert.equal(v.ficha, 'el-nivel-laser'); assert.equal(v.busqueda_pct, 2.5); assert.equal(v.redes.youtube.a3, 700); assert.deepEqual(v.redes.youtube.rivales, { le_gana_a: 1, de: 2 });
  assert.equal(v.redes.tiktok.a3, 40); assert.equal(v.redes.tiktok.rivales, null); assert.equal(v.redes.youtube.rasgos.pregunta, true); assert.equal(v.redes.youtube.rasgos.nombra, true); assert.equal(v.redes.youtube.rasgos.con_busqueda, true); assert.equal(v.redes.tiktok.rasgos.emoji, true);
  assert.equal(v.palabras.total, 9); assert.equal(v.busqueda[0].lugar, 4); assert.deepEqual(v.contra_ficha, { de_la_ficha: [{ frase: 'nivel láser', vistas: 9, busquedas: 1 }], fuera: [] });
  assert.deepEqual(a.arma({ ultima: null, nombres: null, csv: '', posiciones: null, privado: null, antes: null, fichas: [], ahoraMs: ahora }), []);
});

test('aLos3: un video que ya salió de la medición (solo vienen los más nuevos) se conserva con lo guardado y sigue contando', () => {
  const ahora = P + 60 * DIA, iso = i => new Date(P + i * DIA).toISOString(), vid = (id, i) => ({ id, titulo: 'T ' + id, publicado: iso(i), vistas: 10 * i });
  const grupos = [5, 6].map(i => ({ nombre: 'V' + i, redes: { youtube: vid('y' + i, i), ...(i === 6 ? { tiktok: vid('t6', i) } : {}) } }));
  const historia = new Map([['youtube:y5', [[P + 5 * DIA + 72 * H, 500]]], ['youtube:y6', [[P + 6 * DIA + 72 * H, 600]]], ['youtube:y2', [[P + 2 * DIA + 72 * H, 222]]]]);
  const viejo = (clave, red, id, i) => ({ clave, nombre: 'V' + i, nuevo: false, publicado: iso(i), palabras: { leido: 'x', lista: [] }, redes: { [red]: { id, titulo: 'T ' + id, publicado: iso(i), hoy: 9 * i, a3: 100 * i, veces: 9, lugar: 9, de: 9, madura: true } } });
  const guardado = { y1: viejo('y1', 'youtube', 'y1', 1), y2: viejo('y2', 'youtube', 'y2', 2), y3: viejo('y3', 'youtube', 'y3', 3), y5: viejo('y5', 'youtube', 'y5', 5), 'tiktok:t6': viejo('tiktok:t6', 'tiktok', 't6', 6) };
  const r = a.aLos3(grupos, historia, ahora, guardado), de = k => r.find(x => x.clave === k);
  assert.deepEqual(r.map(x => x.clave), ['y6', 'y5', 'y3', 'y2', 'y1']);   // el de TikTok que ahora va junto con su video de YouTube no se repite
  const y1 = de('y1').redes.youtube;   // a los 3 días: 100, 222, 300, 500 y 600 → lo normal es 300
  assert.deepEqual({ a3: y1.a3, veces: y1.veces, lugar: y1.lugar, de: y1.de, hoy: y1.hoy, madura: y1.madura, titulo: y1.titulo }, { a3: 100, veces: 0.33, lugar: 5, de: 5, hoy: 9, madura: true, titulo: 'T y1' });
  assert.equal(de('y1').ya_no_se_mide, true); assert.equal(de('y1').nombre, 'V1'); assert.equal(de('y1').publicado, iso(1)); assert.equal(de('y2').redes.youtube.a3, 222);   // si la historia lo tiene, manda la historia
  assert.equal(de('y5').ya_no_se_mide, undefined); assert.equal(de('y5').redes.youtube.hoy, 50); assert.equal(de('y5').redes.youtube.veces, 1.7);
  const todo = a.arma({ ultima: null, nombres: null, csv: '', posiciones: null, privado: null, antes: { videos: Object.values(guardado) }, fichas: [], ahoraMs: ahora });
  assert.deepEqual(todo.map(x => x.clave), ['tiktok:t6', 'y5', 'y3', 'y2', 'y1']); assert.deepEqual(todo.find(x => x.clave === 'y3').palabras, { leido: 'x', lista: [] });   // sin medición no se borra nada
});

test('empareja: el nombre de un video nuevo sale de su título, sin hashtags y cortado en una palabra si es largo', () => {
  const g = a.empareja({ youtube: { videos: [{ id: 'y', titulo: '¿Cómo amarra tu máquina de coser dos hilos sin soltar la aguja? #costura', publicado: PUB, vistas: 1 }, { id: 'z', titulo: '#solo #hashtags', publicado: '2026-01-01T00:00:00Z', vistas: 1 }] } }, []);
  assert.deepEqual(g.map(x => x.nombre), ['¿Cómo amarra tu máquina de coser dos hilos sin soltar la…', 'Video nuevo']);
});

test('resumen: los cruces sin con qué comparar (todos lo llevan o ninguno) no llenan la tabla: se cuentan en una frase', () => {
  const solos = [{ rasgo: 'emoji', red: 'tiktok', con: { n: 16, ganaron: 7, mediana: 0.9 }, sin: { n: 0, ganaron: 0, mediana: null }, casualidad: 1, propuesta: false, sentido: null },
    { rasgo: 'numero', red: 'tiktok', con: { n: 0, ganaron: 0, mediana: null }, sin: { n: 16, ganaron: 7, mediana: 0.9 }, casualidad: 1, propuesta: false, sentido: null }];
  const t = a.enTexto({ aprendido: APR, repetido: [...REP, ...solos], costumbres: null });
  assert.ok(!t.includes('| TikTok | el inicio del texto lleva una cifra |')); assert.ok(!t.includes('| TikTok | el inicio del texto lleva un emoji | 7 de 16')); assert.match(t, /\| TikTok \| el inicio del texto lleva un emoji \| 3 de 3 \|/);
  assert.match(t, /Otros 2 cruces no tienen con qué comparar \(todos los videos llevan el rasgo o ninguno\)\./); assert.match(t, /Se miraron 6 cruces/);
  const uno = a.enTexto({ aprendido: APR, repetido: solos.slice(0, 1), costumbres: null });
  assert.match(uno, /Otro cruce no tiene con qué comparar/); assert.ok(!uno.includes('| Red | Rasgo |'));
  const unaVez = a.enTexto({ aprendido: { ...APR, videos: [{ ...APR.videos[1], redes: { youtube: { ...APR.videos[1].redes.youtube, veces: 1 } } }] }, repetido: [], costumbres: null });
  assert.match(unaVez, /\| Loseta · esquina \| 6 dic 2026 \| 1 vez \| no está \| no está \| no está \|/);
});

test('resumen: de las palabras con que llegó la gente se enseñan las que juntaron 3 vistas o más; las demás solo se cuentan', () => {
  const con = lista => a.enTexto({ aprendido: { ...APR, videos: [{ ...APR.videos[1], palabras: { leido: 'x', dias: 90, total: 99, lista }, contra_ficha: { de_la_ficha: [{ frase: 'medidor', vistas: 34, busquedas: 1 }], fuera: [{ palabra: 'delfines', vistas: 2 }, { palabra: 'la presion', vistas: 3 }] } }] }, repetido: [], costumbres: null });
  const t = con([{ palabra: 'bomba de agua', vistas: 34 }, { palabra: 'la presion', vistas: 3 }, { palabra: 'delfines', vistas: 2 }, { palabra: 'una banda', vistas: 2 }, { palabra: 'x', vistas: 1 }]);
  assert.match(t, /Con qué palabras llegó la gente \(búsqueda de YouTube, últimos 90 días\): «bomba de agua» \(34\) · «la presion» \(3\)\. Otras 3 búsquedas trajeron 1 o 2 vistas cada una y no se enseñan\./);
  assert.ok(!t.includes('una banda')); assert.ok(!t.includes('delfines')); assert.match(t, /Llegaron además con: «la presion» \(3\)\./);
  const una = con([{ palabra: 'bomba de agua', vistas: 34 }, { palabra: 'x', vistas: 1 }]); assert.match(una, /«bomba de agua» \(34\)\. Otra búsqueda trajo 1 o 2 vistas y no se enseña\./);
  const pocas = con([{ palabra: 'delfines', vistas: 2 }, { palabra: 'x', vistas: 1 }]);
  assert.match(pocas, /Casi nadie llegó por la búsqueda de YouTube: ninguna búsqueda juntó 3 vistas \(hubo 2 de 1 o 2 vistas\)\./); assert.ok(!pocas.includes('delfines'));
  assert.match(con([]), /Casi nadie llegó por la búsqueda de YouTube: ninguna búsqueda juntó 3 vistas\./);
});

// ---------- Revisión final: lo que encontró el revisor ----------
const fs = require('fs'), os = require('os'), path = require('path');
const REDES4 = ['youtube', 'facebook', 'instagram', 'tiktok'];

test('empareja y aLos3: un video que una red ya no trae en su medición conserva esa red con su historia (no «no está»)', () => {
  const idTk = String((BigInt(P / 1000) << 32n) + 5n);   // el número de un video de TikTok lleva dentro su fecha
  const ultima = { youtube: { videos: [{ id: 'yL', titulo: 'La lata', publicado: PUB, vistas: 900 }] }, tiktok: { videos: [] } };
  const [g] = a.empareja(ultima, [{ nombre: 'Lata', youtube: 'yL', tiktok: idTk, facebook: 'fL' }]);
  assert.deepEqual(g.ids, { youtube: 'yL', facebook: 'fL', tiktok: idTk }); assert.deepEqual(Object.keys(g.redes), ['youtube']);
  const historia = new Map([['youtube:yL', [[P + 72 * H, 700]]], ['tiktok:' + idTk, [[P + 71 * H, 4300], [P + 20 * DIA, 4830]]]]);
  const [v] = a.aLos3([g], historia, P + 30 * DIA, {}), tk = v.redes.tiktok, fb = v.redes.facebook;
  assert.equal(v.clave, 'yL');
  assert.deepEqual({ id: tk.id, a3: tk.a3, hoy: tk.hoy, hoy_leido: tk.hoy_leido, ya_no_se_mide: tk.ya_no_se_mide, madura: tk.madura, publicado: tk.publicado },
    { id: idTk, a3: 4300, hoy: 4830, hoy_leido: new Date(P + 20 * DIA).toISOString(), ya_no_se_mide: true, madura: true, publicado: PUB });
  // de Facebook no hay ni lectura ni fecha: la red se queda, sin dato
  assert.deepEqual({ a3: fb.a3, hoy: fb.hoy, ya_no_se_mide: fb.ya_no_se_mide, madura: fb.madura }, { a3: null, hoy: null, ya_no_se_mide: true, madura: true });
  assert.equal(v.redes.youtube.ya_no_se_mide, undefined); assert.equal(v.ya_no_se_mide, undefined); assert.equal(v.redes.instagram, undefined);
});

test('aLos3: si una red deja de traer un video, lo guardado de esa red se queda y sigue contando', () => {
  const ahora = P + 40 * DIA, iso = i => new Date(P + i * DIA).toISOString();
  const grupos = [1, 2, 3, 4, 5].map(i => ({ nombre: 'V' + i, nuevo: true, redes: { youtube: { id: 'y' + i, titulo: 'T' + i, publicado: iso(i), vistas: 100 * i }, ...(i > 1 ? { tiktok: { id: 't' + i, titulo: 'K' + i, publicado: iso(i), vistas: 10 * i } } : {}) } }));
  const historia = new Map(); for (const i of [1, 2, 3, 4, 5]) { historia.set('youtube:y' + i, [[P + i * DIA + 72 * H, 1000 * i]]); if (i > 1) historia.set('tiktok:t' + i, [[P + i * DIA + 72 * H, 50 * i]]); }
  const guardado = { y1: { clave: 'y1', nombre: 'V1', nuevo: true, publicado: iso(1), redes: { youtube: { id: 'y1', titulo: 'T1', publicado: iso(1), hoy: 90, a3: 1000 }, tiktok: { id: 't1', titulo: 'K1', publicado: iso(1), hoy: 760, a3: 749 } } } };
  const r = a.aLos3(grupos, historia, ahora, guardado), tk = r.find(x => x.clave === 'y1').redes.tiktok;
  assert.equal(r.length, 5);
  assert.deepEqual({ id: tk.id, titulo: tk.titulo, a3: tk.a3, hoy: tk.hoy, ya_no_se_mide: tk.ya_no_se_mide, lugar: tk.lugar, de: tk.de, veces: tk.veces }, { id: 't1', titulo: 'K1', a3: 749, hoy: 760, ya_no_se_mide: true, lugar: 1, de: 5, veces: 3.7 });
});

test('arma: si la medición de una red no vino, no se borra lo guardado ni cambia la clave del video', () => {
  const antes = { videos: [{ clave: 'yA', nombre: 'Nivel', publicado: PUB, palabras: { leido: 'v', total: 9, lista: [{ palabra: 'nivel', vistas: 9 }] }, busqueda: null,
    redes: { youtube: { id: 'yA', titulo: '¿Cómo?', publicado: PUB, hoy: 800, a3: 700 }, facebook: { id: 'fA', titulo: 'Texto', publicado: PUB, hoy: 60, a3: 50 } } }] };
  const ultima = { youtube: null, facebook: { videos: [{ id: 'fA', titulo: 'Texto', publicado: PUB, vistas: 66 }] }, instagram: { videos: [] }, tiktok: { videos: [] } };
  const todo = a.arma({ ultima, nombres: [], csv: '', posiciones: null, privado: null, antes, fichas: [], ahoraMs: P + 10 * DIA }), v = todo[0];
  assert.equal(todo.length, 1); assert.equal(v.clave, 'yA'); assert.equal(v.palabras.total, 9);
  assert.equal(v.redes.youtube.a3, 700); assert.equal(v.redes.youtube.ya_no_se_mide, true); assert.equal(v.redes.youtube.rasgos.pregunta, true); assert.equal(v.redes.facebook.hoy, 66); assert.equal(v.redes.facebook.a3, 50);
  assert.deepEqual(a.redesSinMedir(ultima), ['youtube']); assert.deepEqual(a.redesSinMedir(null), REDES4);
  assert.deepEqual(a.redesSinMedir({ youtube: { videos: [] }, facebook: { videos: [] }, instagram: { videos: [] }, tiktok: { videos: [] } }), []);
});

test('resumen: una red que ya no se mide enseña su dato y lo dice; «no está» es solo para la red donde no se publicó', () => {
  const apr = { leido: '2026-12-22T21:00:00.000Z', falto: [], videos: [{ clave: 'yL', nombre: 'Lata', publicado: '2026-11-25T02:00:00Z', redes: {
    youtube: { id: 'yL', titulo: 'La lata', publicado: '2026-11-25T02:00:00Z', a3: 5000, hoy: 9000, veces: 1.2, gano: true, lugar: 3, de: 17, madura: true, rivales: null },
    tiktok: { id: '7', titulo: null, publicado: '2026-11-25T02:56:39.000Z', a3: 4300, hoy: 4830, hoy_leido: '2026-12-22T04:03:00.000Z', ya_no_se_mide: true, veces: 0.9, gano: false, lugar: 9, de: 19, madura: true, rivales: null } } }] };
  const t = a.enTexto({ aprendido: apr, repetido: [], costumbres: null });
  assert.match(t, /\| Lata \| 24 nov 2026 \| 1\.2 veces \| no está \| no está \| 0\.9 veces \|/);
  assert.match(t, /\| TikTok \| 4,300 \| 0\.9 \| 9 de 19 \| sin dato \| 4,830 \|/);
  assert.match(t, /- TikTok ya no trae este video en su medición de cada hora \(solo vienen los más nuevos\): sus vistas de «hoy» son la última lectura guardada, del 21 dic 2026\./);
});

test('arma y resumen: en Instagram no se dice a cuántas cuentas les gana (las ajenas traen sumado lo de Facebook)', () => {
  const tabla = [{ nombre: 'R1', normal: 100 }, { nombre: 'R2', normal: 5000 }], a72 = new Date(P + 72 * H).toISOString();
  const ultima = { instagram: { videos: [{ id: 'iA', titulo: 'Reel', publicado: PUB, vistas: 900 }] }, facebook: { videos: [{ id: 'fA', titulo: 'Reel', publicado: PUB, vistas: 900 }] } };
  const [v] = a.arma({ ultima, nombres: [{ nombre: 'Reel', instagram: 'iA', facebook: 'fA' }], csv: 'fecha_utc,red,id,vistas\n' + a72 + ',instagram,iA,700\n' + a72 + ',facebook,fA,700\n',
    posiciones: { redes: { instagram: { tabla }, facebook: { tabla } } }, privado: null, antes: null, fichas: [], ahoraMs: P + 10 * DIA });
  assert.equal(v.redes.instagram.a3, 700); assert.equal(v.redes.instagram.rivales, null); assert.deepEqual(v.redes.facebook.rivales, { le_gana_a: 1, de: 2 });
  const t = a.enTexto({ aprendido: { leido: '2026-12-22T21:00:00.000Z', falto: [], videos: [v] }, repetido: [], costumbres: null });
  assert.match(t, /\| Instagram \| 700 \| sin dato \| 1 de 1 \| no se compara \| 900 \|/); assert.match(t, /\| Facebook \| 700 \| sin dato \| 1 de 1 \| 1 de 2 \| 900 \|/);
  assert.match(t, /En Instagram no se compara: de las otras cuentas solo se pueden leer las vistas con las de Facebook sumadas, y las tuyas aquí son solo de Instagram\./);
});

test('aLos3 y seRepite: «le ganó a lo normal» se decide con las vistas, no con el número ya redondeado', () => {
  const ahora = P + 40 * DIA, a3s = [10000, 12000, 12970, 13045, 20000];   // lo normal (la mediana) es 12,970
  const grupos = a3s.map((n, i) => ({ nombre: 'V' + i, nuevo: true, redes: { facebook: { id: 'f' + i, titulo: 'T', publicado: new Date(P + i * DIA).toISOString(), vistas: n } } }));
  const historia = new Map(a3s.map((n, i) => ['facebook:f' + i, [[P + i * DIA + 72 * H, n]]]));
  const r = a.aLos3(grupos, historia, ahora, {}), fb = i => r.find(x => x.clave === 'facebook:f' + i).redes.facebook;
  assert.equal(fb(3).veces, 1); assert.equal(fb(3).gano, true);    // 13,045 contra 12,970: redondeado es «1 vez», pero sí le ganó
  assert.equal(fb(2).veces, 1); assert.equal(fb(2).gano, false);   // el de en medio es lo normal: no le gana
  assert.equal(fb(0).gano, false); assert.equal(fb(4).gano, true);
  for (const v of r) v.redes.facebook.rasgos = { pregunta: true };
  assert.equal(a.seRepite(r).find(x => x.red === 'facebook' && x.rasgo === 'pregunta').con.ganaron, 2);
  assert.equal(a.aLos3(grupos.slice(0, 3), historia, ahora, {})[0].redes.facebook.gano, null);   // sin «lo normal» (menos de 5 medidos) ni gana ni pierde
});

test('leeVideo, conLoLeido y pendientes: una página de búsqueda vacía no borra el lugar guardado y se vuelve a leer', async () => {
  const v = { clave: 'yA', nombre: 'Video', redes: { youtube: { id: 'yA', madura: true } } };
  const dep = { privado: async () => ({ ok: [{ palabra: 'bomba de agua', vistas: 34 }] }), yt: async () => ({ ok: [] }), ahora: () => 'n' };
  const r = await a.leeVideo(v, null, dep);
  assert.deepEqual(r.busqueda, []); assert.equal(r.busqueda_falta, true); assert.deepEqual(r.falto, ['El lugar al buscar «bomba de agua»: la página de resultados vino vacía']);
  const antes = { palabras: { leido: 'v', total: 30, lista: [{ palabra: 'bomba de agua', vistas: 30 }] }, busqueda: [{ frase: 'bomba de agua', de_donde: 'llegada', lugar: 3, de: 20, leido: 'v' }] };
  const junto = a.conLoLeido(antes, r);
  assert.equal(junto.busqueda[0].lugar, 3); assert.equal(junto.busqueda_falta, true); assert.equal(junto.palabras.total, 34);
  const bien = await a.leeVideo(v, null, { ...dep, yt: async () => ({ ok: [{ id: 'otro' }, { id: 'yA' }] }) });   // con la búsqueda completa ya no queda pendiente
  assert.equal(bien.busqueda_falta, false); assert.equal(a.conLoLeido(junto, bien).busqueda_falta, false); assert.equal(a.conLoLeido(junto, bien).busqueda[0].lugar, 2);
  // los que quedaron con la búsqueda pendiente se leen antes que los que solo toca releer
  const ahoraMs = P + 40 * DIA, hace = d => ({ leido: new Date(ahoraMs - d * DIA).toISOString() }), vid = (clave, extra) => ({ clave, redes: { youtube: { id: clave, madura: true } }, ...extra });
  assert.deepEqual(a.pendientes([vid('viejo', { palabras: hace(30) }), vid('falta', { palabras: hace(1), busqueda_falta: true }), vid('bien', { palabras: hace(1) }), vid('nuevo')], { max: 5, ahoraMs }).map(x => x.clave), ['nuevo', 'falta', 'viejo']);
});

test('leeVideo y conLoLeido: las palabras se piden desde que se publicó el video, y una lista más pobre no pisa la guardada', async () => {
  const pedidos = [], dep = { privado: async args => { pedidos.push(args); return { ok: [{ palabra: 'una palabra', vistas: 2 }] }; }, yt: async () => ({ ok: [] }), ahora: () => 'n' };
  const r = await a.leeVideo({ clave: 'yA', nombre: 'Video', redes: { youtube: { id: 'yA', publicado: '2026-08-15T03:00:00.000Z', madura: true } } }, null, dep);
  assert.deepEqual(pedidos, [['busquedas', 'yA', '--desde', '2026-08-14']]);   // un día antes: YouTube cuenta los días en hora del Pacífico
  assert.equal(r.palabras.desde, '2026-08-14'); assert.equal(r.palabras.dias, undefined);
  const rica = { leido: 'v', total: 411, lista: [{ palabra: 'camiones', vistas: 242 }, { palabra: 'camion', vistas: 169 }] };
  const junto = a.conLoLeido({ palabras: rica, busqueda: null }, r);
  assert.deepEqual(junto.palabras, rica); assert.match(junto.aviso, /vinieron con menos vistas que las guardadas \(2 contra 411\)/);
  assert.equal(a.conLoLeido({ palabras: rica, busqueda: null }, { palabras: { leido: 'n', total: 500, lista: [] }, busqueda: null }).aviso, null);
});

test('leeGuardado y guardaSeguro: un archivo dañado no se toma como «nada aprendido» ni se pisa', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aprende-')), f = path.join(dir, 'aprendido.json');
  try {
    assert.equal(a.leeGuardado(f), null);   // no existe: todavía no se ha aprendido nada
    a.guardaSeguro(f, JSON.stringify({ videos: [{ clave: 'y1' }] })); assert.deepEqual(a.leeGuardado(f), { videos: [{ clave: 'y1' }] });
    assert.deepEqual(fs.readdirSync(dir), ['aprendido.json']);   // no deja archivos a medias
    for (const roto of ['{"videos": [{"clave": "y1"', '[1,2]', '']) { fs.writeFileSync(f, roto); assert.throws(() => a.leeGuardado(f), /no se puede leer/); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('resumen: dice de qué parte del texto salen los rasgos, de qué lado faltan videos y de cuándo es cada dato', () => {
  const rep = [{ rasgo: 'te_habla', red: 'youtube', con: { n: 12, ganaron: 5, mediana: 0.9 }, sin: { n: 5, ganaron: 3, mediana: 1.1 }, casualidad: 0.62, propuesta: false, sentido: null },
    { rasgo: 'emoji', red: 'instagram', con: { n: 15, ganaron: 7, mediana: 1 }, sin: { n: 2, ganaron: 1, mediana: 1 }, casualidad: 1, propuesta: false, sentido: null },
    { rasgo: 'emoji', red: 'tiktok', con: { n: 3, ganaron: 3, mediana: 5 }, sin: { n: 9, ganaron: 1, mediana: 0.8 }, casualidad: 0.02, propuesta: false, sentido: null }, REP[0]];
  const t = a.enTexto({ aprendido: { ...APR, fuentes: { medicion: '2026-12-22T18:09:33.649Z', posiciones: '2026-12-22T20:33:25.175Z', privado: '2026-12-22T15:39:11.865Z' } }, repetido: rep, costumbres: null });
  assert.match(t, /\| YouTube \| el título te habla de tú \(«tu», «te», «ti»\) \| 5 de 12 \| 3 de 5 \| 62 de cada 100 \| la diferencia puede ser casualidad; sin el rasgo van 5 videos y hacen falta 10 \|/);
  assert.match(t, /\| Instagram \| el inicio del texto lleva un emoji \| 7 de 15 \| 1 de 2 \| 100 de cada 100 \| casi no hay diferencia; sin el rasgo van 2 videos y hacen falta 10 \|/);
  assert.match(t, /\| TikTok \| el inicio del texto lleva un emoji \| 3 de 3 \| 1 de 9 \| 2 de cada 100 \| con el rasgo van 3 videos y hacen falta 10 \|/);
  assert.match(t, /En Facebook, Instagram y TikTok se mira solo el inicio del texto: su primer renglón, hasta 110 letras, que es lo que guarda la medición\./);
  assert.match(t, /Si el rasgo no importara, una diferencia así saldría menos de 1 de cada 100 veces\./);
  assert.ok(!t.includes('no pueda ser casualidad')); assert.ok(!t.includes('Que sea pura casualidad')); assert.ok(!t.includes('le salió entre los Shorts'));
  assert.match(t, /De cuándo es cada dato: las vistas, de la medición del 22 dic 2026 a las 10:09 a\.m\.; la tabla de posiciones, del 22 dic 2026 a las 12:33 p\.m\.; lo privado de YouTube, del 22 dic 2026 a las 7:39 a\.m\. \(horas del Pacífico\)\./);
  assert.match(t, /sin sesión, solo entre Shorts y como se ve desde México/);
  const sinFechas = a.enTexto({ aprendido: APR, repetido: rep, costumbres: null });
  assert.match(sinFechas, /De cuándo es cada dato: las vistas, de la medición sin fecha guardada; la tabla de posiciones, sin fecha guardada; lo privado de YouTube, sin fecha guardada \(horas del Pacífico\)\./);
});

test('resumen: con el tope de 25 búsquedas no se afirma que una frase de la ficha «no trajo vistas»', () => {
  const lista = Array.from({ length: 25 }, (_, i) => ({ palabra: 'palabra ' + i, vistas: 30 - i }));
  const v = { ...APR.videos[2], palabras: { leido: 'x', desde: '2026-11-18', total: 450, lista }, contra_ficha: { de_la_ficha: [{ frase: 'nivel láser', vistas: 0, busquedas: 0 }], fuera: [] } };
  const t = a.enTexto({ aprendido: { ...APR, videos: [v] }, repetido: [], costumbres: null });
  assert.match(t, /De su ficha: «nivel láser» no está entre las 25 búsquedas que más vistas trajeron\./);
  assert.match(t, /\(búsqueda de YouTube, desde que se publicó; YouTube solo da las 25 que más vistas trajeron\)/);
});

// Candados que ya estaban en el programa y ninguna prueba cuidaba (se comprobó cambiando el programa: sin el candado, la prueba falla)
test('candado: sin 72 horas cumplidas no hay dato de los 3 días, aunque haya una lectura cerca o un dato guardado', () => {
  const g = [{ nombre: 'Joven', nuevo: true, redes: { youtube: { id: 'yJ', titulo: 'T', publicado: PUB, vistas: 80 } } }];
  const historia = new Map([['youtube:yJ', [[P + 70 * H, 77]]]]);   // a 2 horas de las 72: dentro del margen de 3
  const [v] = a.aLos3(g, historia, P + 70 * H, { yJ: { clave: 'yJ', redes: { youtube: { id: 'yJ', a3: 500 } } } });
  assert.equal(v.redes.youtube.madura, false); assert.equal(v.redes.youtube.a3, null); assert.equal(v.redes.youtube.veces, null);
  const [w] = a.aLos3(g, historia, P + 72 * H, {}); assert.equal(w.redes.youtube.madura, true); assert.equal(w.redes.youtube.a3, 77);   // al cumplirlas, sí
});

test('candados de seRepite: 10 y 5 videos justos bastan; 9, 4 o una diferencia que puede ser casualidad, no', () => {
  const de = l => a.seRepite(l).find(x => x.rasgo === 'pregunta' && x.red === 'youtube');
  const justo = de([...vids(10, true, 2), ...vids(5, false, 0.5)]);   // 10 de 10 contra 0 de 5
  assert.equal(justo.propuesta, true); assert.equal(justo.sentido, 'hacer'); assert.ok(justo.casualidad < 0.001);
  assert.equal(de([...vids(9, true, 2), ...vids(5, false, 0.5)]).propuesta, false);    // 9 con el rasgo
  assert.equal(de([...vids(10, true, 2), ...vids(4, false, 0.5)]).propuesta, false);   // 4 sin el rasgo
  const alReves = de([...vids(5, true, 0.5), ...vids(10, false, 2)]); assert.equal(alReves.propuesta, true); assert.equal(alReves.sentido, 'evitar');
  assert.equal(de([...vids(4, true, 0.5), ...vids(10, false, 2)]).propuesta, false); assert.equal(de([...vids(5, true, 0.5), ...vids(9, false, 2)]).propuesta, false);
  // 8 de 10 contra 2 de 5: se ve disparejo, pero por casualidad sale así 25 de cada 100 veces
  const flojo = de([...vids(8, true, 2), ...vids(2, true, 0.5), ...vids(2, false, 2), ...vids(3, false, 0.5)]);
  assert.ok(flojo.casualidad > 0.2 && flojo.casualidad < 0.3, String(flojo.casualidad)); assert.equal(flojo.propuesta, false); assert.equal(flojo.sentido, null);
});

test('candado del resumen: una red que todavía no cumple 3 días dice «todavía no», no «sin dato»', () => {
  const v = { clave: 'y1', nombre: 'Mixto', publicado: '2026-12-10T18:00:00Z', redes: { youtube: { id: 'y1', titulo: 'T', a3: 500, hoy: 900, veces: 1.2, gano: true, lugar: 2, de: 9, madura: true, rivales: null },
    facebook: { id: 'f1', titulo: 'F', a3: null, hoy: 5, veces: null, gano: null, lugar: null, de: 9, madura: true, rivales: null }, tiktok: { id: 't1', titulo: 'K', a3: null, hoy: 40, veces: null, gano: null, lugar: null, de: 9, madura: false, rivales: null } } };
  const t = a.enTexto({ aprendido: { leido: '2026-12-22T21:00:00.000Z', falto: [], videos: [v] }, repetido: [], costumbres: null });
  assert.match(t, /\| Mixto \| 10 dic 2026 \| 1\.2 veces \| sin dato \| no está \| todavía no \|/);
  assert.match(t, /\| TikTok \| todavía no \| sin dato \| sin dato \| sin dato \| 40 \|/); assert.match(t, /\| Facebook \| sin dato \| sin dato \| sin dato \| sin dato \| 5 \|/);
});

test('arma y resumen: un lugar guardado sin resultados no cuenta como leído: queda pendiente y el resumen lo dice', () => {
  const ultima = { youtube: { videos: [{ id: 'yA', titulo: 'Un video', publicado: PUB, vistas: 900 }] } };
  const antes = { videos: [{ clave: 'yA', palabras: { leido: 'v', dias: 90, total: 40, lista: [{ palabra: 'la frase', vistas: 40 }] },
    busqueda: [{ frase: 'la frase', de_donde: 'llegada', lugar: null, de: 0, leido: 'v' }, { frase: 'otra', de_donde: 'ficha', lugar: 7, de: 20, leido: 'v' }], redes: { youtube: { id: 'yA' } } }] };
  const [v] = a.arma({ ultima, nombres: [], csv: '', posiciones: null, privado: null, antes, fichas: [], ahoraMs: P + 10 * DIA });
  assert.deepEqual(v.busqueda.map(b => b.frase), ['otra']); assert.equal(v.busqueda_falta, true);
  assert.deepEqual(a.pendientes([v], { ahoraMs: P + 10 * DIA }).map(x => x.clave), ['yA']);
  const t = a.enTexto({ aprendido: { leido: '2026-12-22T21:00:00.000Z', falto: [], videos: [v] }, repetido: [], costumbres: null });
  assert.ok(!t.includes('no se vio ningún resultado'));
  assert.match(t, /- Su lugar al buscar no se pudo ver la última vez \(la página de resultados falló o vino vacía\): se vuelve a intentar en la siguiente corrida\./);
});

// ---------- Lo que enseña el Studio en «¿Acierta?» ----------
test('paraTablero: de lo aprendido solo pasa lo que enseña el Studio, del video más nuevo al más viejo', () => {
  const red = (veces, madura = true) => ({ id: 'secreto', titulo: 'Un título', a3: 500, hoy: 900, veces, gano: veces >= 1, lugar: 2, de: 9, madura, rivales: null, rasgos: {} });
  const viejo = { clave: 'yV', nombre: 'Medidor | de agua', publicado: '2026-12-07T10:00:00.000Z', redes: { youtube: red(0.57), facebook: red(9.3), tiktok: { ...red(null), a3: null } }, busqueda_pct: 4.9,
    palabras: { leido: 'x', dias: 90, total: 47, lista: [{ palabra: 'aire', vistas: 2 }, { palabra: 'medidor   de agua', vistas: 34 }, { palabra: 'agua', vistas: 5 }, { palabra: 'cfe', vistas: 4 }, { palabra: 'contador', vistas: 3 }, { palabra: 'x', vistas: 1 }] },
    busqueda: [{ frase: 'medidor de agua', de_donde: 'llegada', lugar: null, de: 20, leido: 'x' }, { frase: 'vacía', de_donde: 'ficha', lugar: null, de: 0, leido: 'x' }, { frase: 'el medidor', de_donde: 'ficha', lugar: 4, de: 20, leido: 'x' }] };
  const nuevo = { clave: 'yN', nombre: 'Clutch', publicado: '2026-12-22T03:57:23.000Z', redes: { youtube: red(null, false), instagram: red(null, false) }, busqueda_pct: null, palabras: null, busqueda: null };
  const sinBusquedas = { clave: 'yS', nombre: 'Elevador', publicado: '2026-12-19T00:00:00.000Z', redes: { youtube: red(0.2) }, busqueda_pct: 1, palabras: { leido: 'x', dias: 90, total: 4, lista: [{ palabra: 'a', vistas: 2 }, { palabra: 'b', vistas: 1 }] }, busqueda: null };
  const t = a.paraTablero({ aprendido: { leido: '2026-12-23T17:19:23.390Z', videos: [viejo, nuevo, { clave: 'nada', nombre: 'Sin redes', publicado: PUB, redes: {} }, sinBusquedas], repetido: [] }, costumbres: null });
  assert.equal(t.leido, '2026-12-23T17:19:23.390Z'); assert.equal(t.minimo, 10); assert.equal(t.cruces, 0); assert.deepEqual(t.propuestas, []); assert.deepEqual(t.costumbres, []);
  assert.deepEqual(t.videos.map(v => v.nombre), ['Clutch', 'Elevador', 'Medidor · de agua']);
  // el que todavía no cumple 3 días dice cuándo se mira
  assert.deepEqual(t.videos[0], { nombre: 'Clutch', publicado: '2026-12-22T03:57:23.000Z', se_mira: '2026-12-25T03:57:23.000Z', redes: { youtube: { veces: null, madura: false }, instagram: { veces: null, madura: false } }, busqueda_pct: null, palabras: null, palabras_mas: 0, lugar: [] });
  // las búsquedas de 1 o 2 vistas no pasan; leídas y sin ninguna de 3 o más, lista vacía (no null)
  assert.deepEqual(t.videos[1].palabras, []); assert.equal(t.videos[1].se_mira, null);
  // de las demás, las 3 que más vistas trajeron, y cuántas quedaron fuera
  assert.deepEqual(t.videos[2], { nombre: 'Medidor · de agua', publicado: '2026-12-07T10:00:00.000Z', se_mira: null,
    redes: { youtube: { veces: 0.57, madura: true }, facebook: { veces: 9.3, madura: true }, tiktok: { veces: null, madura: true } }, busqueda_pct: 4.9,
    palabras: [{ palabra: 'medidor de agua', vistas: 34 }, { palabra: 'agua', vistas: 5 }, { palabra: 'cfe', vistas: 4 }], palabras_mas: 1,
    lugar: [{ frase: 'medidor de agua', lugar: null, de: 20 }, { frase: 'el medidor', lugar: 4, de: 20 }] });
  assert.ok(!JSON.stringify(t).includes('secreto') && !JSON.stringify(t).includes('Un título'));   // ni ids ni textos de las redes
  assert.equal(a.paraTablero({ aprendido: null, costumbres: null }), null); assert.equal(a.paraTablero({ aprendido: {}, costumbres: null }), null);
});

test('paraTablero: las propuestas por contestar y las costumbres con tu sí, con su cuenta; lo que dijiste que no ya no sale', () => {
  const cruce = (rasgo, red, con, sin, propuesta, sentido) => ({ rasgo, red, con: { n: con[1], ganaron: con[0], mediana: 2 }, sin: { n: sin[1], ganaron: sin[0], mediana: 0.5 }, casualidad: 0.01, propuesta, sentido });
  const repetido = [cruce('pregunta', 'youtube', [9, 10], [1, 6], true, 'hacer'), cruce('emoji', 'tiktok', [1, 6], [9, 10], true, 'evitar'), cruce('niega', 'facebook', [8, 10], [1, 5], true, 'hacer'),
    cruce('numero', 'youtube', [3, 4], [5, 9], false, null), cruce('secreto', 'instagram', [2, 9], [2, 8], false, null)];
  const costumbres = { aprobadas: [{ rasgo: 'emoji', red: 'tiktok', sentido: 'evitar', desde: '2026-12-23' }, { rasgo: 'secreto', red: 'instagram', sentido: 'hacer', desde: '2026-12-20' }], rechazadas: [{ rasgo: 'niega', red: 'facebook', sentido: 'hacer' }] };
  const v = { clave: 'y', nombre: 'Uno', publicado: PUB, redes: { youtube: { veces: 1, madura: true } } };
  const t = a.paraTablero({ aprendido: { leido: 'x', videos: [v], repetido }, costumbres });
  assert.equal(t.cruces, 5);
  assert.deepEqual(t.propuestas, [{ red: 'youtube', texto: 'el título es una pregunta', asi: { n: 10, ganaron: 9 }, no: { n: 6, ganaron: 1 } }]);
  // «evitar»: los que van bien son los que NO llevan el rasgo
  assert.deepEqual(t.costumbres, [{ red: 'tiktok', texto: 'el inicio del texto no lleva un emoji', vigente: true, asi: { n: 10, ganaron: 9 }, no: { n: 6, ganaron: 1 } },
    { red: 'instagram', texto: 'el inicio del texto promete un secreto («secreto», «oculto», «escondido», «la verdad», «truco», «misterio»)', vigente: false, asi: { n: 9, ganaron: 2 }, no: { n: 8, ganaron: 2 } }]);
});

// ---------- 23-dic-2026: releer al día 7, y comparar también la primera frase de la voz y la miniatura ----------
test('pendientes: las palabras leídas antes del día 7 se vuelven a leer cuando el video cumple 7 días', () => {
  const ahoraMs = P + 40 * DIA;
  // edad: días desde que se publicó; leidoAl: a qué edad del video se leyeron sus palabras (null: nunca)
  const v = (clave, edad, leidoAl) => ({ clave, publicado: new Date(ahoraMs - edad * DIA).toISOString(), redes: { youtube: { id: clave, madura: true, publicado: new Date(ahoraMs - edad * DIA).toISOString() } },
    palabras: leidoAl == null ? null : { leido: new Date(ahoraMs - (edad - leidoAl) * DIA).toISOString() } });
  const videos = [v('de5dias', 5, 3.1), v('de7dias', 7.2, 3.1), v('yaReleido', 10, 7.5), v('de8dias', 8, 3.5), v('nunca', 4, null), v('viejo', 60, 40)];
  // el que nunca se leyó va primero; luego los que cumplieron 7 días con una lectura de antes del día 7 (el que lleva más sin leerse, primero);
  // al final, como siempre, los que se leyeron hace 14 días o más. El de 5 días espera, y el que ya se releyó después del día 7 también.
  assert.deepEqual(a.pendientes(videos, { max: 10, ahoraMs }).map(x => x.clave), ['nunca', 'de8dias', 'de7dias', 'viejo']);
  // un video con lectura temprana y además vieja no sale dos veces
  assert.deepEqual(a.pendientes([v('abandonado', 30, 3)], { max: 10, ahoraMs }).map(x => x.clave), ['abandonado']);
  // sin fecha de publicado no se adivina: queda con la regla de los 14 días
  const sinFecha = { clave: 's', redes: { youtube: { id: 's', madura: true } }, palabras: { leido: new Date(ahoraMs - 2 * DIA).toISOString() } };
  assert.deepEqual(a.pendientes([sinFecha], { max: 10, ahoraMs }), []);
});

test('primeraFrase: la primera frase de un texto, completa y en un renglón', () => {
  assert.equal(a.primeraFrase('Tu licuadora no corta:  muele.\nLuego sigue otra frase. Y otra.'), 'Tu licuadora no corta: muele.');
  assert.equal(a.primeraFrase('¿Por qué gira al revés? Porque sí.'), '¿Por qué gira al revés?');
  assert.equal(a.primeraFrase('Sin punto final'), 'Sin punto final');
  assert.equal(a.primeraFrase('Gira a 3.5 vueltas por segundo. Luego para.'), 'Gira a 3.5 vueltas por segundo.');   // el punto de una cifra no corta
  assert.equal(a.primeraFrase('   '), null); assert.equal(a.primeraFrase(null), null);
});

test('ganchoDe: la primera frase de la voz sale de los subtítulos; si no hay, del guion; si no, de la ficha', () => {
  const srt = '1\r\n00:00:00,000 --> 00:00:02,000\r\nTu licuadora no corta\r\n\r\n2\r\n00:00:02,000 --> 00:00:03,100\r\ntu fruta.\r\n\r\n3\r\n00:00:03,200 --> 00:00:05,000\r\nLa muele contra el vaso,\r\n';
  assert.deepEqual(a.ganchoDe({ srt, guion: '**Gancho:** «Otra frase.»', ficha: 'La de la ficha.' }), { frase: 'Tu licuadora no corta tu fruta.', de: 'subtitulos' });
  // del guion: el renglón «**Gancho:** «…»»; si no lo trae, la fila «Gancho» de la tabla; y si no, lo primero de la «Narración seguida»
  // (va al final porque a veces empieza con una nota que no es de la voz)
  const narr = '# Guion\n\n## Guion por partes\n\n| 0–7 | **Gancho** | La de la tabla. Segunda. |\n\n## Narración seguida (para ElevenLabs)\n\nVoz de prueba, una sola toma. Se genera después.\n\nLa licuadora muele tu fruta.\n\n## Otra parte\n';
  assert.deepEqual(a.ganchoDe({ srt: null, guion: narr }), { frase: 'La de la tabla.', de: 'guion' });
  assert.deepEqual(a.ganchoDe({ guion: '# Guion\n\n## Narración seguida (para ElevenLabs)\n\nLa licuadora muele tu fruta. Arma una con un motor.\n\n## Otra parte\n\nNo es esto.\n' }), { frase: 'La licuadora muele tu fruta.', de: 'guion' });
  assert.deepEqual(a.ganchoDe({ guion: '## Arquetipo\n\n**Gancho:** «Tu licuadora muele.» Son 3 palabras.\n' }), { frase: 'Tu licuadora muele.', de: 'guion' });
  assert.deepEqual(a.ganchoDe({ guion: '| Seg | Parte | Texto |\n|---|---|---|\n| 0–7 | **Gancho (el mito)** | La de la tabla. Segunda frase. |\n' }), { frase: 'La de la tabla.', de: 'guion' });
  assert.deepEqual(a.ganchoDe({ srt: '', guion: 'sin nada de eso', ficha: 'La de la ficha. Otra.' }), { frase: 'La de la ficha.', de: 'ficha' });
  assert.equal(a.ganchoDe({ srt: null, guion: null, ficha: null }), null); assert.equal(a.ganchoDe({}), null);
});

test('miniaturaDe: la idea de la miniatura sale del nombre del archivo, solo si se sabe cuál se usó (una sola en español)', () => {
  assert.deepEqual(a.miniaturaDe(['miniatura A - por dentro.jpg', 'miniatura A - por dentro (ingles).jpg']), { idea: 'por dentro' });
  assert.deepEqual(a.miniaturaDe(['miniatura C - la llave del bombero.jpg']), { idea: 'la llave del bombero' });
  // dos opciones en español: no quedó anotado cuál se subió, así que no hay dato
  assert.equal(a.miniaturaDe(['miniatura A - el hilo.jpg', 'miniatura B - por dentro.jpg', 'miniatura A - el hilo (ingles).jpg']), null);
  assert.equal(a.miniaturaDe(['notas.txt']), null); assert.equal(a.miniaturaDe([]), null); assert.equal(a.miniaturaDe(null), null);
});

test('carpetaDe: la carpeta de entrega de un video se liga por nombres.json o porque su título es el publicado', () => {
  const carpetas = [{ carpeta: 'La licuadora', titulo: 'Tu licuadora NO corta: muele' }, { carpeta: 'El tostador', titulo: 'Por qué tu tostador salta solo' }, { carpeta: 'Sin título', titulo: null }];
  const v = (id, titulo) => ({ clave: id, redes: { youtube: { id, titulo } } });
  assert.equal(a.carpetaDe(v('A', 'Tu licuadora NO corta: muele #cocina'), carpetas, []).carpeta, 'La licuadora');
  // el título publicado con algo más al final (o el de la carpeta más largo) sigue siendo el mismo
  assert.equal(a.carpetaDe(v('A', 'Por qué tu tostador salta solo ¿Qué sucede?'), carpetas, []).carpeta, 'El tostador');
  // un título distinto no se adivina por parecido: solo con «carpeta» en nombres.json
  assert.equal(a.carpetaDe(v('B', 'El secreto del resorte que avienta tu pan'), carpetas, []), null);
  assert.equal(a.carpetaDe(v('B', 'El secreto del resorte que avienta tu pan'), carpetas, [{ nombre: 'Tostador', youtube: 'B', carpeta: 'El tostador' }]).carpeta, 'El tostador');
  // lo de nombres.json manda sobre el título, y una carpeta que no existe no liga nada
  assert.equal(a.carpetaDe(v('A', 'Tu licuadora NO corta: muele'), carpetas, [{ nombre: 'x', youtube: 'A', carpeta: 'El tostador' }]).carpeta, 'El tostador');
  assert.equal(a.carpetaDe(v('B', 'Otro título'), carpetas, [{ nombre: 'x', youtube: 'B', carpeta: 'No existe' }]), null);
  // un título muy corto no liga por «empieza igual»
  assert.equal(a.carpetaDe(v('C', 'Por qué'), [{ carpeta: 'X', titulo: 'Por qué tu tostador salta solo' }], []), null);
  assert.equal(a.carpetaDe(null, carpetas, []), null); assert.equal(a.carpetaDe(v('A', 'Tu licuadora NO corta: muele'), null, null), null);
});

test('rasgosDelVideo: lo que se lee de la primera frase de la voz y de la miniatura; sin dato no se inventa', () => {
  // «corta» no es un número escogido a ojo: es tener menos palabras que lo normal (la mediana) de las primeras frases del canal
  assert.deepEqual(a.rasgosDelVideo({ gancho: { frase: '¿Por qué tu licuadora no corta?' }, miniatura: { idea: 'el motor por dentro' } }, { corte: 12 }),
    { gancho_pregunta: true, gancho_te_habla: true, gancho_niega: true, gancho_corto: true, mini_por_dentro: true });
  assert.deepEqual(a.rasgosDelVideo({ gancho: { frase: 'Una licuadora de las de siempre muele la fruta contra el vaso hasta dejarla hecha agua.' }, miniatura: { idea: 'la fruta' } }, { corte: 12 }),
    { gancho_pregunta: false, gancho_te_habla: false, gancho_niega: false, gancho_corto: false, mini_por_dentro: false });
  // con las mismas palabras que lo normal no es «más corta»; con una menos, sí
  assert.equal(a.rasgosDelVideo({ gancho: { frase: 'uno dos tres cuatro cinco seis.' } }, { corte: 6 }).gancho_corto, false);
  assert.equal(a.rasgosDelVideo({ gancho: { frase: 'uno dos tres cuatro cinco.' } }, { corte: 6 }).gancho_corto, true);
  // sin saber lo normal del canal no se puede decir si es corta; lo demás sí
  assert.deepEqual(a.rasgosDelVideo({ gancho: { frase: 'Tu licuadora muele.' }, miniatura: null }), { gancho_pregunta: false, gancho_te_habla: true, gancho_niega: false, gancho_corto: null, mini_por_dentro: null });
  assert.deepEqual(a.rasgosDelVideo({ gancho: null, miniatura: null }, { corte: 12 }), { gancho_pregunta: null, gancho_te_habla: null, gancho_niega: null, gancho_corto: null, mini_por_dentro: null });
  assert.deepEqual(a.rasgosDelVideo(), { gancho_pregunta: null, gancho_te_habla: null, gancho_niega: null, gancho_corto: null, mini_por_dentro: null });
});

test('corteDeGancho: lo normal del canal es la mediana de palabras de las primeras frases; con menos de 5 no hay normal', () => {
  const v = frase => ({ gancho: frase ? { frase } : null });
  const cinco = [v('uno dos.'), v('uno dos tres cuatro.'), v('uno dos tres cuatro cinco seis.'), v(null), v('uno dos tres cuatro cinco seis siete ocho.'), v('uno dos tres cuatro cinco seis siete ocho nueve diez.')];
  assert.equal(a.corteDeGancho(cinco), 6);
  assert.equal(a.corteDeGancho(cinco.slice(0, 5)), null); assert.equal(a.corteDeGancho([]), null); assert.equal(a.corteDeGancho(null), null);
});

test('arma y seRepite: la primera frase y la miniatura de cada video se cruzan en cada red, igual que el título', () => {
  const ahoraMs = P + 10 * DIA, ids = 'abcdefghijklmnop'.split('');
  const ultima = { youtube: { videos: ids.map(id => ({ id, titulo: 'Video ' + id, publicado: PUB, vistas: 5000 })) } };
  const csv = ['fecha_utc,red,id,vistas', ...ids.map((id, i) => new Date(P + 72 * H).toISOString() + ',youtube,' + id + ',' + (i < 10 ? 1000 + i : 10 + i))].join('\n');
  // los 10 primeros (los que más vistas llevan) abren con una frase larga; los otros 6, con una de 12 palabras, más corta que lo normal del canal (16 palabras).
  const larga = 'Una licuadora de las de siempre muele la fruta contra el vaso hasta dejarla hecha agua.';
  const carpetas = ids.map((id, i) => ({ carpeta: 'C-' + id, titulo: 'Video ' + id, srt: '1\n00:00:00,000 --> 00:00:02,000\n' + (i < 10 ? larga : 'Tu licuadora de siempre muele la fruta contra el vaso de vidrio.') + '\n', guion: null, miniaturas: ['miniatura A - por dentro.jpg'] }));
  const videos = a.arma({ ultima, nombres: [], csv, posiciones: null, privado: null, antes: null, fichas: [], carpetas, ahoraMs });
  const uno = videos.find(v => v.clave === 'a'), otro = videos.find(v => v.clave === 'p');
  assert.equal(uno.carpeta, 'C-a'); assert.deepEqual(uno.gancho, { frase: larga, de: 'subtitulos' }); assert.deepEqual(uno.miniatura, { idea: 'por dentro' });
  assert.equal(uno.redes.youtube.rasgos.gancho_corto, false); assert.equal(otro.redes.youtube.rasgos.gancho_corto, true); assert.equal(uno.redes.youtube.rasgos.mini_por_dentro, true);
  assert.equal(typeof uno.redes.youtube.rasgos.pregunta, 'boolean');   // lo del título sigue ahí
  const rep = a.seRepite(videos), corto = rep.find(r => r.rasgo === 'gancho_corto' && r.red === 'youtube');
  assert.deepEqual([corto.con.n, corto.sin.n, corto.propuesta, corto.sentido], [6, 10, true, 'evitar']);
  // todos llevan la misma miniatura: el cruce existe, pero no hay con qué comparar
  const mini = rep.find(r => r.rasgo === 'mini_por_dentro' && r.red === 'youtube');
  assert.deepEqual([mini.con.n, mini.sin.n, mini.propuesta], [16, 0, false]);
  // sin carpetas (o sin carpeta para un video) todo sigue como antes: esos rasgos quedan sin dato y no cuentan
  const sin = a.arma({ ultima, nombres: [], csv, posiciones: null, privado: null, antes: null, fichas: [], ahoraMs });
  assert.equal(sin[0].carpeta, null); assert.equal(sin[0].gancho, null); assert.equal(sin[0].redes.youtube.rasgos.gancho_corto, null);
  assert.equal(a.seRepite(sin).some(r => r.rasgo === 'gancho_corto'), false);
});

test('resumen: las propuestas de la voz y de la miniatura dicen de dónde salen, y cada video enseña su primera frase y su miniatura', () => {
  const lado = (n, g) => ({ n, ganaron: g, mediana: 1.5 });
  const repetido = [{ rasgo: 'gancho_corto', red: 'facebook', con: lado(12, 10), sin: lado(6, 1), casualidad: 0.004, propuesta: true, sentido: 'hacer' },
    { rasgo: 'mini_por_dentro', red: 'tiktok', con: lado(6, 1), sin: lado(11, 9), casualidad: 0.01, propuesta: true, sentido: 'evitar' }];
  const video = { clave: 'a', nombre: 'Licuadora', publicado: PUB, carpeta: 'La licuadora', gancho: { frase: 'Tu licuadora muele.', de: 'subtitulos' }, miniatura: { idea: 'por dentro' },
    redes: { youtube: { id: 'a', titulo: 'Tu licuadora NO corta', madura: true, a3: 900, veces: 1.2, lugar: 2, de: 9, hoy: 1500 } } };
  const sinDatos = { clave: 'b', nombre: 'Tostador', publicado: PUB, carpeta: null, gancho: null, miniatura: null, redes: { youtube: { id: 'b', titulo: 'Tu tostador', madura: true, a3: 500, veces: 0.8, lugar: 5, de: 9, hoy: 700 } } };
  const t = a.enTexto({ aprendido: { leido: new Date(P + 9 * DIA).toISOString(), videos: [video, sinDatos], falto: [] }, repetido, costumbres: null });
  assert.match(t, /\*\*Facebook — la primera frase de la voz es más corta que lo normal del canal:\*\*/);
  assert.match(t, /\*\*TikTok — la miniatura no enseña el aparato por dentro:\*\*/);
  assert.doesNotMatch(t, /el inicio del texto la primera frase|el título la miniatura/);   // no se le pega «el título» ni «el inicio del texto»
  assert.match(t, /- Primera frase de la voz \(de sus subtítulos\): «Tu licuadora muele\.»/);
  assert.match(t, /- Miniatura: «por dentro» \(por el nombre de su archivo\)\./);
  // de dónde salen, dicho una vez arriba; y el video sin carpeta lo dice en vez de callarlo
  assert.match(t, /La primera frase de la voz sale de los subtítulos del video/);
  assert.doesNotMatch(t, /«Más corta que lo normal» quiere decir/);   // con menos de 5 primeras frases no hay «normal» que explicar
  assert.match(t, /- No se encontró su carpeta de entrega: falta su primera frase y su miniatura\./);
  // el Studio recibe el mismo texto
  const s = a.paraTablero({ aprendido: { leido: 'x', videos: [video], repetido }, costumbres: null });
  assert.deepEqual(s.propuestas.map(p => p.texto), ['la primera frase de la voz es más corta que lo normal del canal', 'la miniatura no enseña el aparato por dentro']);
  // con 5 primeras frases o más, el resumen dice cuántas palabras es lo normal hoy
  const cinco = ['uno dos.', 'uno dos tres cuatro.', 'uno dos tres cuatro cinco seis.', 'uno dos tres cuatro cinco seis siete ocho.', 'uno dos tres cuatro cinco seis siete ocho nueve diez.'].map((frase, i) => ({ ...video, clave: 'v' + i, gancho: { frase, de: 'subtitulos' } }));
  assert.match(a.enTexto({ aprendido: { leido: new Date(P + 9 * DIA).toISOString(), videos: cinco, falto: [] }, repetido, costumbres: null }), /«Más corta que lo normal» quiere decir con menos palabras que la mediana de las primeras frases de tus videos \(hoy, 6 palabras\)\./);
});

// ---------- 23-dic-2026: pendientes chicos del sistema ----------
test('pendientes: una lectura hecha antes de que el video cumpliera 3 días (con --otra-vez) no cuenta: se lee al cumplirlos', () => {
  const ahoraMs = P + 40 * DIA;
  const v = (clave, edad, leidoAl) => ({ clave, publicado: new Date(ahoraMs - edad * DIA).toISOString(), redes: { youtube: { id: clave, madura: edad >= 3, publicado: new Date(ahoraMs - edad * DIA).toISOString() } },
    palabras: leidoAl == null ? null : { leido: new Date(ahoraMs - (edad - leidoAl) * DIA).toISOString() } });
  // «adelantado» se leyó cuando tenía 1 día y ya cumplió 3: va con los que nunca se han leído. «aTiempo» se leyó ya cumplidos: espera al día 7.
  assert.deepEqual(a.pendientes([v('aTiempo', 4, 3.2), v('adelantado', 3.5, 1), v('tierno', 2, 1)], { max: 10, ahoraMs }).map(x => x.clave), ['adelantado']);
});

test('frasesABuscar: una frase que empieza con guiones no llega al buscador como si fuera una opción', () => {
  assert.deepEqual(a.frasesABuscar({ principal: '--sin-tope licuadora' }, { lista: [{ palabra: '-- truco de la licuadora', vistas: 9 }] }).map(x => x.frase), ['sin-tope licuadora', 'truco de la licuadora']);
  assert.deepEqual(a.frasesABuscar({ principal: ' --- ' }, { lista: [{ palabra: '--', vistas: 9 }] }), []);   // si no queda nada, no se busca
  assert.deepEqual(a.frasesABuscar({ principal: 'nivel láser' }, null).map(x => x.frase), ['nivel láser']);   // lo normal sigue igual
});

test('arma: si lo privado de YouTube trae «fuentes» en otra forma, no truena: ese dato queda sin leer', () => {
  const ultima = { youtube: { videos: [{ id: 'a', titulo: 'Video a', publicado: PUB, vistas: 10 }] } };
  const videos = a.arma({ ultima, nombres: [], csv: '', posiciones: null, privado: { videos: [{ id: 'a', fuentes: { busqueda: 5 } }] }, antes: null, fichas: [], ahoraMs: P + 10 * DIA });
  assert.equal(videos[0].busqueda_pct, null);
});

test('resumen: dice las palabras completas de cada rasgo, que lo normal mezcla épocas y que un hueco puede ser la copia atrasada', () => {
  const lado = (n, g) => ({ n, ganaron: g, mediana: 1.5 });
  const repetido = [{ rasgo: 'secreto', red: 'youtube', con: lado(12, 10), sin: lado(6, 1), casualidad: 0.004, propuesta: true, sentido: 'hacer' },
    { rasgo: 'niega', red: 'youtube', con: lado(12, 10), sin: lado(6, 1), casualidad: 0.004, propuesta: true, sentido: 'evitar' }];
  const video = { clave: 'a', nombre: 'Licuadora <!-- `oculta`', publicado: PUB, redes: { youtube: { id: 'a', titulo: 'Tu licuadora <b>NO</b> corta', madura: true, a3: null, veces: null, hoy: 1500 } } };
  const t = a.enTexto({ aprendido: { leido: new Date(P + 9 * DIA).toISOString(), videos: [video], falto: [] }, repetido, costumbres: null });
  assert.match(t, /el título promete un secreto \(«secreto», «oculto», «escondido», «la verdad», «truco», «misterio»\)/);
  assert.match(t, /el título no lleva un «NO», un «nunca» ni un «jamás»/);
  assert.match(t, /Lo normal del canal mezcla todos sus videos medidos, los de ahora y los de hace semanas/);
  assert.match(t, /la medición de cada hora empezó después, tuvo un hueco o la copia de esta compu está atrasada \(eso se corrige solo en la siguiente corrida\)/);
  // lo que escribió otra gente (o un título) no mete HTML ni código en el resumen
  assert.doesNotMatch(t, /<!--|<b>|`/); assert.match(t, /Licuadora ‹!-- 'oculta'/); assert.match(t, /«Tu licuadora ‹b›NO‹\/b› corta»/);
});

// ---------- 24-dic-2026: si lo único que falla es la página de búsqueda, las palabras de los demás videos se siguen leyendo ----------
test('leeVarios: si solo falla la página de búsqueda, lee las palabras de todos y deja de pedir esa página (antes leía 2 videos y se detenía)', async () => {
  const v = k => ({ clave: k, redes: { youtube: { id: k } } }), buscadas = [];
  const dep = { privado: args => ({ ok: [{ palabra: 'frase de ' + args[1], vistas: 9 }] }), yt: args => { buscadas.push(args[1]); return { error: 'la página no cargó' }; }, ahora: () => 'h' };
  const r = await a.leeVarios([v('a'), v('b'), v('c'), v('d')], () => null, dep);
  assert.deepEqual([...r.leidos.keys()], ['a', 'b', 'c', 'd']);
  assert.deepEqual([...r.leidos.values()].map(x => x.palabras.total), [9, 9, 9, 9]);   // las palabras de los cuatro
  assert.deepEqual(buscadas, ['frase de a', 'frase de b']);                             // a la página de búsqueda ya no se le pidió más
  assert.deepEqual([...r.leidos.values()].map(x => [x.busqueda, x.busqueda_falta]), [[[], true], [[], true], [null, true], [null, true]]);   // quedan pendientes: se reintenta en la siguiente corrida
  assert.deepEqual(r.falto, ['a: El lugar al buscar «frase de a»: la página no cargó', 'b: El lugar al buscar «frase de b»: la página no cargó',
    'La página de búsqueda falló en 2 videos seguidos: a los 2 que faltaban se les leyeron las palabras, pero no su lugar al buscar (se intenta en la siguiente corrida).']);
});

test('leeVarios: una búsqueda que sí sale vuelve a empezar la cuenta; un video sin frase que buscar no cuenta ni como falla ni como acierto', async () => {
  const v = k => ({ clave: k, redes: { youtube: { id: k } } }), buscadas = [];
  const hazDep = (sinFrase, buenas) => ({ privado: args => ({ ok: sinFrase.includes(args[1]) ? [] : [{ palabra: 'frase de ' + args[1], vistas: 9 }] }), ahora: () => 'h',
    yt: args => { buscadas.push(args[1]); const k = args[1].slice(-1); return buenas.includes(k) ? { ok: [{ id: k }] } : { error: 'la página no cargó' }; } });
  const r = await a.leeVarios([v('a'), v('b'), v('c'), v('d')], () => null, hazDep([], ['b']));   // falla, sale, falla: no son dos seguidas
  assert.deepEqual(buscadas, ['frase de a', 'frase de b', 'frase de c', 'frase de d']);
  assert.ok(!r.falto.some(x => x.startsWith('La página de búsqueda falló')));
  buscadas.length = 0;
  const s = await a.leeVarios([v('a'), v('b'), v('c'), v('d'), v('e')], () => null, hazDep(['b', 'e'], []));   // falla, sin frase, falla: sí son dos seguidas
  assert.deepEqual(buscadas, ['frase de a', 'frase de c']);
  assert.deepEqual([...s.leidos.values()].map(x => x.busqueda_falta), [true, false, true, true, false]);   // «e» no tenía frase que buscar: no queda pendiente
  assert.equal(s.falto[s.falto.length - 1], 'La página de búsqueda falló en 2 videos seguidos: al que faltaba se le leyeron las palabras, pero no su lugar al buscar (se intenta en la siguiente corrida).');
});
