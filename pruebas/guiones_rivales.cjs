// node --test pruebas/guiones_rivales.cjs — el estudio de los guiones de los rivales (22-dic-2026). Todos los datos son inventados.
const { test } = require('node:test'), assert = require('node:assert');
const g = require('../guiones_rivales.js');

const DIA = 86400000, HOY = Date.parse('2026-12-22T12:00:00Z'), hace = d => new Date(HOY - d * DIA).toISOString().slice(0, 10);
const id = (c, k) => (c + k + 'xxxxxxxxxxx').slice(0, 11);
// Un canal con hits (o >= 2) y caídos (o <= 0.5), todos de 20 días
const canal = (c, pegaron, cayeron, extra = []) => [...pegaron.map((o, k) => ({ c, id: id('p' + c, k), t: 'T', p: hace(20), v: 1000 * o, o })), ...cayeron.map((o, k) => ({ c, id: id('n' + c, k), t: 'T', p: hace(20), v: 1000 * o, o })), ...extra];
const RIV = { leido: new Date(HOY).toISOString(), canales: [{ nombre: 'Canal A', idioma: 'es', mediana: 1000 }, { nombre: 'Canal B', idioma: 'es', mediana: 1000 }, { nombre: 'Channel C', idioma: 'en', mediana: 1000 }, { nombre: 'Canal D', idioma: 'es', mediana: 1000 }],
  catalogo: [...canal(0, [9, 5, 3, 2.5], [0.1, 0.2, 0.3, 0.4], [{ c: 0, id: 'medio000000', t: 'T', p: hace(20), v: 1000, o: 1 }, { c: 0, id: 'nuevo000000', t: 'T', p: hace(3), v: 9000, o: 9 }]),
    ...canal(1, [4, 3], [0.5, 0.2, 0.1]), ...canal(2, [8, 7], [0.1, 0.2]), ...canal(3, [6], [0.1, 0.2])] };
const todos = Object.fromEntries(RIV.catalogo.map(x => [x.id, 70]));

test('candidatos: de cada canal en español, los que más pegaron y los que más cayeron con 14 días o más (para pedir su duración)', () => {
  const c = g.candidatos(RIV, { hoyMs: HOY });
  assert.ok(c.includes(id('p0', 0)) && c.includes(id('n0', 0)) && c.includes(id('p1', 0)));
  assert.ok(!c.includes('nuevo000000'), 'con 3 días todavía junta vistas'); assert.ok(!c.includes('medio000000')); assert.ok(!c.some(x => x.startsWith('p2') || x.startsWith('n2')), 'el canal en inglés no entra');
});

test('escoge: mismos de cada grupo por canal, los más extremos primero; un canal sin 2 de cada grupo no entra', () => {
  const l = g.escoge(RIV, { hoyMs: HOY, segundos: todos, porCanal: 3 });
  const de = (canal, grupo) => l.filter(x => x.canal === canal && x.grupo === grupo).map(x => x.o);
  assert.deepEqual(de('Canal A', 'pego'), [9, 5, 3]); assert.deepEqual(de('Canal A', 'no'), [0.1, 0.2, 0.3]);
  assert.deepEqual(de('Canal B', 'pego'), [4, 3]); assert.deepEqual(de('Canal B', 'no'), [0.1, 0.2]);   // B tiene 3 caídos y 2 hits: 2 y 2
  assert.equal(l.filter(x => x.canal === 'Canal D').length, 0, 'un solo hit no alcanza'); assert.equal(l.filter(x => x.canal === 'Channel C').length, 0);
  assert.deepEqual(Object.keys(l[0]).sort(), ['canal', 'grupo', 'id', 'normal', 'o', 'p', 'seg', 't', 'v']); assert.equal(l[0].normal, 1000, 'lo normal de su canal, para saber cuáles canales son muy chicos');
});

test('escoge: solo videos explicados (de 45 a 185 s); sin duración conocida no entra, y el canal se empareja con lo que queda', () => {
  const seg = { ...todos, [id('p0', 0)]: 20, [id('p0', 1)]: 300 }; delete seg[id('n0', 0)];
  const l = g.escoge(RIV, { hoyMs: HOY, segundos: seg, porCanal: 3 }).filter(x => x.canal === 'Canal A');
  assert.deepEqual(l.filter(x => x.grupo === 'pego').map(x => x.o), [3, 2.5]); assert.deepEqual(l.filter(x => x.grupo === 'no').map(x => x.o), [0.2, 0.3]);
});

test('ordenParaLeer: la lista para quien anota no trae grupo ni vistas, no depende del grupo y quita los ya leídos', () => {
  const l = g.escoge(RIV, { hoyMs: HOY, segundos: todos, porCanal: 3 });
  const o = g.ordenParaLeer(l, { [id('p0', 0)]: { id: id('p0', 0) } });
  assert.equal(o.length, l.length - 1); assert.ok(o.every(x => typeof x === 'string' && x.length === 11)); assert.ok(!o.includes(id('p0', 0)));
  const grupos = o.map(x => l.find(y => y.id === x).grupo).join(',');
  assert.ok(!/^(pego,)+(no,?)+$/.test(grupos) && !/^(no,)+(pego,?)+$/.test(grupos), 'no van primero todos los de un grupo');
  assert.deepEqual(g.ordenParaLeer([...l].reverse(), { [id('p0', 0)]: {} }), o, 'siempre el mismo orden');
});

const BUENA = { id: id('p0', 0), segundos: 70, palabras: 190, abre: 'pregunta', abre_dice: 'Pregunta por qué el aparato hace un ruido al prender.', habla_de_tu: true, nombra_seg: 1, pregunta_seg: 2, respuesta_seg: 40, ideas: 4, compara: true, giro: false, numeros: 2, cierre: 'remata_con_dato', tema: 'el refrigerador', tema_tipo: 'aparato_de_casa' };

test('valida: acepta una anotación completa y una «sin texto»; rechaza lo que se sale de la hoja', () => {
  const ids = new Set([BUENA.id]);
  assert.deepEqual(g.valida(BUENA, ids), []); assert.deepEqual(g.valida({ id: BUENA.id, sin_texto: true }, ids), []);
  assert.deepEqual(g.valida({ ...BUENA, nombra_seg: null, pregunta_seg: null, respuesta_seg: null }, ids), [], 'nunca lo nombra o no plantea pregunta: vale null');
  const mal = (cambio, re) => assert.match(g.valida({ ...BUENA, ...cambio }, ids).join(' | '), re);
  mal({ abre: 'gancho fuerte' }, /abre/); mal({ cierre: 'bonito' }, /cierre/); mal({ tema_tipo: 'x' }, /tema_tipo/); mal({ id: 'otro0000000' }, /no está en la lista/);
  mal({ segundos: 0 }, /segundos/); mal({ nombra_seg: 500 }, /nombra_seg/); mal({ ideas: 0 }, /ideas/); mal({ habla_de_tu: 'sí' }, /habla_de_tu/); mal({ palabras: -1 }, /palabras/);
  mal({ abre_dice: 'x'.repeat(161) }, /abre_dice/); mal({ abre_dice: '' }, /abre_dice/); mal({ tema: '' }, /tema/);
  assert.match(g.valida({ ...BUENA, texto: 'todo lo que dice el video' }, ids).join(' '), /no se guarda el texto/);   // del video ajeno se guarda el dato, no su texto
  assert.match(g.valida(null, ids).join(' '), /no es una anotación/);
  assert.deepEqual(g.valida({ ...BUENA, nota: 'Tarda en decir de qué va.' }, ids), []); mal({ nota: 'x'.repeat(201) }, /nota/); mal({ nota: 5 }, /nota/);
  assert.equal(g.conAnotaciones({ lista: [{ id: BUENA.id }], leidos: {} }, [{ ...BUENA, nota: 'Va al grano.' }], 'x').leidos[BUENA.id].nota, 'Va al grano.');
  assert.deepEqual(g.valida({ ...BUENA, lector: 'A' }, ids), []); mal({ lector: 7 }, /lector/);
  assert.equal(g.conAnotaciones({ lista: [{ id: BUENA.id }], leidos: {} }, [BUENA], 'x', 'B').leidos[BUENA.id].lector, 'B', 'guarda quién lo leyó, para quitar la diferencia entre lectores');
});

test('conAnotaciones: guarda todas o ninguna; lo leído no se pierde y una nueva lectura del mismo video lo reemplaza', () => {
  const datos = { lista: [{ id: BUENA.id, canal: 'Canal A', grupo: 'pego' }, { id: id('n0', 0), canal: 'Canal A', grupo: 'no' }], leidos: { [id('n0', 0)]: { id: id('n0', 0), sin_texto: true } } };
  const d2 = g.conAnotaciones(datos, [BUENA], '2026-12-22T20:00:00Z');
  assert.equal(d2.leidos[BUENA.id].abre, 'pregunta'); assert.equal(d2.leidos[BUENA.id].leido, '2026-12-22T20:00:00Z'); assert.equal(d2.leidos[id('n0', 0)].sin_texto, true);
  assert.throws(() => g.conAnotaciones(datos, [BUENA, { ...BUENA, id: id('n0', 0), abre: 'malo' }], 'x'), /abre/);
  assert.deepEqual(Object.keys(datos.leidos), [id('n0', 0)], 'no tocó lo que había');
  assert.throws(() => g.conAnotaciones(datos, [], 'x'), /vacío/);
});

test('escoge: los cortes exactos (2 veces o más, la mitad o menos, 14 días, de 45 a 185 s)', () => {
  const v = (i, o, dias) => ({ c: 0, id: i, t: 'T', p: hace(dias), v: 1, o });
  const riv = { canales: [{ nombre: 'K', idioma: 'es', mediana: 10 }], catalogo: [v('a2000000000', 2, 14), v('a1900000000', 1.9, 30), v('a9000000000', 9, 13), v('a3000000000', 3, 30), v('a4000000000', 4, 30), v('a5000000000', 5, 30),
    v('b0500000000', 0.5, 14), v('b0600000000', 0.6, 30), v('b0100000000', 0.1, 13), v('b0200000000', 0.2, 30)] };
  const HOY0 = Date.parse(new Date(HOY).toISOString().slice(0, 10));   // a medianoche: los de «14 días» tienen 14 días justos
  const cand = g.candidatos(riv, { hoyMs: HOY0 });
  assert.ok(cand.includes('a2000000000') && cand.includes('b0500000000'), '2 y 0.5 justos sí cuentan, y 14 días justos también');
  for (const fuera of ['a1900000000', 'b0600000000', 'a9000000000', 'b0100000000']) assert.ok(!cand.includes(fuera), fuera + ' no es candidato');
  const seg = Object.fromEntries(riv.catalogo.map(x => [x.id, 100])); Object.assign(seg, { a2000000000: 45, a3000000000: 185, a4000000000: 44, a5000000000: 186 });
  const l = g.escoge(riv, { hoyMs: HOY0, segundos: seg, porCanal: 5 });
  assert.deepEqual(l.filter(x => x.grupo === 'pego').map(x => x.id), ['a3000000000', 'a2000000000'], '44 y 186 s no son videos explicados; 45 y 185 sí');
  assert.deepEqual(l.filter(x => x.grupo === 'no').map(x => x.id), ['b0200000000', 'b0500000000']);
});

test('noEntraron: los canales en español que no alcanzaron a entrar, los más grandes primero', () => {
  const riv = { canales: [{ nombre: 'A', idioma: 'es', subs: 10 }, { nombre: 'B', idioma: 'es', subs: 500 }, { nombre: 'C', idioma: 'en', subs: 9000 }, { nombre: 'D', idioma: 'es', subs: 90 }] };
  assert.deepEqual(g.noEntraron(riv, [{ canal: 'A' }]), [{ canal: 'B', subs: 500 }, { canal: 'D', subs: 90 }]);
});

test('mezcla: lo ya leído se queda en la lista con su grupo de HOY; lo que quedó entre los dos grupos sale, y lo no leído que ya no se escoge también', () => {
  const nueva = [{ id: 'n1', canal: 'A', grupo: 'pego', o: 5 }];
  const vieja = [{ id: 'n1', canal: 'A', grupo: 'pego', o: 4 }, { id: 'sube', canal: 'A', grupo: 'no', o: 0.5, v: 5 }, { id: 'medio', canal: 'A', grupo: 'pego', o: 3 }, { id: 'ido', canal: 'A', grupo: 'no', o: 0.2 }, { id: 'sinleer', canal: 'A', grupo: 'no', o: 0.1 }];
  const l = g.mezcla(nueva, { lista: vieja, leidos: { n1: {}, sube: {}, medio: {}, ido: {} } }, { catalogo: [{ id: 'sube', o: 2.1, v: 21 }, { id: 'medio', o: 1.4, v: 14 }] });
  assert.deepEqual(l.map(x => x.id), ['n1', 'sube', 'ido']); assert.equal(l[0].o, 5);
  assert.deepEqual([l[1].grupo, l[1].o, l[1].v], ['pego', 2.1, 21], 'un video que ya no es «no pegó» no se queda con el grupo viejo');
  assert.deepEqual([l[2].grupo, l[2].o], ['no', 0.2], 'si ya no está en el catálogo se queda como estaba');
});

test('leeEstudio: si el archivo no existe empieza vacío; si está dañado se detiene sin tocar nada', () => {
  const fs = require('fs'), os = require('os'), path = require('path'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guiones-'));
  try {
    assert.deepEqual(g.leeEstudio(path.join(dir, 'no.json')), { lista: [], leidos: {}, segundos: {} });
    fs.writeFileSync(path.join(dir, 'malo.json'), '{"lista": [{"id": "a"'); assert.throws(() => g.leeEstudio(path.join(dir, 'malo.json')), /no se puede leer/);
    fs.writeFileSync(path.join(dir, 'bueno.json'), '{"lista": [{"id": "a"}], "leidos": {}}'); assert.equal(g.leeEstudio(path.join(dir, 'bueno.json')).lista[0].id, 'a');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------- Cruzar y escribir ----------
// n canales con 1 que pegó y 1 que no. Los que pegaron abren con pregunta, duran 30 s menos y dejan la respuesta para el final; los que no, presentan el tema.
function estudio(n) {
  const lista = [], leidos = {};
  for (let k = 0; k < n; k++) for (const grupo of ['pego', 'no']) {
    const pego = grupo === 'pego', i = (pego ? 'P' : 'N') + String(k).padStart(2, '0') + 'aaaaaaaa';
    lista.push({ id: i, canal: 'Canal ' + String(k).padStart(2, '0'), grupo, o: pego ? 5 + k : 0.2, v: pego ? 5000 + k : 200, p: hace(20), t: 'Título ' + i, seg: 70, normal: 50000 });
    leidos[i] = { ...BUENA, id: i, abre: pego ? 'pregunta' : 'presenta_el_tema', compara: true, giro: k % 2 === 0, habla_de_tu: pego ? k < 7 : k < 5, segundos: pego ? 60 + k : 90 + k, palabras: 200, respuesta_seg: pego ? 50 : 10, tema_tipo: pego && k < 3 ? 'vehiculo' : 'aparato_de_casa', nota: 'Nota de ' + i };
  }
  return { lista, leidos };
}
const E12 = estudio(12), ARMADO = '2026-12-22T20:00:00Z';

test('parejos: después de quitar los que no tienen texto o falta leer, quedan los mismos de cada grupo por canal', () => {
  const l = [{ id: 'a', canal: 'X', grupo: 'pego', o: 9 }, { id: 'b', canal: 'X', grupo: 'pego', o: 5 }, { id: 'c', canal: 'X', grupo: 'no', o: 0.1 }, { id: 'd', canal: 'X', grupo: 'no', o: 0.2 }, { id: 'e', canal: 'Y', grupo: 'pego', o: 4 }, { id: 'f', canal: 'Y', grupo: 'no', o: 0.3 }];
  const r = g.parejos(l, { a: { id: 'a' }, b: { id: 'b' }, c: { id: 'c', sin_texto: true }, d: { id: 'd' }, e: { id: 'e' } });
  assert.deepEqual(r.usados.map(x => x.id).sort(), ['a', 'd'], 'X queda 1 y 1 (el hit más extremo); Y no tiene su caído leído');
  assert.equal(r.sinTexto, 1); assert.equal(r.porLeer, 1);
  const dos = [{ id: 'a', canal: 'Z', grupo: 'pego', o: 9 }, { id: 'b', canal: 'Z', grupo: 'pego', o: 5 }, { id: 'c', canal: 'Z', grupo: 'no', o: 0.1 }, { id: 'd', canal: 'Z', grupo: 'no', o: 0.2 }];
  assert.equal(g.parejos(dos, { a: {}, b: {}, c: {}, d: {} }).usados.length, 4, 'con 2 y 2 leídos entran los cuatro');
});

test('RASGOS: los cortes de cada rasgo (respuesta después de la mitad, nombra en 3 s, duda en 5 s)', () => {
  const de = (k, a) => g.RASGOS.find(x => x.clave === k).de(a);
  assert.equal(de('respuesta_tarde', { respuesta_seg: 50, segundos: 100 }), true); assert.equal(de('respuesta_tarde', { respuesta_seg: 49, segundos: 100 }), false); assert.equal(de('respuesta_tarde', { respuesta_seg: null, segundos: 100 }), false);
  assert.equal(de('nombra_pronto', { nombra_seg: 3 }), true); assert.equal(de('nombra_pronto', { nombra_seg: 4 }), false); assert.equal(de('nombra_pronto', { nombra_seg: null }), false);
  assert.equal(de('pregunta_pronto', { pregunta_seg: 5 }), true); assert.equal(de('pregunta_pronto', { pregunta_seg: 6 }), false);
  assert.equal(de('sin_pregunta', { pregunta_seg: null }), true); assert.equal(de('sin_pregunta', { pregunta_seg: 0 }), false);
});

test('cruza: cuenta cada rasgo en los que pegaron y en los que no, con su casualidad y en cuántos canales pasa', () => {
  const c = g.cruza(E12.lista, E12.leidos), r = k => c.rasgos.find(x => x.clave === k);
  assert.deepEqual(c.n, { pego: 12, no: 12 }); assert.equal(c.canales, 12);
  assert.deepEqual([r('abre_pregunta').pego, r('abre_pregunta').no], [{ con: 12, n: 12 }, { con: 0, n: 12 }]);
  assert.equal(r('abre_pregunta').lado, 'pego'); assert.ok(r('abre_pregunta').casualidad < 0.01); assert.deepEqual(r('abre_pregunta').canales, { a_favor: 12, en_contra: 0, de: 12 });
  assert.equal(r('abre_presenta').lado, 'no'); assert.deepEqual(r('abre_presenta').canales, { a_favor: 0, en_contra: 12, de: 12 });
  assert.equal(r('compara').sin_comparar, true, 'lo tienen todos: no hay con qué comparar'); assert.equal(r('compara').lado, null);
  assert.equal(r('giro').lado, null, 'igual en los dos grupos'); assert.equal(r('giro').apunta, null);
  assert.equal(r('respuesta_tarde').lado, 'pego');   // 50 de 60-71 s contra 10 de 90-101 s
  assert.deepEqual([r('habla_de_tu').pego.con, r('habla_de_tu').no.con, r('habla_de_tu').lado], [7, 5, null]); assert.ok(r('habla_de_tu').casualidad > 0.2);
});

test('cruza: los rasgos de número se comparan dentro de cada canal, no contra un corte de todos los videos', () => {
  const c = g.cruza(E12.lista, E12.leidos), r = k => c.rasgos.find(x => x.clave === k);
  assert.equal(r('dura').lado, 'no'); assert.equal(r('dura').dif, -30); assert.deepEqual([r('dura').pego.mediana, r('dura').no.mediana], [65.5, 95.5]); assert.deepEqual(r('dura').canales, { a_favor: 0, en_contra: 12, de: 12 });
  assert.equal(r('ritmo').lado, 'pego', 'las mismas palabras en menos tiempo'); assert.equal(r('ideas').sin_comparar, true);
  // La mitad de los canales hace videos de 50 s y la otra mitad de 150 s; en todos, el que pegó dura 8 s más
  const e = estudio(12); e.lista.forEach((x, i) => { e.leidos[x.id] = { ...e.leidos[x.id], segundos: (Math.floor(i / 2) < 6 ? 50 : 150) + (x.grupo === 'pego' ? 8 : 0) }; });
  const d = g.cruza(e.lista, e.leidos).rasgos.find(x => x.clave === 'dura');
  assert.equal(d.lado, 'pego', 'un corte en la mediana de todos daría 6 de 12 contra 6 de 12'); assert.equal(d.dif, 8); assert.deepEqual(d.canales, { a_favor: 12, en_contra: 0, de: 12 });
});

test('cruza: solo hay lado cuando por casualidad saldría menos de 5 de cada 100 veces', () => {
  const con = n => { const e = estudio(12); e.lista.forEach((x, i) => { e.leidos[x.id] = { ...e.leidos[x.id], giro: x.grupo === 'pego' ? true : Math.floor(i / 2) >= n }; }); return g.cruza(e.lista, e.leidos).rasgos.find(x => x.clave === 'giro'); };
  const cinco = con(5), seis = con(6);   // canales distintos: con 5, 2 de 32 arreglos (6 de cada 100); con 6, 2 de 64 (3 de cada 100)
  assert.ok(cinco.casualidad > 0.05 && cinco.casualidad < 0.08, String(cinco.casualidad)); assert.equal(cinco.lado, null); assert.equal(cinco.apunta, 'pego');
  assert.ok(seis.casualidad > 0.02 && seis.casualidad < 0.045, String(seis.casualidad)); assert.equal(seis.lado, 'pego');
});

test('cruza: quita la diferencia entre lectores antes de comparar', () => {
  const e = estudio(12); e.lista.forEach(x => { e.leidos[x.id] = { ...e.leidos[x.id], compara: x.grupo === 'pego' }; });
  assert.equal(g.cruza(e.lista, e.leidos).rasgos.find(x => x.clave === 'compara').lado, 'pego', 'sin saber quién leyó, la diferencia cuenta');
  e.lista.forEach(x => { e.leidos[x.id].lector = x.grupo === 'pego' ? 'A' : 'B'; });   // al lector A le tocaron todos los que pegaron, y él a todo le ve comparación
  const c = g.cruza(e.lista, e.leidos), r = c.rasgos.find(x => x.clave === 'compara');
  assert.equal(r.lado, null); assert.equal(r.apunta, null); assert.deepEqual([r.pego.con, r.no.con], [12, 0], 'las cuentas se enseñan tal cual'); assert.equal(c.lectores, 2);
});

test('cruza: dice qué tan fácil sale algún rasgo «claro» por pura suerte al mirar tantos a la vez', () => {
  const s = g.cruza(E12.lista, E12.leidos).suerte;
  assert.ok(s.rasgos >= 5 && s.rasgos < g.RASGOS.length, String(s.rasgos)); assert.ok(s.alguno > 0 && s.alguno < 1, String(s.alguno)); assert.ok(s.mejor < 0.05, String(s.mejor));
});

test('cruza y enTexto: cada hallazgo se prueba otra vez sin los canales muy chicos', () => {
  const e = estudio(16); e.lista.forEach((x, i) => { const k = Math.floor(i / 2); x.normal = k < 6 ? 500 : 50000; e.leidos[x.id] = { ...e.leidos[x.id], compara: x.grupo === 'pego' || k >= 6 }; });
  const c = g.cruza(e.lista, e.leidos), r = k => c.rasgos.find(x => x.clave === k);
  assert.equal(r('compara').lado, 'pego'); assert.equal(c.chicos.canales, 6);
  assert.equal(c.chicos.rasgos.compara.lado, null); assert.equal(c.chicos.rasgos.abre_pregunta.lado, 'pego');
  const t = g.enTexto(c, { ...e, armado: ARMADO });
  assert.match(t, /\*\*Usa una comparación con algo de todos los días:\*\* 16 de 16 de los que pegaron y 10 de 16 de los que no\.[^\n]*Sin los 6 canales muy chicos ya no es claro/);
  assert.match(t, /\*\*Abre con una pregunta:\*\*[^\n]*Sin los 6 canales muy chicos sigue claro\./);
  assert.match(t, /De los 16 canales, 6 son muy chicos/);
  assert.equal(g.cruza(E12.lista, E12.leidos).chicos, null, 'sin canales chicos no hay nada que probar otra vez');
});

test('enTexto: dos listas con sus cuentas, donde no se vio diferencia, los límites, y nada que suene a regla', () => {
  const t = g.enTexto(g.cruza(E12.lista, E12.leidos), { ...E12, armado: ARMADO }), parte = (desde, hasta) => t.slice(t.indexOf(desde), t.indexOf(hasta));
  assert.match(t, /^# Lo que tienen los guiones de los rivales que pegaron \(y los que no\)/); assert.match(t, /Armado el 22 dic 2026 \(hora del Pacífico\)/);
  assert.match(t, /Se compararon 12 videos que pegaron contra 12 que no, de 12 canales\./);
  const pegaron = parte('## Lo que tienen más los que pegaron', '## Lo que tienen más los que no pegaron (los errores a evitar)'), noPeg = parte('## Lo que tienen más los que no pegaron (los errores a evitar)', '## Donde no se vio');
  assert.match(pegaron, /- \*\*Abre con una pregunta:\*\* 12 de 12 de los que pegaron y 0 de 12 de los que no\. Pasa en 12 de 12 canales\. Por casualidad saldría así menos de 1 de cada 100 veces\./);
  assert.ok(!pegaron.includes('Abre presentando el tema') && !pegaron.includes('Dura más'));
  assert.match(noPeg, /- \*\*Abre presentando el tema \(«hoy te explico…»\):\*\* 12 de 12 de los que no pegaron y 0 de 12 de los que pegaron\. Pasa en 12 de 12 canales\./);
  assert.match(noPeg, /- \*\*Dura más:\*\* dentro del mismo canal, los que no pegaron duran en promedio 30 s más \(lo normal en ellos: 96 s; en los otros: 66 s\)\. Pasa en 12 de 12 canales\./);
  assert.ok(!noPeg.includes('Abre con una pregunta'));
  const tabla = parte('## Donde no se vio una diferencia clara (no quiere decir que no la haya)', '## De qué trataban');
  assert.match(tabla, /\| En los primeros 10 s habla de algo de quien lo ve \(«tu…»\) \| 7 de 12 \| 5 de 12 \| (49|50|51) de cada 100 \|/);
  assert.match(tabla, /No se pudo comparar \(lo tienen todos o ninguno\):[^\n]*Usa una comparación con algo de todos los días \(todos\)[^\n]*Se corta sin cierre \(ninguno\)/);
  assert.ok(!/\| Usa una comparación/.test(tabla), 'lo que no se pudo comparar no va en la tabla');
  assert.match(parte('## De qué trataban', '## Qué se notó'), /\| Vehículos \| 3 \| 0 \|/);
  assert.match(t, /de un rival no se ve cuánta gente se quedó viendo/i); assert.match(t, /Entre tantos rasgos, alguno puede salir por pura suerte/);
  assert.match(t, /Se miraron \d+ rasgos a la vez: aunque ninguno importara, en \d+ de cada 100 estudios como este saldría al menos uno «claro» por pura suerte/);
  assert.ok(!/\bregla/i.test(t)); assert.ok(!t.includes('undefined') && !t.includes('NaN'));
});

test('enTexto: enseña lo que se notó al leer, las vistas de cada video y qué canales no entraron; nunca cómo abre con las palabras guardadas', () => {
  const t = g.enTexto(g.cruza(E12.lista, E12.leidos), { ...E12, armado: ARMADO, fuera: [{ canal: 'Canal Grande', subs: 500000 }, { canal: 'Canal Chico', subs: 100 }] });
  assert.match(t, /## Qué se notó al leer[\s\S]*no son cuentas/);
  assert.match(t, /- \[Título P11aaaaaaaa\]\(https:\/\/youtu\.be\/P11aaaaaaaa\) · Canal 11 · 16 veces lo normal de su canal \(5,011 vistas\): Nota de P11aaaaaaaa/);
  assert.match(t, /\| Canal \| Video \| Veces lo normal de su canal \| Vistas \| Dura \| Abre con \|/);
  assert.ok(!t.includes(BUENA.abre_dice) && !t.includes('Cómo abre'), 'cómo abre cada video ajeno no se imprime: se parece demasiado a su frase');
  assert.match(t, /No entraron 2 canales en español de tu lista de rivales[^\n]*Entre ellos: Canal Grande, Canal Chico\./);
});

test('enTexto: con menos de 10 videos por grupo no afirma nada; con 10 ya sí', () => {
  const e9 = estudio(9), t = g.enTexto(g.cruza(e9.lista, e9.leidos), { ...e9, armado: ARMADO });
  assert.match(t, /Todavía no alcanza para decir nada: van 9 videos que pegaron y 9 que no; hacen falta 10 de cada grupo\./); assert.ok(!t.includes('## Lo que tienen más'));
  const e10 = estudio(10); assert.ok(g.enTexto(g.cruza(e10.lista, e10.leidos), { ...e10, armado: ARMADO }).includes('## Lo que tienen más los que pegaron'));
});

test('enTexto: con la lectura a medias tampoco afirma nada, aunque ya haya 10 de cada grupo', () => {
  const le = { ...E12.leidos }; delete le.P11aaaaaaaa;
  const c = g.cruza(E12.lista, le), t = g.enTexto(c, { lista: E12.lista, leidos: le, armado: ARMADO });
  assert.deepEqual(c.n, { pego: 11, no: 11 }); assert.equal(c.porLeer, 1);
  assert.match(t, /Todavía no se afirma nada: falta 1 video por leer/); assert.ok(!t.includes('## Lo que tienen más'));
  delete le.N11aaaaaaaa; assert.match(g.enTexto(g.cruza(E12.lista, le), { lista: E12.lista, leidos: le, armado: ARMADO }), /faltan 2 videos por leer/);
});

test('enTexto: dice cuántos videos leídos quedaron fuera y por qué', () => {
  const e = estudio(12); e.leidos.P00aaaaaaaa = { id: 'P00aaaaaaaa', sin_texto: true };
  const t = g.enTexto(g.cruza(e.lista, e.leidos), { ...e, armado: ARMADO });
  assert.match(t, /Se compararon 11 videos que pegaron contra 11 que no, de 11 canales\. Quedaron fuera 2 de los 24 leídos: 1 no tenía texto que leer y 1 salió para que su canal tuviera los mismos de cada grupo\./);
});

test('enTexto: una casualidad pegada al corte no se redondea al otro lado, y «lo que apunta» dice cuántos se esperarían ahí por pura suerte', () => {
  const c = g.cruza(E12.lista, E12.leidos); c.rasgos.find(x => x.clave === 'abre_pregunta').casualidad = 0.047;
  const h = c.rasgos.find(x => x.clave === 'habla_de_tu'); h.casualidad = 0.052; h.apunta = 'pego';
  const t = g.enTexto(c, { ...E12, armado: ARMADO });
  assert.match(t, /\*\*Abre con una pregunta:\*\*[^\n]*Por casualidad saldría así casi 5 de cada 100 veces\./);
  assert.match(t, /\*\*En los primeros 10 s habla de algo de quien lo ve \(«tu…»\):\*\* 7 de 12 de los que pegaron y 5 de 12 de los que no\.[^\n]*un poco más de 5 de cada 100 veces\./);
  assert.match(t, /## Lo que apunta, pero puede ser casualidad \(por probar\)\n\n[^\n]*por pura suerte se esperaría 1 en esta lista; hay 1\./);
});
