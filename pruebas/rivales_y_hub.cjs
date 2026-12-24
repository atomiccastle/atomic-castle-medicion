// Rivales en la página (sin filtro de temas desde el 20-dic-2026), el inicio del borrador y el Video Hub. Ejecutar con node --test pruebas/.
// Ninguna prueba usa servicios externos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const raiz = path.join(__dirname, '..');

// ── Rivales en la página ──
const html = fs.readFileSync(path.join(raiz, 'plantilla.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const tramo = (desde, hasta) => { const i = script.indexOf(desde), j = script.indexOf(hasta, i); if (i < 0 || j < 0) throw new Error('no encontré ' + desde); return script.slice(i, j); };
const p = vm.createContext({});
vm.runInContext(tramo('// ───────── Qué hacer con lo que pega ─────────', '// ───────── fin de qué hacer ─────────'), p);
const AHORA = Date.parse('2026-12-02T12:00:00Z');
const vid = (id, o) => ({ id, titulo: 'Título ' + id, canal: 'Canal ' + id, vistas: 30000000, idioma: 'es', tema: null, ...o });

test('un tema de tu banco que un rival sacó hace menos de 2 semanas: hazlo con otra pieza', () => {
  const r = p.recomiendaRival(vid('a', { tema: 6, outlier: 20, horas: 50 }), { ahora: AHORA });
  assert.equal(r.accion, 'otra_pieza');
  assert.match(r.texto, /Hazlo, pero con otra pieza: Canal a ya sacó este ángulo hace 2 días \(20× lo normal\)/);
  // con la fecha en vez de las horas
  assert.equal(p.recomiendaRival(vid('b', { tema: 6, outlier: 20, publicado: '2026-11-30T12:00:00Z' }), { ahora: AHORA }).accion, 'otra_pieza');
  assert.equal(p.recomiendaRival(vid('c', { tema: 6, outlier: 20, publicado: '2026-11-01T12:00:00Z' }), { ahora: AHORA }).accion, 'hacer');
});

test('en camino con un rival reciente: revisa que tu pieza no sea la misma (ya no «apúrate»)', () => {
  const r = p.recomiendaRival(vid('a', { tema: 11, outlier: 30, horas: 30 }), { tarjeta: { etapa: 'Guion', publicado: false }, ahora: AHORA });
  assert.equal(r.accion, 'en_camino');
  assert.match(r.texto, /revisa que tu pieza no sea la misma/);
  assert.doesNotMatch(r.texto, /apúrate/);
});

test('sin filtro de temas: un tema de tu banco que pega se recomienda sin avisos del filtro', () => {
  const r = p.recomiendaRival(vid('a', { tema: 4, outlier: 9, horas: 600 }), { ahora: AHORA });
  assert.equal(r.accion, 'hacer');
  assert.doesNotMatch(r.texto, /filtro/);
  const rv = { virales: [vid('viejo', { tema: 4, outlier: 900, horas: 600 }), vid('nuevo', { outlier: 50, horas: 10 })], recientes: [] };
  assert.deepEqual(JSON.parse(JSON.stringify(p.quePegaHoy(rv, null, { ahora: AHORA }).map(x => [x.video.id, x.rec.accion]))), [['viejo', 'hacer'], ['nuevo', 'agregar']]);
});

// ── El inicio del borrador (regla E, pregunta 4) ──
const jsProduccion = fs.readFileSync(path.join(raiz, 'ultron-worker/src/produccion.js'), 'utf8');
const w = vm.createContext({});
vm.runInContext(jsProduccion.slice(0, jsProduccion.indexOf('export class MemoriaProduccion')), w);
const orden = '001795940000000-' + '0'.repeat(8) + '-0000-0000-0000-' + '0'.repeat(12);
test('Ultron acepta la aprobación del inicio (inicio:<tarjeta>) y nada más', () => {
  const ok = { estado: 'aprobado', version: 2, fecha: '2026-12-02' };
  const c = valor => ({ clave: 'inicio:11', orden, valor });
  assert.equal(w.cambioValido(c(ok)), true);
  assert.equal(w.cambioValido(c({ ...ok, estado: 'cambios' })), true);
  for (const malo of [{ ...ok, estado: 'quizá' }, { ...ok, version: 0 }, { ...ok, version: 1.5 }, { ...ok, fecha: '2026-13-01' }, { ...ok, extra: 1 }, null, 'aprobado'])
    assert.equal(w.cambioValido(c(malo)), false, JSON.stringify(malo));
  assert.equal(w.cambioValido({ clave: 'inicio:abc', orden, valor: ok }), false);
});

const hub = vm.createContext({ REDES: ['facebook', 'instagram', 'tiktok', 'youtube'], valorProduccion: () => null, cambiaProduccion: () => {}, fechaProduccion: () => '2026-12-02', registrosProduccion: new Map() });
vm.runInContext(tramo('// ───────── Video Hub ─────────', '// ───────── fin del Video Hub (lógica) ─────────'), hub);
test('estado del inicio: aprobado solo para la misma versión del borrador', () => {
  assert.equal(hub.estadoInicio(null, 3), 'pendiente');
  assert.equal(hub.estadoInicio({ estado: 'aprobado', version: 3 }, 3), 'aprobado');
  assert.equal(hub.estadoInicio({ estado: 'aprobado', version: 2 }, 3), 'viejo');        // aprobaste otra versión
  assert.equal(hub.estadoInicio({ estado: 'cambios', version: 3 }, 3), 'cambios');
  assert.equal(hub.estadoInicio({ estado: 'cambios', version: 2 }, 3), 'pendiente');     // ya hay versión nueva: falta revisarla
});
test('los cuadros y la voz de los primeros 3 segundos', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(hub.cuadrosInicio({ total: 300, cada: 0.5, columnas: 20 }))).map(c => c.t), [0, 0.5, 1, 1.5, 2, 2.5, 3]);
  assert.equal(hub.cuadrosInicio({ total: 4, cada: 0.5 }).length, 4);
  assert.equal(hub.cuadrosInicio(null).length, 0);
  assert.equal(hub.fraseInicio([[0.1, 0.4, 'Tu'], [0.4, 0.9, 'lavadora'], [1, 2.6, 'camina.'], [3.2, 3.6, 'Pero']]), 'Tu lavadora camina.');
});

// ── Video Hub: lo que toca ahora ──
test('pasoHub: qué dice la barra y el botón de la lista en cada etapa', () => {
  const t = i => ({ i, n: 1, estado: 'espera' });
  assert.deepEqual({ ...hub.pasoHub(t(1), false) }, { ahora: 'Ahora: tu visto bueno al guion', boton: 'Revisar guion', trabaja: false });
  assert.equal(hub.pasoHub(t(4), false).boton, 'Revisar borrador');
  assert.equal(hub.pasoHub(t(8), false).boton, 'Publicar');
  const tr = hub.pasoHub(t(4), true);
  assert.equal(tr.boton, null); assert.equal(tr.trabaja, true); assert.match(tr.ahora, /Claude está trabajando/);
});
test('el guion que se escribe dice su paso y su avance, y la barra solo carga mientras la compu trabaja', () => {
  const t = { i: 1, n: 6, estado: 'espera' }, ahora = Date.parse('2026-12-02T13:30:00Z'), vivo = { cuando: ahora - 30000 }, muerto = { cuando: ahora - 9 * 60000 };
  const g = { id: 'g', n: 6, tipo: 'escribir_guion', estado: 'tomado', avance: 0.34, mensaje: 'Investigando los datos en internet · 12 búsquedas · 6 min' };
  const p = hub.pasoHub(t, g, vivo, ahora);
  assert.equal(p.ahora, 'Claude escribiendo el guion · 34 % · Investigando los datos en internet · 12 búsquedas · 6 min');
  assert.equal(p.avance, 0.34); assert.equal(p.trabaja, true); assert.equal(p.boton, null);
  assert.equal(hub.pasoHub(t, { ...g, avance: 0 }, vivo, ahora).avance, 0.04, 'aunque empiece en 0, se ve un poco de barra');
  assert.equal(hub.pasoHub(t, g, muerto, ahora).avance, null, 'en pausa no carga');
  assert.equal(hub.pasoHub(t, { ...g, estado: 'pendiente' }, vivo, ahora).avance, null, 'en fila no carga');
  assert.equal(hub.pasoHub(t, { ...g, estado: 'pendiente' }, vivo, ahora).ahora, 'Guion en fila');
  // se enseña el que ya trabaja aunque haya otro en fila
  const estado = { trabajos: [{ id: 'a', n: 6, tipo: 'subir_borrador', estado: 'pendiente' }, g, { id: 'v', n: 6, tipo: 'escribir_guion', estado: 'hecho' }, { id: 'o', n: 5, tipo: 'escribir_guion', estado: 'tomado' }] };
  assert.equal(hub.trabajoVisible(estado, 6).id, 'g');
  assert.equal(hub.trabajoVisible({ trabajos: [estado.trabajos[0]] }, 6).id, 'a');
  assert.equal(hub.trabajoVisible(estado, 9), null);
});

// ── Video Hub: recién publicados y cómo va cada red ──
test('recientesHub: los de los últimos 4 días, del más nuevo al más viejo', () => {
  const ahora = Date.parse('2026-12-02T08:00:00Z');
  const vs = [{ nombre: 'Viejo', publicado: '2026-11-20T12:00:00Z' }, { nombre: 'Camión', publicado: '2026-11-29T19:11:00Z' }, { nombre: 'Serie', publicado: '2026-12-01T04:25:00Z' }, { nombre: 'Sin fecha' }];
  assert.deepEqual(hub.recientesHub(vs, ahora).map(v => v.nombre), ['Serie', 'Camión']);
  assert.deepEqual(hub.recientesHub(vs, ahora, 2).map(v => v.nombre), ['Serie']);
});
test('vecesPorRed: cada red donde está el video, con sus veces lo normal o pendiente', () => {
  const v = { redes: { facebook: { evaluacion: { estado: 'evaluado', veces: 1.6 } }, tiktok: { evaluacion: { estado: 'pendiente' } }, youtube: { evaluacion: { estado: 'evaluado', veces: 3 } } } };
  assert.deepEqual(JSON.parse(JSON.stringify(hub.vecesPorRed(v, ['facebook', 'instagram', 'tiktok', 'youtube']))), [{ red: 'facebook', veces: 1.6 }, { red: 'tiktok', veces: null }, { red: 'youtube', veces: 3 }]);
});

// ── Banco: lo que agregaste sale arriba («Llegando a tu banco») hasta que GitHub lo pasa (2-dic-2026) ──
test('esperandoBanco: junta lo de Ultron y lo de este aparato, sin repetir ni lo que ya llegó', () => {
  const temas = [{ n: 26, tema: 'Licuadora' }];
  const remotos = [{ id: 'a1', tema: 'How Do Antibiotics Work Inside Your Body?', de_donde: 'Rivales · Canal · abc123XYZ', numero: '2M vistas', cuando: '2026-12-02T13:00:00Z' },
    { id: 'a2', tema: 'licuadora', cuando: '2026-12-02T12:00:00Z' }];
  const locales = {
    'riv:abc123XYZ': { nuevo: { tema: 'How do antibiotics work inside your body?' }, cuando: '2026-12-02T13:00:01Z' },
    't:la tostadora': { nuevo: { tema: 'La tostadora', de_donde: 'Idea tuya (Video Hub)' }, cuando: '2026-12-02T13:05:00Z' },
    'n7': { n: 7, estado: 'escogido', cuando: '2026-12-02T13:06:00Z' },
    't:viejo': { nuevo: { tema: 'Ya pasó hace días' }, cuando: '2026-11-20T10:00:00Z' } };
  const r = JSON.parse(JSON.stringify(hub.esperandoBanco(temas, locales, remotos, '2026-12-01T06:39:45.808Z')));
  assert.deepEqual(r.map(x => x.tema), ['La tostadora', 'How Do Antibiotics Work Inside Your Body?']);
  assert.equal(r[1].de_donde, 'Rivales · Canal · abc123XYZ');
  // sin Ultron (todavía no contesta) sale lo de este aparato al instante
  assert.equal(hub.esperandoBanco(temas, locales, null, '2026-12-01T06:39:45.808Z').length, 2);
  assert.equal(hub.esperandoBanco([], {}, null).length, 0);
});
test('esperandoBanco: conserva el número que dio Ultron', () => {
  const r = hub.esperandoBanco([], { 'riv:x': { nuevo: { tema: 'La cafetera', n: 28 }, cuando: '2026-12-02T14:00:00Z' } }, [{ tema: 'El dron', n: 29, cuando: '2026-12-02T14:01:00Z' }, { tema: 'Sin número' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(r.map(x => [x.tema, x.n]))), [['El dron', 29], ['La cafetera', 28], ['Sin número', null]]);
});

// ── Video Hub: el proceso de cada trabajo, paso por paso (2-dic-2026) ──
test('procesoTrabajo: en fila espera a la compu y dice qué espera', () => {
  const ahora = Date.parse('2026-12-02T13:30:00Z'), vivo = { cuando: ahora - 30000 }, muerto = { cuando: ahora - 9 * 60000 };
  const g = { id: 'g', n: 27, tipo: 'guardar_guion', estado: 'pendiente', creado: ahora - 3 * 60000, avance: 0 };
  const p = hub.procesoTrabajo(g, vivo, ahora, [g]);
  assert.equal(p.enFila, true); assert.equal(p.avance, null); assert.equal(p.lleva, '3 min');
  assert.deepEqual(JSON.parse(JSON.stringify(p.pasos.map(s => s.estado))), ['ahora', 'falta', 'falta', 'falta', 'falta']);
  assert.equal(p.pasos[0].detalle, 'Tu compu lo toma en menos de un minuto');
  assert.equal(p.pasos.at(-1).texto, 'Pasa a Voz');
  const otro = { id: 'e', n: 6, tipo: 'escribir_guion', estado: 'tomado', creado: ahora - 6e5, tomado: ahora - 5e5, avance: 0.3 };
  assert.match(hub.procesoTrabajo(g, vivo, ahora, [g, otro]).pasos[0].detalle, /^Antes termina otro trabajo: Claude escribe el guion/);
  const render = { id: 'r', n: 5, tipo: 'render_final', estado: 'tomado', avance: 0.5 };
  assert.equal(hub.procesoTrabajo(g, vivo, ahora, [g, render]).pasos[0].detalle, 'Tu compu lo toma en menos de un minuto', 'el render va en la otra fila');
  const enPausa = hub.procesoTrabajo(g, muerto, ahora, [g]);
  assert.equal(enPausa.pausa, true); assert.equal(enPausa.pasos[0].estado, 'pausa'); assert.match(enPausa.pasos[0].detalle, /no responde/);
  const tomadoPausa = hub.procesoTrabajo({ ...g, estado: 'tomado', tomado: ahora - 6e5, avance: 0.4, mensaje: 'Escribiendo' }, muerto, ahora, []);
  assert.equal(tomadoPausa.pasos.find(s => s.estado === 'pausa').detalle, 'Tu compu no responde desde hace 9 min: sigue cuando vuelva'); assert.equal(tomadoPausa.avance, null);
});
test('procesoTrabajo: tomado marca los pasos hechos, el de ahora con el mensaje de la compu, y cuánto lleva', () => {
  const ahora = Date.parse('2026-12-02T13:30:00Z'), vivo = { cuando: ahora - 30000 };
  const tr = { id: 'e', n: 6, tipo: 'escribir_guion', estado: 'tomado', creado: ahora - 9 * 60000, tomado: ahora - 8 * 60000, avance: 0.34, mensaje: 'Investigando los datos en internet · 3 ayudantes · 8 min' };
  const p = hub.procesoTrabajo(tr, vivo, ahora, [tr]);
  assert.deepEqual(JSON.parse(JSON.stringify(p.pasos.map(s => s.estado))), ['hecho', 'hecho', 'hecho', 'hecho', 'hecho', 'ahora', 'falta', 'falta', 'falta', 'falta']);
  assert.equal(p.pasos[5].texto, 'Investiga cada dato con su fuente');
  assert.equal(p.pasos[5].detalle, tr.mensaje);
  assert.equal(p.paso, 6); assert.equal(p.total, 10); assert.equal(p.avance, 0.34); assert.equal(p.lleva, '8 min'); assert.equal(p.tarda, '15 a 20 min');
  // el mensaje que solo repite el paso no se escribe dos veces
  const r = hub.procesoTrabajo({ ...tr, tipo: 'render_final', avance: 0.97, mensaje: 'Armando el video final' }, vivo, ahora, []);
  assert.equal(r.pasos.find(s => s.estado === 'ahora').texto, 'Arma el video final');
  const g = hub.procesoTrabajo({ id: 'g', n: 1, tipo: 'guardar_guion', estado: 'tomado', tomado: ahora, avance: 0.4, mensaje: 'Escribiendo tus 4 cambios en antibioticos.md' }, vivo, ahora, []);
  assert.equal(g.pasos.find(s => s.estado === 'ahora').texto, 'Escribe tus cambios en el archivo');
  assert.equal(g.lleva, 'menos de 1 min');
  assert.equal(hub.procesoTrabajo({ id: 'x', n: 1, tipo: 'raro', estado: 'tomado', avance: 0 }, vivo, ahora, []).que, 'Claude trabaja en tu compu');
});
test('pasoHub con un trabajo dice en qué paso va y si está en fila', () => {
  const ahora = Date.parse('2026-12-02T13:30:00Z'), vivo = { cuando: ahora - 30000 }, t = { i: 1, n: 6, estado: 'espera' };
  const g = { id: 'g', n: 6, tipo: 'guardar_guion', estado: 'pendiente', creado: ahora - 60000, avance: 0 };
  const p = hub.pasoHub(t, g, vivo, ahora);
  assert.equal(p.sub, 'En fila · lleva 1 min'); assert.equal(p.espera, true); assert.equal(p.avance, null);
  assert.equal(hub.pasoHub(t, { ...g, estado: 'tomado', tomado: ahora, avance: 0.7 }, vivo, ahora).sub, 'Paso 4 de 5 · lleva menos de 1 min');
});

// ── Video Hub: la voz ──
test('caracteresVoz cuenta lo que lee la voz (cada párrafo en su renglón) y datosVoz lo dice corto', () => {
  const par = [[{ id: 'p1f1', texto: 'Hola.' }, { id: 'p1f2', texto: 'Dos.' }], [{ id: 'p2f1', texto: 'Tres.' }]];
  assert.equal(hub.caracteresVoz(par), 'Hola. Dos.\nTres.'.length);
  assert.equal(hub.datosVoz({ duracion: 171.4, palabras: 508, ppm: 178, creditos: 2738, version: 2 }), '2:51 · 508 palabras · 178 por minuto · 2,738 créditos · versión 2 del guion');
  assert.equal(hub.datosVoz(null), '');
  assert.equal(hub.datosVoz({ duracion: 169.7, palabras: 506, ppm: 179, acelera: 1.07 }), '2:50 · 506 palabras · 179 por minuto (acelerada 7 %)');
  assert.equal(hub.textoTrabajo({ tipo: 'generar_voz', estado: 'pendiente' }, { cuando: Date.now() }, Date.now()), 'Voz en fila');
  assert.equal(hub.procesoTrabajo({ id: 'v', n: 27, tipo: 'generar_voz', estado: 'tomado', tomado: Date.now(), avance: 0.1 }, { cuando: Date.now() }, Date.now(), []).pasos.find(s => s.estado === 'ahora').texto, 'ElevenLabs genera la voz (una sola toma)');
});

test('las escenas en el hub: su tramo y el resumen (cuántas, cuánto duran y las largas)', () => {
  assert.equal(hub.tramoEscena({ t0: 3.8, t1: 69.7 }), '0:03–1:09');
  assert.equal(hub.resumenEscenas({ duracion: 170.3, escenas: [{ t0: 0, t1: 3.8 }, { t0: 3.8, t1: 13.2 }, { t0: 13.2, t1: 20, aproximada: true }] }), '3 escenas en 2:50 · 1 larga (más de 8 s) · 1 con el tiempo aproximado');
  assert.equal(hub.resumenEscenas(null), '');
  assert.equal(hub.textoTrabajo({ tipo: 'armar_escenas', estado: 'tomado' }, { cuando: Date.now() }, Date.now()), 'Armando tus escenas');
});

test('recorteCuadro: dónde cae el cuadro de cada escena en la hoja', () => {
  const c = { columnas: 6, filas: 5, total: 30 };
  assert.deepEqual(JSON.parse(JSON.stringify(hub.recorteCuadro(c, 1))), { tam: '600% 500%', pos: '0% 0%' });
  assert.deepEqual(JSON.parse(JSON.stringify(hub.recorteCuadro(c, 8))), { tam: '600% 500%', pos: '20% 25%' });
  assert.deepEqual(JSON.parse(JSON.stringify(hub.recorteCuadro(c, 30))), { tam: '600% 500%', pos: '100% 100%' });
  assert.equal(hub.recorteCuadro(c, 31), null); assert.equal(hub.recorteCuadro(null, 1), null);
  assert.equal(hub.recorteCuadro({ columnas: 6, filas: 1, total: 2 }, 2).pos, '20% 0%');
});

test('un trabajo que cancelaste sigue en curso como «cancelando» hasta que la compu lo detiene', () => {
  const ahora = Date.now(), vivo = { cuando: ahora - 10000 };
  const tr = { id: 'c', n: 27, tipo: 'cuadros_escenas', estado: 'cancelando', tomado: ahora - 60000, avance: 0.3 };
  assert.equal(hub.textoTrabajo(tr, vivo, ahora), 'Cancelando: tu compu lo detiene');
  assert.equal(hub.procesoTrabajo(tr, vivo, ahora, []).cancelando, true);
  assert.equal(hub.trabajosDe({ trabajos: [tr, { id: 'v', n: 27, estado: 'cancelado' }] }, 27).length, 1);
  assert.equal(hub.estadoRender([{ n: 5, tipo: 'render_final', estado: 'cancelado' }], 5).cortado, true, 'un render cancelado se puede seguir');
});
