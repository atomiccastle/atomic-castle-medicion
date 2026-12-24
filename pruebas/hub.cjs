// Video Hub (parte 1). Ejecutar con node --test pruebas/. Ninguna prueba usa servicios externos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const raiz = path.join(__dirname, '..');

// ── Ultron: las llaves hub:<n> en la memoria de producción ──
const jsProduccion = fs.readFileSync(path.join(raiz, 'ultron-worker/src/produccion.js'), 'utf8');
const v = vm.createContext({});
vm.runInContext(jsProduccion.slice(0, jsProduccion.indexOf('export class MemoriaProduccion')), v);
const orden = '001795940000000-' + '0'.repeat(8) + '-0000-0000-0000-' + '0'.repeat(12);
const c = (clave, valor) => ({ clave, orden, valor });

test('ultron acepta tarjetas del hub', () => {
  const ok = { nombre: 'La olla exprés', etapa: 'guion', estado: 'espera', creado: '2026-11-29' };
  assert.equal(v.cambioValido(c('hub:12', ok)), true);
  assert.equal(v.cambioValido(c('hub:12', { ...ok, publicado: true, borrado: false })), true);
  assert.equal(v.cambioValido(c('hub:12', { ...ok, etapa: 'montaje' })), false);
  assert.equal(v.cambioValido(c('hub:12', { ...ok, estado: 'otro' })), false);
  assert.equal(v.cambioValido(c('hub:12', { ...ok, nombre: '' })), false);
  assert.equal(v.cambioValido(c('hub:12', { ...ok, nombre: 'x'.repeat(121) })), false);
  assert.equal(v.cambioValido(c('hub:12', { ...ok, creado: '2026-13-40' })), false);
  assert.equal(v.cambioValido(c('hub:12', { ...ok, extra: 1 })), false);
  assert.equal(v.cambioValido(c('hub:abc', ok)), false);
  assert.equal(v.cambioValido(c('fecha:12:youtube', '2026-12-02')), true);   // lo de antes sigue igual
});


// ── Negocio: ingresos y gastos (dinero:<id>) ──
test('ultron acepta ingresos y gastos válidos y rechaza los raros', () => {
  const ing = { tipo: 'ingreso', fecha: '2026-11-28', monto: 8000, red: 'tiktok', nota: 'Recompensas de noviembre' };
  const gas = { tipo: 'gasto', fecha: '2026-11-01', monto: 10000, para: 'suscripcion', nota: 'Claude Max', cada_mes: true, hasta: '' };
  assert.equal(v.cambioValido(c('dinero:a1b2c3', ing)), true);
  assert.equal(v.cambioValido(c('dinero:a1b2c3', gas)), true);
  assert.equal(v.cambioValido(c('dinero:a1b2c3', { ...gas, hasta: '2027-03-31' })), true);
  assert.equal(v.cambioValido(c('dinero:a1b2c3', { ...ing, borrado: true })), true);
  for (const malo of [{ ...ing, monto: 0 }, { ...ing, monto: -5 }, { ...ing, monto: 10.5 }, { ...ing, monto: 100000001 }, { ...ing, red: 'twitter' },
    { ...gas, para: 'comida' }, { ...ing, nota: 'x'.repeat(201) }, { ...ing, fecha: '2026-13-01' }, { ...ing, tipo: 'regalo' }, { ...gas, hasta: 'mañana' }, { ...ing, extra: 1 }, { ...ing, cada_mes: true }])
    assert.equal(v.cambioValido(c('dinero:a1b2c3', malo)), false, JSON.stringify(malo));
  assert.equal(v.cambioValido(c('dinero:a b', ing)), false);
  assert.equal(v.cambioValido(c('dinero:' + 'x'.repeat(30), ing)), false);
});

// ── La página: el bloque del Video Hub, con la memoria de producción hecha sobre un Map ──
const html = fs.readFileSync(path.join(raiz, 'plantilla.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const tramo = (desde, hasta) => { const i = script.indexOf(desde), j = script.indexOf(hasta, i); if (i < 0 || j < 0) throw new Error('no encontré ' + desde); return script.slice(i, j); };
function pagina() {
  const registrosProduccion = new Map();
  // memoria: la vista de los valores (como valorProduccion), para leer y sembrar fechas en las pruebas
  const memoria = { get: k => registrosProduccion.get(k)?.valor, set: (k, valor) => registrosProduccion.set(k, { valor }) };
  const ctx = vm.createContext({ REDES: ['facebook', 'instagram', 'tiktok', 'youtube'], memoria, registrosProduccion,
    valorProduccion: (k, d) => registrosProduccion.get(k)?.valor ?? d, cambiaProduccion: (k, valor) => registrosProduccion.set(k, { valor }), fechaProduccion: () => '2026-11-29' });
  // las «const» del bloque no quedan en el contexto: se pasan a mano
  vm.runInContext(tramo('// ───────── Video Hub ─────────', '// ───────── fin del Video Hub (lógica) ─────────') + '\nObject.assign(globalThis, { ETAPAS, textoEstado, avanzaEtapa, regresaEtapa, PASOS_LUGAR });', ctx);
  return ctx;
}
const banco = temas => ({ ideas: { temas } });

test('crea una tarjeta en Idea y no la duplica', () => {
  const p = pagina();
  p.creaVideoHub({ n: 7, tema: 'La olla exprés' });
  p.creaVideoHub({ n: 7, tema: 'La olla exprés' });
  assert.equal(p.videosHub(banco([])).length, 1);
  p.avanzaEtapa(7);
  p.creaVideoHub({ n: 7, tema: 'La olla exprés' });
  const [t] = p.videosHub(banco([]));
  assert.equal(t.etapa, 'guion');
  assert.equal(t.i, 1);
  assert.equal(t.estado, 'espera');
  assert.equal(t.creado, '2026-11-29');
});

test('avanza, regresa y se publica', () => {
  const p = pagina();
  p.creaVideoHub({ n: 3, tema: 'El flexómetro' });
  p.regresaEtapa(3);
  assert.equal(p.videosHub(banco([]))[0].etapa, 'idea');
  for (let k = 0; k < 8; k++) p.avanzaEtapa(3);
  assert.equal(p.videosHub(banco([]))[0].etapa, 'publicar');
  p.avanzaEtapa(3);
  assert.equal(p.memoria.get('hub:3').publicado, true);
  assert.equal(p.memoria.get('hub:3').estado, 'listo');
  assert.equal(p.videosHub(banco([])).length, 0);
});

test('borrar la saca del hub y crearla otra vez la regresa en Idea', () => {
  const p = pagina();
  p.creaVideoHub({ n: 5, tema: 'El gato hidráulico' }); p.avanzaEtapa(5); p.borraVideoHub(5);
  assert.equal(p.videosHub(banco([])).length, 0);
  p.creaVideoHub({ n: 5, tema: 'El gato hidráulico' });
  assert.equal(p.videosHub(banco([]))[0].etapa, 'idea');
});

test('ordena por fecha de publicación', () => {
  const p = pagina();
  p.creaVideoHub({ n: 1, tema: 'Sin fecha' });
  p.creaVideoHub({ n: 3, tema: 'Tres' });
  p.creaVideoHub({ n: 9, tema: 'Nueve' });
  p.memoria.set('fecha:9:youtube', '2026-12-02');
  p.memoria.set('fecha:3:instagram', '2026-12-05');
  p.memoria.set('fecha:3:tiktok', '');
  assert.deepEqual(Array.from(p.videosHub(banco([])), t => t.n), [9, 3, 1]);
  assert.equal(p.videosHub(banco([]))[0].publica, '2026-12-02');
  assert.equal(p.videosHub(banco([]))[2].publica, null);
});

test('conserva el nombre si el tema sale del banco', () => {
  const p = pagina();
  p.creaVideoHub({ n: 7, tema: 'La olla exprés' });
  assert.equal(p.videosHub(banco([]))[0].nombre, 'La olla exprés');
});

test('textoEstado da los textos de cada estado', () => {
  const p = pagina();
  assert.deepEqual(['espera', 'trabaja', 'pregunta', 'listo'].map(estado => p.textoEstado({ estado })),
    ['Espera tu visto bueno', 'Claude trabajando', 'Claude te pregunta algo', 'Publicado']);
  assert.equal(p.ETAPAS.length, 9);
  assert.deepEqual(Array.from(p.ETAPAS, e => e[1]), ['Idea', 'Guion', 'Voz', 'Escenas', 'Borrador', 'Render final', 'Miniatura', 'Texto', 'Publicar']);
});

// ── La navegación: qué pestaña de abajo se prende y en qué orden se desliza ──
function navegacion() {
  const ctx = vm.createContext({});
  vm.runInContext(tramo('// ───────── Navegación de abajo ─────────', '// ───────── fin de la navegación de abajo ─────────') + '\nObject.assign(globalThis, { ORDEN_DESLIZAR });', ctx);
  return ctx;
}
test('pestanaDe prende la pestaña de abajo correcta, también con enlaces viejos', () => {
  const n = navegacion();
  const casos = { inicio: 'inicio', red: 'inicio', hub: 'hub', videos: 'hub', video: 'hub', comparar: 'hub', pruebas: 'hub', rivales: 'rivales', metas: 'mas', ultron: 'mas', comentarios: 'mas', mas: 'mas',
    // las herramientas del video viven en el hub
    ideas: 'hub', buscar: 'hub', aciertos: 'hub', titulo: 'hub', miniatura: 'hub', palabras: 'hub', calendario: 'hub', horas: 'hub', grabacion: 'hub' };
  for (const [vista, pestana] of Object.entries(casos)) assert.equal(n.pestanaDe(vista), pestana, vista);
});
test('deslizar recorre el inicio, el hub con sus pestañas, rivales y más', () => {
  assert.deepEqual(Array.from(navegacion().ORDEN_DESLIZAR), ['inicio', 'hub', 'videos', 'comparar', 'pruebas', 'rivales', 'mas']);
});

// ── Inicio: los videos que más suben en la última hora ──
function inicio() {
  const ctx = vm.createContext({ REDES: ['facebook', 'instagram', 'tiktok', 'youtube'] });
  vm.runInContext(tramo('// ───────── Tus videos ahora ─────────', '// ───────── fin de tus videos ahora ─────────'), ctx);
  return ctx;
}
const vid = (nombre, redes) => ({ nombre, redes: { facebook: null, instagram: null, tiktok: null, youtube: null, ...redes } });
test('videosAhora suma las redes y ordena de mayor a menor', () => {
  const d = { videos: [vid('A', { facebook: { hora: { cambio: 10 } }, tiktok: { hora: { cambio: 5 } } }), vid('B', { youtube: { hora: { cambio: 30 } } }), vid('C', { instagram: { vistas: 9 } })] };
  const i = inicio();
  assert.deepEqual(JSON.parse(JSON.stringify(i.videosAhora(d))), [{ nombre: 'B', sube: 30 }, { nombre: 'A', sube: 15 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(i.videosAhora(d, 1))), [{ nombre: 'B', sube: 30 }]);
});
test('videosAhora no trae nada si ninguno sube', () => {
  const d = { videos: [vid('A', { facebook: { hora: { cambio: 0 } } }), vid('B', {})] };
  assert.equal(inicio().videosAhora(d).length, 0);
});

// ── Revisión final ──
test('crear en un aparato sin copia no pisa la tarjeta que ya existe en Ultron', () => {
  const llamadas = [];
  const registrosProduccion = new Map();
  const ctx = vm.createContext({ REDES: [], registrosProduccion, fechaProduccion: () => '2026-11-29',
    valorProduccion: (k, d) => registrosProduccion.get(k)?.valor ?? d,
    cambiaProduccion: (k, valor, importar = false) => { llamadas.push({ k, importar }); registrosProduccion.set(k, { valor }); } });
  vm.runInContext(tramo('// ───────── Video Hub ─────────', '// ───────── fin del Video Hub (lógica) ─────────'), ctx);
  ctx.creaVideoHub({ n: 7, tema: 'La olla exprés' });
  assert.deepEqual(llamadas[0], { k: 'hub:7', importar: true });   // «solo si no existe»: Ultron conserva la que ya avanzó
  ctx.borraVideoHub(7);
  ctx.creaVideoHub({ n: 7, tema: 'La olla exprés' });
  assert.deepEqual(llamadas.at(-1), { k: 'hub:7', importar: false });   // la borraste aquí: crearla otra vez sí la reemplaza
});

test('el banco nunca vuelve a usar el número de un tema que ya salió', () => {
  const js = fs.readFileSync(path.join(raiz, 'banco_al_dia.js'), 'utf8');
  const i = js.indexOf('function siguienteN('), j = js.indexOf('\n}\n', i);
  assert.ok(i >= 0, 'falta siguienteN en banco_al_dia.js');
  const b = vm.createContext({}); vm.runInContext(js.slice(i, j + 2), b);
  const banco = { temas: [{ n: 3 }, { n: 5 }], descartados: [{ n: 4 }], hechos: [{ tema: 'X' }], ultimo_n: 24 };
  assert.equal(b.siguienteN(banco), 25);
  assert.equal(banco.ultimo_n, 25);
  assert.equal(b.siguienteN({ temas: [{ n: 30 }], descartados: [] }), 31);   // sin contador: el más alto que hay
});

// ── Parte 2: el estado de la compu y el trabajo de cada tarjeta ──
test('estadoCompu dice si la compu está lista, trabajando o no responde', () => {
  const p = pagina(), ahora = Date.parse('2026-11-29T12:00:00Z'), min = m => ahora - m * 60000;
  const ver = l => JSON.parse(JSON.stringify(p.estadoCompu(l, ahora)));
  assert.deepEqual(ver(null), { texto: 'Tu compu todavía no se ha conectado', tono: 'nada' });
  assert.deepEqual(ver({ cuando: min(1), trabajo: null }), { texto: 'Tu compu está lista', tono: 'ok' });
  assert.deepEqual(ver({ cuando: min(1), trabajo: 't1' }), { texto: 'Tu compu está trabajando', tono: 'trabaja' });
  assert.deepEqual(ver({ cuando: min(7), trabajo: null }), { texto: 'Tu compu no responde desde hace 7 min', tono: 'mal' });
  assert.deepEqual(ver({ cuando: min(150), trabajo: 't1' }), { texto: 'Tu compu no responde desde hace 2 h', tono: 'mal' });
});
test('trabajoDe da el trabajo en curso de una tarjeta, no los terminados', () => {
  const p = pagina();
  const estado = { trabajos: [{ id: 'c', n: 7, estado: 'hecho' }, { id: 'b', n: 7, estado: 'tomado' }, { id: 'a', n: 3, estado: 'pendiente' }] };
  assert.equal(p.trabajoDe(estado, 7).id, 'b');
  assert.equal(p.trabajoDe(estado, 3).id, 'a');
  assert.equal(p.trabajoDe({ trabajos: [{ id: 'c', n: 7, estado: 'hecho' }] }, 7), null);
  assert.equal(p.trabajoDe(null, 7), null);
});

test('mandarAClaude: ya mandado y sin notas nuevas no vuelve a ofrecer el botón', () => {
  const p = pagina(), T = 1000;
  const nota = (id, creado, extra = {}) => ({ id, creado, actualizado: creado, estado: 'pendiente', ...extra });
  const corrige = (estado, creado = T, n = 15) => ({ id: 'j' + estado, n, tipo: 'corregir_borrador', estado, creado });
  const ver = (pend, trabajos) => { const r = p.mandarAClaude(pend, trabajos, 15); return { boton: r.boton, nuevas: r.nuevas, ultimo: r.ultimo?.id || null }; };
  const viejas = [nota('a', 500), nota('b', 900)];
  // nunca se mandó: sale el botón con todas
  assert.deepEqual(ver(viejas, []), { boton: true, nuevas: 2, ultimo: null });
  // ya se mandó (Claude preguntó, terminó o está trabajando) y no hay notas nuevas: no sale
  for (const e of ['pregunta', 'hecho', 'tomado', 'pendiente']) assert.deepEqual(ver(viejas, [corrige(e)]), { boton: false, nuevas: 0, ultimo: 'j' + e });
  // agregas una nota después de mandarlo: vuelve a salir (cuenta solo la nueva)
  assert.deepEqual(ver([...viejas, nota('c', 1500)], [corrige('pregunta')]), { boton: true, nuevas: 1, ultimo: 'jpregunta' });
  // reabres una hecha después de mandarlo: también cuenta como nueva
  assert.deepEqual(ver([...viejas, nota('d', 200, { estado: 'reabierta', actualizado: 1600 })], [corrige('hecho')]), { boton: true, nuevas: 1, ultimo: 'jhecho' });
  // si el trabajo falló o se interrumpió, Claude no las corrigió: se puede volver a mandar
  for (const e of ['error', 'interrumpido']) assert.equal(ver(viejas, [corrige(e)]).boton, true);
  // el trabajo de otra tarjeta, o uno que no es de corregir, no cuenta
  assert.equal(ver(viejas, [corrige('hecho', T, 7), { id: 'x', n: 15, tipo: 'subir_borrador', estado: 'hecho', creado: T }]).boton, true);
  // vale el más nuevo (los trabajos vienen del más nuevo al más viejo)
  assert.deepEqual(ver(viejas, [corrige('pregunta', 950), corrige('error', 400)]), { boton: false, nuevas: 0, ultimo: 'jpregunta' });
  // sin notas pendientes nunca sale
  assert.equal(ver([], []).boton, false);
});

test('textoTrabajo pone en pausa el trabajo si la compu no responde', () => {
  const p = pagina(), ahora = Date.parse('2026-11-29T12:00:00Z');
  const vivo = { cuando: ahora - 60000, trabajo: 'b' }, muerto = { cuando: ahora - 9 * 60000, trabajo: 'b' };
  assert.equal(p.textoTrabajo({ estado: 'tomado', avance: 0.45 }, vivo, ahora), 'Claude trabajando · 45 %');
  assert.equal(p.textoTrabajo({ estado: 'pendiente', avance: 0 }, vivo, ahora), 'Claude trabajando (en fila)');
  assert.equal(p.textoTrabajo({ estado: 'tomado', avance: 0.45 }, muerto, ahora), 'En pausa: tu compu no responde');
  assert.equal(p.textoTrabajo({ estado: 'pendiente', avance: 0 }, null, ahora), 'En pausa: tu compu no responde');
});

test('ultimoArchivo da el último borrador de la tarjeta', () => {
  const p = pagina();
  const estado = { archivos: [{ n: 7, tipo: 'audio', version: 2, clave: 'a' }, { n: 7, tipo: 'borrador', version: 3, clave: 'b' }, { n: 8, tipo: 'borrador', version: 9, clave: 'c' }] };
  assert.equal(p.ultimoArchivo(estado, 7, 'borrador').clave, 'b');
  assert.equal(p.ultimoArchivo(estado, 9, 'borrador'), null);
  assert.equal(p.ultimoArchivo(null, 7, 'borrador'), null);
});

// ── Parte 3: el editor de notas ──
const palabras = [[0, 0.5, 'Avientas'], [0.5, 0.7, 'tu'], [0.7, 1.1, 'bolsa'], [1.1, 1.3, 'al'], [1.3, 2.0, 'camión,'], [2.0, 2.4, 'y'], [2.4, 3.0, 'en'], [3.0, 3.6, 'segundos'], [3.6, 4.2, 'desaparece.'], [12, 12.5, 'La'], [12.5, 13.2, 'tolva.']];
const escenasP = [{ name: 'Gancho', t0: 0, t1: 4.9 }, { name: 'Bolsas', t0: 4.9, t1: 12 }, { name: 'La tolva', t0: 12, t1: 27 }];
test('escenaEn y fraseEn dicen dónde está y qué se oye', () => {
  const p = pagina();
  assert.equal(p.escenaEn(escenasP, 13).name, 'La tolva');
  assert.equal(p.escenaEn(escenasP, 99), null);
  assert.equal(p.fraseEn(palabras, 1.2), 'Avientas tu bolsa al camión, y en segundos desaparece.');
  assert.equal(p.fraseEn([], 3), '');
});
test('sugerenciasUltron: gancho lento, silencio al final y escenas largas', () => {
  const p = pagina();
  const s = JSON.parse(JSON.stringify(p.sugerenciasUltron({ escenas: escenasP, words: palabras, duracion: 30 })));
  assert.deepEqual(s, [
    { t: 0, para: 'Guion', texto: 'El gancho tarda: la primera frase dura 4.2 s; que se entienda en menos de 3 s.' },
    { t: 12, para: 'Animación', texto: 'Escena de 15 s («La tolva»): revisa que no haya planos quietos de más de 3 s.' },
    { t: 13.2, para: 'Audio', texto: 'Silencio al final: 16.8 s sin voz.' },
  ]);
  assert.equal(p.sugerenciasUltron({ escenas: [{ name: 'A', t0: 0, t1: 5 }], words: [[0, 1, 'Hola.'], [1, 4.5, 'fin.']], duracion: 5 }).length, 0);
});
test('estimaMinutos de la página da lo mismo que el del despertador', () => {
  const p = pagina(), d = require('../hub/notas_carpeta.js');
  for (const notas of [[{ t: 13, para: 'Animación', texto: 'x' }], [{ t: 3, para: 'Audio', texto: 'y' }], [{ t: 3, para: 'Guion', texto: 'z' }]])
    assert.deepEqual(JSON.parse(JSON.stringify(p.estimaMinutos(notas, escenasP, 30, 158))), d.estimaMinutos(notas, escenasP, 30, 158));
});
test('candidatosDatos: primero los datos de la misma versión, luego los más nuevos; nada de otra tarjeta ni de otro tipo', () => {
  const p = pagina();
  const archivos = [{ tipo: 'datos', version: 1, clave: 'd1' }, { tipo: 'datos', version: 3, clave: 'd3' }, { tipo: 'datos', version: 2, clave: 'd2' }, { tipo: 'tira', version: 2, clave: 't2' }, { tipo: 'borrador', version: 2, clave: 'b2' }];
  assert.deepEqual(p.candidatosDatos(archivos, { version: 2, clave: 'b2' }).map(x => x.clave), ['d2', 'd3', 'd1']);
  assert.deepEqual(p.candidatosDatos(archivos, { version: 9, clave: 'b9' }).map(x => x.clave), ['d3', 'd2', 'd1']);
  assert.deepEqual(p.candidatosDatos([], { version: 1 }), []);
});

// ── Editor 2: revisión, zona segura, velocidad y versiones ──
test('avisosRevision: con los números de las luces da 2 avisos y 2 bien', () => {
  const p = pagina();
  const datos = { duracion: 168.5, revision: { quietos: [[24.13, 29.33], [41.9, 48.47], [80.9, 85.67], [147.03, 151.93]], gancho: 3.62, huecos: [], finSinVoz: 1.34, criterio: { tolerancia: 0.03, minimo: 4.5 } } };
  const a = JSON.parse(JSON.stringify(p.avisosRevision(datos)));
  assert.deepEqual(a.map(x => [x.tipo, x.titulo]), [['ojo', '4 planos casi quietos'], ['ojo', 'Gancho: la primera frase dura 3.6 s'], ['ok', 'Voz sin huecos'], ['ok', 'Final: 1.3 s sin voz']]);
  assert.deepEqual(a[0].tiempos, [[24.13, 29.33], [41.9, 48.47], [80.9, 85.67], [147.03, 151.93]]);
  assert.equal(a[0].detalle, 'de 4.5 s o más');
  assert.equal(a[1].para, 'Guion');
  assert.equal(p.avisosRevision({ duracion: 10 }), null);
  const malo = JSON.parse(JSON.stringify(p.avisosRevision({ duracion: 30, revision: { quietos: [], gancho: 2, huecos: [[10, 12.5]], finSinVoz: 4 } })));
  assert.deepEqual(malo.map(x => [x.tipo, x.titulo]), [['ok', 'Sin planos quietos'], ['ok', 'Gancho de 2 s'], ['ojo', '1 hueco en la voz de más de 1 s'], ['ojo', 'Silencio al final: 4 s']]);
  assert.equal(malo[3].t, 26);
});
test('avisosRevision: el inicio casi quieto va primero, con su nota en el segundo 0 (regla E, 1.5 s)', () => {
  const p = pagina();
  const a = JSON.parse(JSON.stringify(p.avisosRevision({ duracion: 169, revision: { quietos: [[24, 29.2]], inicio_quieto: [0, 2], gancho: 2.5, huecos: [], finSinVoz: 1, criterio: { tolerancia: 0.03, minimo: 3 } } })));
  assert.deepEqual(a.slice(0, 2).map(x => [x.tipo, x.titulo]), [['ojo', 'El inicio está casi quieto (0:00–0:02)'], ['ojo', '1 plano casi quieto']]);
  assert.deepEqual(a[0].notas, [{ t: 0, para: 'Animación', texto: 'El inicio está casi quieto 0:00–0:02: que la pieza ya esté haciendo algo en el primer segundo y medio' }]);
  assert.equal(a[1].detalle, 'de 3 s o más');
});
test('fmtTramo escribe minutos y segundos', () => {
  const p = pagina();
  assert.equal(p.fmtTramo([24.13, 29.33]), '0:24–0:29');
  assert.equal(p.fmtTramo([80.9, 85.67]), '1:20–1:25');
});
test('zonasSeguras: cada red tapa algo y la zona segura no choca con lo que tapa', () => {
  const p = pagina();
  for (const red of ['tiktok', 'reels', 'shorts']) {
    const z = p.zonasSeguras(red);
    assert.ok(z.tapa.length >= 3, red);
    for (const r of [z.segura, ...z.tapa]) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1.0001 && r.y + r.h <= 1.0001, red);
    for (const t of z.tapa) assert.ok(!(z.segura.x < t.x + t.w && t.x < z.segura.x + z.segura.w && z.segura.y < t.y + t.h && t.y < z.segura.y + z.segura.h), red + ' choca con ' + t.nombre);
  }
  assert.equal(p.zonasSeguras('otra'), null);
});
test('velocidadSiguiente da la vuelta 1 → ½ → ¼ → 1', () => {
  const p = pagina();
  assert.deepEqual([1, 0.5, 0.25].map(v => p.velocidadSiguiente(v)), [0.5, 0.25, 1]);
  assert.equal(p.velocidadSiguiente(2), 1);
});
test('versionAnterior da la versión de antes de la que se ve', () => {
  const p = pagina();
  const b = [{ version: 3, clave: 'c' }, { version: 2, clave: 'b' }, { version: 1, clave: 'a' }];
  assert.equal(p.versionAnterior(b, b[0]).clave, 'b');
  assert.equal(p.versionAnterior(b, b[2]), null);
  assert.equal(p.versionAnterior(b, { version: 9, clave: 'z' }).clave, 'c');
});
test('sinTarjeta: un tema con tarjeta sale del Banco y regresa si la tarjeta se borra', () => {
  const p = pagina();
  const temas = [{ n: 50 }, { n: 71 }, { n: null, tema: 'recién escrito' }], hub = { 71: { etapa: 'render' } }, tarjeta = n => hub[n] || null;
  assert.deepEqual(p.sinTarjeta(temas, tarjeta).map(t => t.n).join(), [50, null].join());
  delete hub[71];
  assert.deepEqual(p.sinTarjeta(temas, tarjeta).map(t => t.n).join(), [50, 71, null].join());
  assert.equal(p.sinTarjeta(undefined, tarjeta).length, 0);
});
test('ideasDelHub: tus ideas primero, luego las escogidas; las tuyas sin número aparte y sin repetir las que ya llegaron', () => {
  const p = pagina();
  const temas = [{ n: 1, tema: 'El cajero automático', estado: 'propuesto' }, { n: 2, tema: 'La alarma de la ropa', estado: 'escogido' }, { n: 5, tema: 'El gato hidráulico', estado: 'propuesto' },
    { n: 30, tema: 'El refrigerador', estado: 'propuesto', de_donde: 'Idea tuya' }, { n: 7, tema: 'La plancha', estado: 'descartado' }, { n: 9, tema: 'La licuadora', estado: 'escogido' }];
  const r = JSON.parse(JSON.stringify(p.ideasDelHub(temas, new Set([2]), [{ tema: 'el refrigerador ' }, { tema: 'La tostadora' }])));
  assert.deepEqual(r.libres.map(t => t.n), [30, 9, 1]);
  assert.deepEqual(r.pendientes, ['La tostadora']);
  assert.deepEqual(JSON.parse(JSON.stringify(p.ideasDelHub([], new Set(), []))), { libres: [], pendientes: [] });
});
test('ideasDelHub: sin filtro de temas, sale cualquier tema del banco que no esté descartado', () => {
  const p = pagina();
  const temas = [{ n: 4, tema: 'La revolvedora', estado: 'propuesto' }, { n: 6, tema: 'El flexómetro', estado: 'propuesto' }, { n: 7, tema: 'La olla exprés', estado: 'descartado' },
    { n: 11, tema: 'La lavadora', estado: 'escogido' }, { n: 31, tema: 'El reloj', estado: 'propuesto', de_donde: 'Idea tuya' }];
  assert.deepEqual(p.ideasDelHub(temas, new Set(), []).libres.map(t => t.n), [31, 11, 4]);
  assert.deepEqual(p.ideasDelHub(temas, new Set([11, 31]), []).libres.map(t => t.n), [4, 6]);
});
test('ideasDelHub: una idea que quitaste ya no sale y entra la siguiente del banco', () => {
  const p = pagina();
  const temas = [1, 2, 3, 4].map((n, k) => ({ n, tema: ['El cajero', 'La alarma', 'El gato', 'La olla'][k], estado: 'propuesto' }));
  assert.deepEqual(p.ideasDelHub(temas, new Set(), [], new Set([2])).libres.map(t => t.n), [1, 3, 4]);
  assert.deepEqual(p.ideasDelHub(temas, new Set(), []).libres.map(t => t.n), [1, 2, 3]);
});
test('modoGiro: automático sigue al celular; vertical u horizontal fijos; horizontal en pantalla vertical se gira 90°', () => {
  const p = pagina(), m = (g, o) => JSON.parse(JSON.stringify(p.modoGiro(g, o)));
  assert.deepEqual(m('auto', { completa: false, ancha: true, retrato: false }), { horizontal: true, girado: false });
  assert.deepEqual(m('auto', { completa: false, ancha: false, retrato: true }), { horizontal: false, girado: false });
  assert.deepEqual(m('vertical', { completa: false, ancha: true, retrato: false }), { horizontal: false, girado: false });
  assert.deepEqual(m('horizontal', { completa: false, ancha: false, retrato: true }), { horizontal: true, girado: true });
  assert.deepEqual(m('horizontal', { completa: false, ancha: true, retrato: false }), { horizontal: true, girado: false });
  assert.deepEqual(m('otro', { completa: false, ancha: true, retrato: false }), { horizontal: true, girado: false });
});
test('puntoLocal: el dedo en partes de la capa, también con el editor girado 90°', () => {
  const p = pagina(), r = { left: 100, top: 50, right: 400, bottom: 650, width: 300, height: 600 };
  const a = p.puntoLocal({ clientX: 300, clientY: 100 }, r, false), b = p.puntoLocal({ clientX: 300, clientY: 100 }, r, true);
  assert.deepEqual([+a.x.toFixed(4), +a.y.toFixed(4)], [0.6667, 0.0833]);
  assert.deepEqual([+b.x.toFixed(4), +b.y.toFixed(4)], [0.0833, 0.3333]);
});
test('candado del giro: cerrado guarda cómo se ve ahora; abierto regresa a automático', () => {
  const p = pagina();
  assert.equal(p.siguienteCandado('auto', true), 'horizontal');
  assert.equal(p.siguienteCandado('auto', false), 'vertical');
  assert.equal(p.siguienteCandado('horizontal', true), 'auto');
  assert.equal(p.siguienteCandado('vertical', true), 'auto');
});
test('cada aviso de la revisión trae sus notas, una por tramo y en su segundo', () => {
  const p = pagina();
  const a = JSON.parse(JSON.stringify(p.avisosRevision({ duracion: 168.5, revision: { quietos: [[24.13, 29.33], [41.9, 48.47]], gancho: 3.62, huecos: [[60, 61.5]], finSinVoz: 4 } })));
  assert.deepEqual(a[0].notas, [
    { t: 24.13, para: 'Animación', texto: 'Plano casi quieto 0:24–0:29 (5.2 s): que se mueva algo (cámara o pieza)' },
    { t: 41.9, para: 'Animación', texto: 'Plano casi quieto 0:41–0:48 (6.6 s): que se mueva algo (cámara o pieza)' }]);
  assert.deepEqual(a[1].notas, [{ t: 0, para: 'Guion', texto: 'El gancho tarda 3.6 s: que se entienda en menos de 3 s.' }]);
  assert.deepEqual(a[2].notas, [{ t: 60, para: 'Audio', texto: 'Hueco en la voz 1:00–1:01 (1.5 s): que no se sienta vacío' }]);
  assert.deepEqual(a[3].notas, [{ t: 164.5, para: 'Audio', texto: 'Silencio al final de 4 s: que termine con la voz' }]);
  const bien = JSON.parse(JSON.stringify(p.avisosRevision({ duracion: 30, revision: { quietos: [], gancho: 2, huecos: [], finSinVoz: 1 } })));
  assert.ok(bien.every(x => x.tipo === 'ok' && !x.notas));
});
test('estadoAviso: nuevo hasta que estén todas; agregadas; corregidas cuando Claude las hizo todas', () => {
  const p = pagina(), aviso = { notas: [{ texto: 'A' }, { texto: 'B' }] };
  assert.equal(p.estadoAviso(aviso, []), 'nuevo');
  assert.equal(p.estadoAviso(aviso, [{ texto: 'A', estado: 'pendiente' }]), 'nuevo');
  assert.equal(p.estadoAviso(aviso, [{ texto: 'A', estado: 'pendiente' }, { texto: 'B', estado: 'hecha' }]), 'agregadas');
  assert.equal(p.estadoAviso(aviso, [{ texto: 'A', estado: 'hecha' }, { texto: 'B', estado: 'hecha' }]), 'corregidas');
});
test('avisosRevision con lo aprendido: si sueles quitar los «casi quietos», solo marca los de 6 s o más', () => {
  const p = pagina();
  const datos = { duracion: 168.5, revision: { quietos: [[24.13, 29.33], [41.9, 48.47], [80.9, 85.67], [147.03, 151.93]], gancho: 2, huecos: [], finSinVoz: 1 } };
  const a = JSON.parse(JSON.stringify(p.avisosRevision(datos, { minimoQuieto: 6 })));
  assert.equal(a[0].titulo, '1 plano casi quieto');
  assert.deepEqual(a[0].tiempos, [[41.9, 48.47]]);
  assert.equal(a[0].detalle, 'de 6 s o más (sueles quitar los más cortos)');
  const todos = JSON.parse(JSON.stringify(p.avisosRevision(datos, { minimoQuieto: 4.5 })));
  assert.equal(todos[0].tiempos.length, 4);
});
test('paraDeTema: lo que sueles pedir se vuelve nota con su «Para»', async () => {
  const p = pagina();
  assert.equal(p.paraDeTema('Otro'), 'Animación');
  // Cada tema de Ultron (ultron-worker/src/aprendizaje.js) con su «Para»: si allá se agrega o se renombra uno, aquí se decide el suyo
  const PARA = { 'Nada atravesado': 'Animación', 'Enseñar lo que se dice': 'Animación', 'Parpadeos': 'Animación', 'Todo bien conectado': 'Animación', 'Sin negro ni transparente': 'Animación',
    'Letreros (lugar y tamaño)': 'Texto en pantalla', 'Mover la cámara o las piezas': 'Animación', 'Velocidad (más lento o más rápido)': 'Animación', 'Luz y brillo': 'Imagen',
    'Música, efectos y volumen': 'Audio', 'La voz y el guion': 'Guion', 'Colores': 'Imagen', 'Piezas que se vean reales': 'Imagen' };
  const { TEMAS_NOTAS } = await import('../ultron-worker/src/aprendizaje.js');
  assert.deepEqual(TEMAS_NOTAS.map(x => x[0]).sort(), Object.keys(PARA).sort());
  for (const [tema] of TEMAS_NOTAS) assert.equal(p.paraDeTema(tema), PARA[tema], tema);
});

// ── Render final desde el hub ──
test('estimaRender: cuadros, minutos (más 5 de preparar y armar) y la hora de fin en hora del Pacífico', () => {
  const p = pagina(), r = p.estimaRender(168.5, 30, 6.2, Date.parse('2026-11-29T21:00:00Z'));
  assert.equal(r.cuadros, 5055);
  assert.equal(r.minutos, 528);
  assert.equal(r.termina, '9:48 p.m.');
});
test('segPorCuadroMedido toma el final en EEVEE más nuevo y, si no hay, 0.5 (los de Cycles de antes no cuentan)', () => {
  const p = pagina();
  assert.equal(p.segPorCuadroMedido([]), 0.5);
  assert.equal(p.segPorCuadroMedido([{ tipo: 'render_final', estado: 'hecho', resultado: { segPorCuadro: null } }]), 0.5);
  assert.equal(p.segPorCuadroMedido([{ n: 1, tipo: 'render_final', estado: 'hecho', resultado: { segPorCuadro: 1.4 } }], 2), 0.5);
  assert.equal(p.segPorCuadroMedido([{ tipo: 'corregir_borrador', estado: 'hecho', resultado: { segPorCuadro: 1 } }, { tipo: 'render_final', estado: 'hecho', resultado: { segPorCuadro: 5.4 } }, { tipo: 'render_final', estado: 'hecho', resultado: { segPorCuadro: 0.5, motor: 'EEVEE' } }, { tipo: 'render_final', estado: 'hecho', resultado: { segPorCuadro: 0.7, motor: 'EEVEE' } }]), 0.5);
});
test('estadoRender dice si el render de la tarjeta corre, se cortó o terminó (vale el más nuevo)', () => {
  const p = pagina(), r = (estado, n = 15) => ({ n, tipo: 'render_final', estado });
  const ver = tr => JSON.parse(JSON.stringify(p.estadoRender(tr, 15)));
  assert.deepEqual(ver([]), { corriendo: false, cortado: false, hecho: false });
  assert.deepEqual(ver([r('tomado')]), { corriendo: true, cortado: false, hecho: false });
  assert.deepEqual(ver([r('pendiente')]), { corriendo: true, cortado: false, hecho: false });
  assert.deepEqual(ver([r('interrumpido')]), { corriendo: false, cortado: true, hecho: false });
  assert.deepEqual(ver([r('error'), r('hecho')]), { corriendo: false, cortado: true, hecho: false });
  assert.deepEqual(ver([r('hecho', 7), r('hecho')]), { corriendo: false, cortado: false, hecho: true });
});
test('botonRender: con el video final listo ofrece aceptarlo, nunca volver a renderizar', () => {
  const p = pagina(), er = (o = {}) => ({ corriendo: false, cortado: false, hecho: false, ...o });
  assert.equal(p.botonRender(er({ corriendo: true }), false), 'renderizando');
  assert.equal(p.botonRender(er({ corriendo: true }), true), 'renderizando');
  assert.equal(p.botonRender(er({ hecho: true }), true), 'aceptar');
  assert.equal(p.botonRender(er({ hecho: true }), false), 'aceptar');
  assert.equal(p.botonRender(er({ cortado: true }), true), 'aceptar');     // ya hay video final: aceptarlo, no seguir el render
  assert.equal(p.botonRender(er(), true), 'aceptar');
  assert.equal(p.botonRender(er({ cortado: true }), false), 'seguir');
  assert.equal(p.botonRender(er(), false), 'empezar');
});
test('«Preparar miniatura y texto» sale desde Render final hasta Publicar (no solo en Render final)', () => {
  const p = pagina();
  for (const etapa of ['render', 'miniatura', 'texto', 'publicar']) assert.equal(p.muestraPreparar(etapa), true, etapa);
  for (const etapa of ['guion', 'voz', 'borrador']) assert.equal(p.muestraPreparar(etapa), false, etapa);
});
test('textoTrabajo de un render final dice el cuadro y la hora de fin', () => {
  const p = pagina(), ahora = Date.parse('2026-11-29T21:00:00Z'), vivo = { cuando: ahora - 60000, trabajo: 'r' };
  assert.equal(p.textoTrabajo({ tipo: 'render_final', estado: 'tomado', avance: 0.3, mensaje: 'Cuadro 1,234 de 5,055 · termina hacia las 7:22 p.m.' }, vivo, ahora), 'Renderizando · Cuadro 1,234 de 5,055 · termina hacia las 7:22 p.m.');
  assert.equal(p.textoTrabajo({ tipo: 'render_final', estado: 'pendiente', avance: 0 }, vivo, ahora), 'Render final en fila');
});

// ── El guion en la tarjeta ──
test('segundosDe cuenta las palabras al ritmo de La voz de Ever ya ajustada (180 por minuto)', () => {
  const p = pagina();
  assert.equal(p.segundosDe('Cada foco de tu serie esconde un alambrito.'), 2.7);   // 8 palabras
  assert.equal(p.segundosDe(''), 0);
});
test('frasesConEdiciones numera las frases y pone tus cambios sin guardar de esa versión', () => {
  const p = pagina();
  const parrafos = [[{ id: 'p1f1', texto: 'Uno dos.' }, { id: 'p1f2', texto: 'Tres.' }], [{ id: 'p2f1', texto: 'Cuatro cinco seis.' }]];
  const ed = [{ id: 'e1', version: 2, frase: 'p1f2', antes: 'Tres.', despues: 'Tres y medio.', aplicada: false },
    { id: 'e2', version: 1, frase: 'p2f1', antes: 'x', despues: 'VIEJA', aplicada: false }, { id: 'e3', version: 2, frase: 'p2f1', antes: 'x', despues: 'APLICADA', aplicada: true }];
  const f = JSON.parse(JSON.stringify(p.frasesConEdiciones(parrafos, ed, 2)));
  assert.deepEqual(f.map(x => [x.num, x.parrafo, x.texto, x.original, x.edicion?.id || null]),
    [[1, 1, 'Uno dos.', 'Uno dos.', null], [2, 1, 'Tres y medio.', 'Tres.', 'e1'], [3, 2, 'Cuatro cinco seis.', 'Cuatro cinco seis.', null]]);
  const r = p.resumenGuion(f);
  assert.equal(r.palabras, 8);
  assert.equal(r.gancho, p.segundosDe('Uno dos.'));
});
test('textoTrabajo de guardar el guion lo dice claro', () => {
  const p = pagina(), ahora = Date.parse('2026-11-29T21:00:00Z'), vivo = { cuando: ahora - 60000, trabajo: 'g' };
  assert.equal(p.textoTrabajo({ tipo: 'guardar_guion', estado: 'tomado', avance: 0 }, vivo, ahora), 'Guardando tu guion en la compu');
});
test('dos filas en la página: la compu trabaja si corre cualquiera, el guion dice que Claude lo escribe y la hora del render dice «mañana»', () => {
  const p = pagina(), ahora = Date.parse('2026-11-30T02:45:00Z');
  assert.equal(p.estadoCompu({ cuando: ahora - 60000, trabajo: null, ligero: 'g1' }, ahora).tono, 'trabaja');
  assert.equal(p.textoTrabajo({ tipo: 'escribir_guion', estado: 'tomado', avance: 0.05 }, { cuando: ahora - 60000, trabajo: 'x' }, ahora), 'Claude escribiendo el guion · 5 %');
  assert.equal(p.textoTrabajo({ tipo: 'escribir_guion', estado: 'pendiente' }, { cuando: ahora - 60000, trabajo: 'x' }, ahora), 'Guion en fila');
  const r = p.estimaRender(168.5, 30, 16, ahora);
  assert.equal(r.dia, 'mañana ');
  assert.equal(p.estimaRender(168.5, 30, 6.2, Date.parse('2026-11-29T21:00:00Z')).dia, '');
  // los trabajos en curso de una tarjeta (puede haber dos: uno de cada fila)
  const e = { trabajos: [{ id: 'a', n: 15, tipo: 'render_final', estado: 'tomado' }, { id: 'b', n: 15, tipo: 'escribir_guion', estado: 'pendiente' }, { id: 'c', n: 15, tipo: 'prueba', estado: 'hecho' }] };
  assert.deepEqual(p.trabajosDe(e, 15).map(t => t.id), ['a', 'b']);
});

// ── Parte 5: miniatura, texto y publicar en la página ──
const EN = require('../hub/entrega.js');
const casosTexto = () => {
  const b = () => ({ youtube: { titulo: 'Título', descripcion: 'Desc #Shorts #a' }, meta: { texto: 'Hola #a' }, tiktok: { texto: 'Hola #a' } });
  const c = [b()];
  let x = b(); x.tiktok.texto = 'x #a #b #c #d #e #f'; c.push(x);
  x = b(); x.meta.texto = 'x'.repeat(2201); c.push(x);
  x = b(); x.youtube.titulo = 'x'.repeat(101); c.push(x);
  x = b(); x.youtube.descripcion = '#Shorts #a #b #c #d #e'; c.push(x);
  x = b(); x.meta.texto = ' '; c.push(x);
  c.push(null);
  return c;
};
test('revisaTextoPagina dice lo mismo que la regla de la compu', () => {
  const p = pagina();
  for (const t of casosTexto()) assert.deepEqual([...p.revisaTextoPagina(t)], EN.validaTexto(t), JSON.stringify(t)?.slice(0, 80));
});
test('siguienteEtapaPagina y faltanPublicar dicen lo mismo que Ultron', async () => {
  const p = pagina(), U = await import('../ultron-worker/src/hub.js');
  const casos = [null, { aprobado: {} }, { aprobado: { miniatura: { opcion: 'A' } } }, { aprobado: { texto: { version: 1 } } }, { aprobado: { miniatura: { opcion: 'A' }, texto: { version: 1 } }, texto: { srt: { archivo: 'x', lineas: 2 } } }];
  for (const e of casos) {
    assert.equal(p.siguienteEtapaPagina(e), U.siguienteEtapa(e));
    for (const f of [true, false]) assert.deepEqual([...p.faltanPublicar(e, f)], U.listaParaPublicar(e, f));
  }
});
test('trabajosEntrega: al empezar el render pide texto y miniaturas, sin repetir lo que ya hay o ya corre', () => {
  const p = pagina();
  assert.deepEqual([...p.trabajosEntrega(null, [], 15)], ['escribir_texto', 'hacer_miniaturas']);
  assert.deepEqual([...p.trabajosEntrega({ aprobado: { miniatura: { opcion: 'A' } } }, [], 15)], ['escribir_texto']);
  assert.deepEqual([...p.trabajosEntrega({ texto: { version: 1 }, aprobado: {} }, [], 15)], ['hacer_miniaturas']);
  assert.deepEqual([...p.trabajosEntrega(null, [{ n: 15, tipo: 'hacer_miniaturas', estado: 'tomado' }, { n: 7, tipo: 'escribir_texto', estado: 'pendiente' }], 15)], ['escribir_texto']);
  assert.deepEqual([...p.trabajosEntrega(null, [{ n: 15, tipo: 'hacer_miniaturas', estado: 'error' }], 15)], ['escribir_texto', 'hacer_miniaturas'], 'uno que falló se vuelve a pedir');
});
test('horaSanDiego: las 12:00 del centro de México son las 10:00 AM en San Diego', () => {
  const p = pagina();
  assert.equal(p.horaSanDiego('2026-12-01'), '10:00 AM');
  assert.equal(p.horaSanDiego('2026-07-01'), '11:00 AM', 'en verano San Diego cambia de horario y México ya no');
});
test('textoTrabajo de la entrega lo dice claro', () => {
  const p = pagina(), lat = { cuando: Date.now(), trabajo: null, ligero: 'x' }, ahora = Date.now();
  assert.equal(p.textoTrabajo({ tipo: 'escribir_texto', estado: 'tomado' }, lat, ahora), 'Claude escribiendo el texto');
  assert.equal(p.textoTrabajo({ tipo: 'hacer_miniaturas', estado: 'pendiente' }, lat, ahora), 'Miniaturas en fila');
  assert.equal(p.textoTrabajo({ tipo: 'hacer_miniaturas', estado: 'tomado' }, lat, ahora), 'Claude haciendo las miniaturas');
  assert.equal(p.textoTrabajo({ tipo: 'corregir_miniaturas', estado: 'tomado' }, lat, ahora), 'Claude corrigiendo la miniatura');
  assert.equal(p.textoTrabajo({ tipo: 'guardar_texto', estado: 'tomado' }, lat, ahora), 'Guardando tu texto en la compu');
});

// ── La calificación del guion arriba, con su frase mejorada ──

test('titulosDelGuion saca los títulos propuestos de la parte «Títulos» del guion', () => {
  const p = pagina();
  const md = 'Propuestos, todavía sin calificar con `/califica-titulo`:\n\n1. **El pernito de tu olla exprés NO te deja abrirla**\n2. La pesita de tu olla exprés NO baila por gusto\n3) «Tu olla empuja su tapa con 400 kilos»\n\nEn la descripción conviene poner «olla de presión».';
  assert.deepEqual([...p.titulosDelGuion(md)], ['El pernito de tu olla exprés NO te deja abrirla', 'La pesita de tu olla exprés NO baila por gusto', 'Tu olla empuja su tapa con 400 kilos']);
  assert.deepEqual([...p.titulosDelGuion('sin lista')], []);
});

// ── Rivales: qué hacer con lo que pega ──
function paginaRivales() {
  const ctx = vm.createContext({});
  vm.runInContext(tramo('// ───────── Qué hacer con lo que pega ─────────', '// ───────── fin de qué hacer ─────────'), ctx);
  return ctx;
}
const vidR = (id, o) => ({ id, titulo: 'Título ' + id + ' #tag', canal: 'Canal ' + id, vistas: 3000000, horas: 40, idioma: 'es', tema: null, ...o });
test('recomiendaRival: hazlo si es de tu banco; en camino o publicado si ya tienes tarjeta; agrégalo si no está', () => {
  const p = paginaRivales();
  // un video de hace 20 días: ya no cuenta como «llegar segundo» (regla F, 14 días)
  assert.equal(p.recomiendaRival(vidR('a', { tema: 4, outlier: 67, horas: 480 }), {}).accion, 'hacer');
  assert.match(p.recomiendaRival(vidR('a', { tema: 4, outlier: 67, horas: 480 }), {}).texto, /Hazlo ya: es el tema #4 de tu banco y a Canal a le está dando 67× lo normal/);
  assert.equal(p.recomiendaRival(vidR('a', { tema: 4, outlier: 67 }), { tarjeta: { etapa: 'guion', publicado: false } }).accion, 'en_camino');
  assert.equal(p.recomiendaRival(vidR('a', { tema: 4, outlier: 67 }), { tarjeta: { etapa: 'publicar', publicado: true } }).accion, 'publicado');
  assert.equal(p.recomiendaRival(vidR('b', { outlier: 12 }), {}).accion, 'agregar');
  assert.equal(p.recomiendaRival(vidR('b', { outlier: 12 }), { enBanco: true }).accion, 'en_banco');
});
test('quePegaHoy: los 3 más fuertes, primero los de tu banco sin hacer, sin repetir y sin lo ya hecho o agregado', () => {
  const p = paginaRivales();
  const rv = { virales: [vidR('v1', { outlier: 900 }), vidR('v2', { outlier: 4 }), vidR('v3', { outlier: 30, tema: 7 }), vidR('pub', { outlier: 500, tema: 9 })],
    recientes: [vidR('v1', { outlier: 900 }), vidR('r1', { outlier: 60 }), vidR('ban', { outlier: 800 })] };
  const global = { videos: [vidR('g1', { veces: 120, outlier: undefined }), vidR('g2', { veces: 6 })] };
  const r = p.quePegaHoy(rv, global, { tarjetaDe: n => n === 9 ? { etapa: 'publicar', publicado: true } : null, idsEnBanco: new Set(['ban']) });
  assert.deepEqual(JSON.parse(JSON.stringify(r.map(x => [x.video.id, x.rec.accion]))), [['v3', 'otra_pieza'], ['v1', 'agregar'], ['g1', 'agregar']]);
  assert.equal(r[2].video.veces, 120);
  assert.equal(p.quePegaHoy({ virales: [], recientes: [] }, null, {}).length, 0);
});
test('temaParecido: reconoce un tema que ya hiciste o descartaste por sus palabras (2 o más en común)', () => {
  const p = paginaRivales();
  const hechos = [{ tema: 'La máquina expendedora y la moneda falsa' }, { tema: 'El agujero de tu bocina' }, { tema: '¿Por qué chispea tu taladro?' }];
  assert.equal(p.temaParecido('¿Cómo sabe una máquina si tu moneda es de verdad? 🪙', hechos), 'La máquina expendedora y la moneda falsa');
  assert.equal(p.temaParecido('¿Para qué sirve el agujerito en el lateral de tu bolígrafo?', hechos), null);
  assert.equal(p.temaParecido('How Does a GIANT Ship Anchor Actually Work?!', hechos), null);
  const r = p.recomiendaRival(vidR('m', { outlier: 251 }), { hecho: 'La máquina expendedora y la moneda falsa' });
  assert.equal(r.accion, 'publicado'); assert.match(r.texto, /Ya hiciste este tema \(«La máquina expendedora y la moneda falsa»\)/);
  assert.equal(p.recomiendaRival(vidR('m', { outlier: 251 }), { descartado: 'La alarma de la ropa' }).accion, 'descartado');
  const rv = { virales: [vidR('m', { outlier: 251, titulo: '¿Cómo sabe una máquina si tu moneda es de verdad?' }), vidR('ok', { outlier: 20 })], recientes: [] };
  assert.deepEqual(JSON.parse(JSON.stringify(p.quePegaHoy(rv, null, { hechos }).map(x => x.video.id))), ['ok']);
});

// «Tu lugar en cada red» interactivo (24-dic-2026): tocar una red abre su lista, tocar una cuenta dice cuánto falta, y un deslizador
const TABLA_L = [{ nombre: 'Grande', normal: 900000 }, { nombre: 'Mediana', normal: 45000 }, { nombre: 'Yo', normal: 30000, yo: true }, { nombre: 'Vecina', normal: 29999.5 }, { nombre: 'Chica', normal: 200 }];
test('lugarCon: tu lugar si tus videos hicieran otro número de vistas', () => {
  const p = pagina(), l = v => JSON.parse(JSON.stringify(p.lugarCon(TABLA_L, v)));
  assert.deepEqual(l(30000), { lugar: 3, de: 5, pasas: ['Vecina', 'Chica'] });
  assert.deepEqual(l(45000), { lugar: 2, de: 5, pasas: ['Mediana', 'Vecina', 'Chica'] }, 'al empatar con una cuenta ya la alcanzaste');
  assert.deepEqual(l(1000000), { lugar: 1, de: 5, pasas: ['Grande', 'Mediana', 'Vecina', 'Chica'] });
  assert.deepEqual(l(100), { lugar: 5, de: 5, pasas: [] });
  assert.deepEqual(JSON.parse(JSON.stringify(p.lugarCon([], 5))), { lugar: 1, de: 1, pasas: [] });
});
test('contraCuenta: cuántas vistas por video te faltan para pasar a una cuenta, o por cuántas le ganas', () => {
  const p = pagina(), c = (mio, n) => JSON.parse(JSON.stringify(p.contraCuenta(mio, { nombre: 'Otra', normal: n })));
  assert.deepEqual(c(14500, 22000), { faltan: 7500 });        // el mismo número que ya dice la tarjeta cerrada
  assert.deepEqual(c(14500, 14500.5), { faltan: 1 });
  assert.deepEqual(c(30000, 200), { ganas: 29800 });
  assert.deepEqual(c(30000, 29999.5), { ganas: 1 });
  assert.deepEqual(c(500, 500), { empate: true });
});
test('fraseContra: lo que se lee al tocar una cuenta de la lista', () => {
  const p = pagina();
  assert.equal(p.fraseContra({ faltan: 15286 }), 'Hoy te faltan 15,286 vistas por video para pasarla.');
  assert.equal(p.fraseContra({ faltan: 1 }), 'Hoy te falta 1 vista por video para pasarla.');
  assert.equal(p.fraseContra({ ganas: 29800 }), 'Hoy le ganas por 29,800 vistas por video.');
  assert.equal(p.fraseContra({ ganas: 1 }), 'Hoy le ganas por 1 vista por video.');
  assert.equal(p.fraseContra({ empate: true }), 'Hoy van empatados.');
});
test('la regla del deslizador: de la cuenta más chica a más que la más grande, y cada paso multiplica', () => {
  const p = pagina(), e = p.escalaDeLugares(TABLA_L);
  assert.ok(e.min > 0 && e.min < 200, 'empieza abajo de la cuenta más chica'); assert.ok(e.max > 900000, 'llega más arriba que la más grande');
  assert.equal(p.pasoDeValor(e.min, e), 0); assert.equal(p.pasoDeValor(e.max, e), p.PASOS_LUGAR);
  assert.equal(p.pasoDeValor(1, e), 0, 'un valor fuera de la regla se queda en la orilla'); assert.equal(p.pasoDeValor(9e9, e), p.PASOS_LUGAR);
  for (const v of [200, 5000, 30000, 45000, 900000]) { const de = p.valorDePaso(p.pasoDeValor(v, e), e); assert.ok(Math.abs(de - v) / v < 0.02, 'ida y vuelta de ' + v + ' dio ' + de); }
  assert.ok(p.pasoDeValor(45000, e) > p.pasoDeValor(30000, e) && p.pasoDeValor(30000, e) > p.pasoDeValor(200, e));
  // en la mitad de la regla no está la mitad de las vistas, sino la media «de veces»: caben cuentas chicas y enormes
  const medio = p.valorDePaso(p.PASOS_LUGAR / 2, e); assert.ok(medio > 5000 && medio < 30000, 'la mitad cae en ' + medio);
  const una = p.escalaDeLugares([{ nombre: 'Yo', normal: 300, yo: true }]); assert.ok(una.min < 300 && una.max > 300);
});
test('redondoDeLugar: el número del deslizador sale redondo, con dos cifras', () => {
  const p = pagina();
  assert.equal(p.redondoDeLugar(29714), 30000); assert.equal(p.redondoDeLugar(45499), 45000); assert.equal(p.redondoDeLugar(1076868), 1100000);
  assert.equal(p.redondoDeLugar(238.4), 240); assert.equal(p.redondoDeLugar(44.4), 44); assert.equal(p.redondoDeLugar(7.6), 8);
});
test('fraseDeLugar: lo que dice el deslizador al moverlo', () => {
  const p = pagina();
  assert.equal(p.fraseDeLugar(15, { lugar: 12, de: 47 }), 'Subirías al lugar 12 de 47: pasarías a 3 cuentas.');
  assert.equal(p.fraseDeLugar(15, { lugar: 14, de: 47 }), 'Subirías al lugar 14 de 47: pasarías a 1 cuenta.');
  assert.equal(p.fraseDeLugar(15, { lugar: 1, de: 47 }), 'Serías el primer lugar de 47: pasarías a 14 cuentas.');
  assert.equal(p.fraseDeLugar(15, { lugar: 15, de: 47 }), 'Seguirías en el lugar 15 de 47.');
  assert.equal(p.fraseDeLugar(15, { lugar: 19, de: 47 }), 'Bajarías al lugar 19 de 47.');
});
test('fraseDeMovimiento: subiste o bajaste desde la medición anterior, y a quién pasaste', () => {
  const p = pagina();
  assert.equal(p.fraseDeMovimiento({ hace: 1, cambio: 1, pasaste: ['Vecina'], te_pasaron: [] }), 'Desde ayer subiste 1 lugar: pasaste a Vecina.');
  assert.equal(p.fraseDeMovimiento({ hace: 1, cambio: 2, pasaste: ['Vecina', 'Otra'], te_pasaron: [] }), 'Desde ayer subiste 2 lugares: pasaste a Vecina y Otra.');
  assert.equal(p.fraseDeMovimiento({ hace: 3, cambio: -1, pasaste: [], te_pasaron: ['Vecina'] }), 'Desde hace 3 días bajaste 1 lugar: te pasó Vecina.');
  assert.equal(p.fraseDeMovimiento({ hace: 1, cambio: -2, pasaste: [], te_pasaron: ['Vecina', 'Otra'] }), 'Desde ayer bajaste 2 lugares: te pasaron Vecina y Otra.');
  assert.equal(p.fraseDeMovimiento({ hace: 1, cambio: 0, pasaste: [], te_pasaron: [] }), 'Desde ayer sigues en el mismo lugar.');
  assert.equal(p.fraseDeMovimiento({ hace: 1, cambio: 0, pasaste: ['Una'], te_pasaron: ['Otra'] }), 'Desde ayer sigues en el mismo lugar: pasaste a Una y te pasó Otra.');
  assert.equal(p.fraseDeMovimiento({ hace: 1, cambio: 4, pasaste: ['A', 'B', 'C', 'D'], te_pasaron: [] }), 'Desde ayer subiste 4 lugares: pasaste a A, B, C y D.');
  assert.equal(p.fraseDeMovimiento(null), null);
});

// Las veces justas (24-dic-2026): el Studio recomendó videos de 2 mil vistas de un canal que normalmente hace 35 («52 veces lo
// normal de su canal»). El usuario: «no puedes recomendar este tipo de videos que no son virales… están peores que los míos», y
// después de dos mínimos atados a su canal: «no sigas mis reglas y propónme lo que es correcto». Lo correcto: lo normal de un canal
// nunca cuenta como menos de 10,000 vistas, y se recomienda desde 5 veces (la misma regla de veces_justas.js).
test('vecesJustas (página): lo normal de un canal nunca cuenta como menos de 10,000 vistas', () => {
  const p = paginaRivales();
  assert.equal(p.vecesJustas(131000, 3742.9), 13.1);
  assert.equal(p.vecesJustas(1800, 51.4), 0.1);
  assert.equal(p.vecesJustas(49999, 900), 4.9, 'no se redondea hacia arriba');
  assert.equal(p.vecesJustas(60000, 30), 6);
  assert.equal(p.vecesJustas(900000, 5.4), 5.4);
  for (const [vistas, veces] of [[null, 50], [undefined, 50], [90000, null], [90000, undefined], [NaN, 5]]) assert.equal(p.vecesJustas(vistas, veces), null);
  assert.equal(p.vecesJustas(131000, p.vecesJustas(131000, 3742.9)), 13.1, 'aplicarla dos veces da lo mismo: los datos ya llegan justos');
});
test('la página y veces_justas.js llevan la misma regla', () => {
  const p = paginaRivales(), j = require('../veces_justas.js');
  assert.equal(vm.runInContext('NORMAL_MINIMO', p), j.NORMAL_MINIMO);
  assert.equal(vm.runInContext('VECES_PARA_RECOMENDAR', p), j.VECES_PARA_RECOMENDAR);
  for (const [vistas, veces] of [[131000, 3742.9], [1800, 51.4], [49999, 900], [50000, 900], [5000000, 4.9], [null, 50], [90000, null], [777777, 12.34]]) {
    assert.equal(p.vecesJustas(vistas, veces), j.vecesJustas(vistas, veces), vistas + ' vistas, ' + veces + ' veces');
    assert.equal(p.valeRecomendar({ vistas, outlier: veces }), j.valeRecomendar({ vistas, outlier: veces }));
  }
});
test('valeRecomendar: desde 5 veces justas; nunca con menos de 50,000 vistas, y sin depender de tu canal', () => {
  const p = paginaRivales();
  assert.equal(p.valeRecomendar({ vistas: 1800, outlier: 52 }), false);     // 52 veces casi nada
  assert.equal(p.valeRecomendar({ vistas: 3300, veces: 93 }), false);
  assert.equal(p.valeRecomendar({ vistas: 49999, outlier: 900 }), false);
  assert.equal(p.valeRecomendar({ vistas: 50000, outlier: 900 }), true);
  assert.equal(p.valeRecomendar({ vistas: 130000, outlier: 3600 }), true);
  assert.equal(p.valeRecomendar({ vistas: 500000, outlier: 4 }), false);    // muchas vistas, pero es lo normal de ese canal
  assert.equal(p.valeRecomendar({ vistas: null, outlier: 50 }), false);
  assert.equal(p.valeRecomendar({ vistas: 90000 }), false);                 // sin saber cuántas veces
  assert.equal(p.valeRecomendar(null), false);
  assert.equal(p.valeRecomendar({ vistas: 60000, outlier: 30 }, 900000), true, 'lo que hagan tus videos ya no cuenta');
});
test('valeRecomendar: un video de un canal que no es de tu nicho no se recomienda, tenga las vistas que tenga', () => {
  const p = paginaRivales();
  assert.equal(p.valeRecomendar({ vistas: 6000000, outlier: 600, fuera_de_nicho: true }), false);
  assert.equal(p.valeRecomendar({ vistas: 6000000, veces: 600, fuera_de_nicho: true }), false);
  assert.equal(p.valeRecomendar({ vistas: 6000000, outlier: 600 }), true);
  assert.equal(p.valeRecomendar({ vistas: 6000000, outlier: 600, fuera_de_nicho: false }), true);
});
test('quePegaHoy: deja fuera los videos de canales que no son de tu nicho, de tus rivales y de todo YouTube', () => {
  const p = paginaRivales();
  const rv = { virales: [vidR('ajeno', { outlier: 600, vistas: 6000000, fuera_de_nicho: true }), vidR('tuyo', { outlier: 20 })], recientes: [vidR('ajeno2', { outlier: 90, fuera_de_nicho: true }), vidR('tuyo2', { outlier: 8 })] };
  const global = { videos: [vidR('g-ajeno', { veces: 80, outlier: undefined, fuera_de_nicho: true }), vidR('g-tuyo', { veces: 12, outlier: undefined })] };
  assert.deepEqual(JSON.parse(JSON.stringify(p.quePegaHoy(rv, global, { max: 9 }).map(x => x.video.id))), ['tuyo', 'g-tuyo', 'tuyo2']);
});
test('etiquetaDeNicho: la fila dice por qué no se recomienda: canal sin revisar o canal que solo se mide para comparar', () => {
  const p = paginaRivales();
  assert.equal(p.etiquetaDeNicho({ id: 'a' }), null, 'un canal de tu nicho no lleva etiqueta');
  assert.equal(p.etiquetaDeNicho(null), null);
  assert.equal(p.etiquetaDeNicho({ fuera_de_nicho: 'sin_revisar' }).texto, 'sin revisar');
  assert.equal(p.etiquetaDeNicho({ fuera_de_nicho: true }).texto, 'sin revisar');
  const c = p.etiquetaDeNicho({ fuera_de_nicho: 'comparar' });
  assert.equal(c.texto, 'solo comparar');
  assert.match(c.titulo, /se mide para compararte/); assert.match(c.titulo, /no se recomiendan/);
});
test('quePegaHoy: no recomienda un video de pocas vistas aunque sea muchas veces lo de su canal, y enseña las veces justas', () => {
  const p = paginaRivales();
  const rv = { virales: [vidR('chico', { outlier: 900, vistas: 1800 }), vidR('bueno', { outlier: 20, vistas: 900000 }), vidR('tuyo', { outlier: 300, vistas: 3200, tema: 7 }), vidR('inflado', { outlier: 3742.9, vistas: 131000 })],
    recientes: [vidR('chico2', { outlier: 60, vistas: 2600 }), vidR('casi', { outlier: 1057, vistas: 37000 })] };
  const global = { videos: [vidR('g-chico', { veces: 300, outlier: undefined, vistas: 25000 }), vidR('g-bueno', { veces: 12, outlier: undefined, vistas: 2800000 }), vidR('g-medio', { veces: 400, outlier: undefined, vistas: 90000 })] };
  const sale = (...a) => JSON.parse(JSON.stringify(p.quePegaHoy(...a).map(x => [x.video.id, x.video.veces])));
  assert.deepEqual(sale(rv, global, { max: 9 }), [['bueno', 20], ['inflado', 13.1], ['g-bueno', 12]], 'en todo YouTube se piden 10 veces justas: el de 90 mil vistas (9) no entra');
  const inflado = p.quePegaHoy(rv, global, { max: 9 }).find(x => x.video.id === 'inflado');
  assert.match(inflado.rec.texto, /13\.1× lo normal/, 'lo que se le dice también lleva las veces justas');
  assert.doesNotMatch(inflado.rec.texto, /3743/);
  assert.deepEqual(sale(rv, global, { max: 9, piso: 5 }), sale(rv, global, { max: 9 }), 'ya no hay un mínimo que venga de tu canal');
});


// ── Negocio: la suma por mes ──
function paginaNegocio() {
  const ctx = vm.createContext({});
  vm.runInContext(tramo('// ───────── Negocio ─────────', '// ───────── fin del negocio (lógica) ─────────'), ctx);
  return ctx;
}
const jsonDe = x => JSON.parse(JSON.stringify(x));
test('movimientosDinero: solo las claves dinero: sin borrar', () => {
  const p = paginaNegocio(), reg = new Map([
    ['dinero:a1a1a1', { valor: { tipo: 'ingreso', fecha: '2026-11-28', monto: 8000, red: 'tiktok' } }],
    ['dinero:b2b2b2', { valor: { tipo: 'gasto', fecha: '2026-11-01', monto: 500, para: 'otro', borrado: true } }],
    ['fecha:3:youtube', { valor: '2026-12-01' }]]);
  assert.deepEqual(jsonDe(p.movimientosDinero(reg)), [{ id: 'a1a1a1', tipo: 'ingreso', fecha: '2026-11-28', monto: 8000, red: 'tiktok' }]);
});
test('resumenDinero: ingresos, invertido, neto y acumulado por mes; «cada mes» hasta su fin; centavos exactos', () => {
  const p = paginaNegocio();
  const movs = [
    { id: 'a', tipo: 'ingreso', fecha: '2026-09-10', monto: 10, red: 'facebook' },
    { id: 'b', tipo: 'ingreso', fecha: '2026-09-20', monto: 20, red: 'tiktok' },
    { id: 'c', tipo: 'gasto', fecha: '2026-08-31', monto: 10000, para: 'suscripcion', cada_mes: true, hasta: '2026-10-15' },
    { id: 'd', tipo: 'gasto', fecha: '2026-11-03', monto: 50000, para: 'equipo' },
    { id: 'e', tipo: 'ingreso', fecha: '2026-11-28', monto: 21000, red: 'tiktok' }];
  const r = jsonDe(p.resumenDinero(movs, '2026-11', 6));
  assert.deepEqual(r.meses.map(m => m.mes), ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
  const m = Object.fromEntries(r.meses.map(x => [x.mes, x]));
  assert.deepEqual([m['2026-08'].ingresos, m['2026-08'].invertido, m['2026-08'].neto], [0, 10000, -10000], 'empezó el 31 de agosto');
  assert.deepEqual([m['2026-09'].ingresos, m['2026-09'].invertido], [30, 10000], '0.10 + 0.20 = 0.30 exacto');
  assert.equal(m['2026-10'].invertido, 10000, 'su último mes es octubre');
  assert.equal(m['2026-11'].invertido, 50000, 'en noviembre ya no cuenta la suscripción, solo el equipo');
  assert.equal(m['2026-11'].acumulado, 30 + 21000 - 30000 - 50000);
  assert.deepEqual(r.total, { ingresos: 21030, invertido: 80000, neto: -58970 });
  assert.equal(r.mesActual.mes, '2026-11');
  assert.equal(jsonDe(p.resumenDinero([], '2026-11', 6)).meses.length, 6);
});
test('dinero: dólares con centavos y signo', () => {
  const p = paginaNegocio();
  assert.equal(p.dinero(123450), '$1,234.50');
  assert.equal(p.dinero(-1200), '−$12.00');
  assert.equal(p.dinero(0), '$0.00');
});
test('movimientosDelMes: los de ese mes y los pagos de cada mes activos (marcados «repetido» fuera de su mes)', () => {
  const p = paginaNegocio();
  const movs = [
    { id: 'claude', tipo: 'gasto', fecha: '2026-10-05', monto: 2000, para: 'suscripcion', cada_mes: true, hasta: '' },
    { id: 'eleven', tipo: 'gasto', fecha: '2026-09-01', monto: 2200, para: 'suscripcion', cada_mes: true, hasta: '2026-11-30' },
    { id: 'tt', tipo: 'ingreso', fecha: '2026-12-01', monto: 1500, red: 'tiktok' },
    { id: 'gpu', tipo: 'gasto', fecha: '2026-11-15', monto: 90000, para: 'equipo' }];
  assert.deepEqual(jsonDe(p.movimientosDelMes(movs, '2026-12')).map(x => [x.id, x.repetido]), [['tt', false], ['claude', true]]);
  assert.deepEqual(jsonDe(p.movimientosDelMes(movs, '2026-11')).map(x => [x.id, x.repetido]), [['gpu', false], ['claude', true], ['eleven', true]]);
  assert.deepEqual(jsonDe(p.movimientosDelMes(movs, '2026-10')).map(x => [x.id, x.repetido]), [['claude', false], ['eleven', true]]);
  assert.deepEqual(jsonDe(p.pagosMensuales(movs, '2026-12')).map(x => x.id), ['claude']);
  assert.deepEqual(jsonDe(p.pagosMensuales(movs, '2026-11')).map(x => x.id), ['eleven', 'claude']);
  assert.equal(p.finDeMes('2026-12'), '2026-12-31');
  assert.equal(p.finDeMes('2028-02'), '2028-02-29');
});
// ── Negocio: el reparto (gastos → tarjeta del equipo → invertir) ──
const MOVS_REPARTO = [   // números inventados
  { id: 'eq', tipo: 'gasto', fecha: '2026-11-30', monto: 300000, para: 'equipo', nota: 'CÁMARA' },
  { id: 's1', tipo: 'gasto', fecha: '2026-11-30', monto: 1000, para: 'suscripcion', cada_mes: true, hasta: '2027-11-30' },
  { id: 's2', tipo: 'gasto', fecha: '2026-11-30', monto: 2000, para: 'suscripcion', cada_mes: true, hasta: '2026-11-30' },
  { id: 'u1', tipo: 'gasto', fecha: '2026-11-30', monto: 3000, para: 'suscripcion' },
  { id: 'u2', tipo: 'gasto', fecha: '2026-11-30', monto: 1500, para: 'servicio' },
  { id: 's3', tipo: 'gasto', fecha: '2026-12-01', monto: 500, para: 'suscripcion', cada_mes: true },
  { id: 's4', tipo: 'gasto', fecha: '2026-12-09', monto: 10000, para: 'suscripcion', cada_mes: true, hasta: '' },
  { id: 'i1', tipo: 'ingreso', fecha: '2026-11-30', monto: 6000, red: 'facebook' },
  { id: 'i2', tipo: 'ingreso', fecha: '2026-12-24', monto: 70000, red: 'facebook' },
  { id: 'i3', tipo: 'ingreso', fecha: '2026-12-22', monto: 9000, red: 'tiktok' }];
test('repartoDinero: primero los gastos, lo libre a la tarjeta del equipo', () => {
  const p = paginaNegocio();
  assert.deepEqual(jsonDe(p.repartoDinero(MOVS_REPARTO, '2026-12')),
    { ingresos: 85000, gastos: 19000, equipo: 300000, aEquipo: 66000, faltaEquipo: 234000, paraInvertir: 0, faltaGastos: 0, nombres: ['CÁMARA'] });
});
test('repartoDinero: un mes sin ingresos, los pagos de cada mes se siguen descontando', () => {
  const r = jsonDe(paginaNegocio().repartoDinero(MOVS_REPARTO, '2027-01'));
  assert.deepEqual([r.gastos, r.aEquipo, r.faltaEquipo], [30500, 54500, 245500]);
});
test('repartoDinero: si lo ganado no cubre los gastos, todo en cero y dice cuánto falta', () => {
  const r = jsonDe(paginaNegocio().repartoDinero([
    { id: 'a', tipo: 'ingreso', fecha: '2026-12-01', monto: 1000, red: 'tiktok' },
    { id: 'b', tipo: 'gasto', fecha: '2026-12-02', monto: 5000, para: 'servicio' },
    { id: 'c', tipo: 'gasto', fecha: '2026-12-03', monto: 20000, para: 'equipo' }], '2026-12'));
  assert.deepEqual([r.aEquipo, r.faltaEquipo, r.paraInvertir, r.faltaGastos, r.nombres], [0, 20000, 0, 4000, []]);
});
test('repartoDinero: con el equipo cubierto, lo que sobra es para invertir; sin equipo, todo lo libre', () => {
  const p = paginaNegocio();
  const base = [{ id: 'a', tipo: 'ingreso', fecha: '2026-12-01', monto: 100000, red: 'facebook' }, { id: 'b', tipo: 'gasto', fecha: '2026-12-02', monto: 10000, para: 'otro' }];
  const r = jsonDe(p.repartoDinero([...base, { id: 'c', tipo: 'gasto', fecha: '2026-12-03', monto: 50000, para: 'equipo', nota: 'GPU' }], '2026-12'));
  assert.deepEqual([r.aEquipo, r.faltaEquipo, r.paraInvertir], [50000, 0, 40000]);
  const s = jsonDe(p.repartoDinero(base, '2026-12'));
  assert.deepEqual([s.equipo, s.aEquipo, s.paraInvertir], [0, 0, 90000]);
});
test('repartoDinero: equipo «cada mes» es gasto corriente; lo de un mes que no llega no cuenta', () => {
  const r = jsonDe(paginaNegocio().repartoDinero([
    { id: 'a', tipo: 'gasto', fecha: '2026-11-10', monto: 1000, para: 'equipo', cada_mes: true, hasta: '' },
    { id: 'b', tipo: 'ingreso', fecha: '2027-03-01', monto: 99999, red: 'youtube' },
    { id: 'c', tipo: 'gasto', fecha: '2027-02-01', monto: 77777, para: 'equipo' },
    { id: 'd', tipo: 'ingreso', fecha: '2026-12-05', monto: 5000, red: 'youtube' }], '2026-12'));
  assert.deepEqual([r.ingresos, r.gastos, r.equipo, r.paraInvertir], [5000, 2000, 0, 3000]);
  assert.deepEqual(jsonDe(paginaNegocio().repartoDinero([], '2026-12')), { ingresos: 0, gastos: 0, equipo: 0, aEquipo: 0, faltaEquipo: 0, paraInvertir: 0, faltaGastos: 0, nombres: [] });
});
// Lo que se lee en la sección «Reparto de lo ganado»: los textos y qué tan llena va la barra.
test('textosReparto: la tarjeta a medias, con el nombre del equipo y lo que falta; invertir espera', () => {
  const p = paginaNegocio(), t = jsonDe(p.textosReparto(p.repartoDinero(MOVS_REPARTO, '2026-12')));
  assert.deepEqual({ ...t.equipo, parte: undefined }, { titulo: 'A la tarjeta del equipo · CÁMARA', linea: '$660.00 de $3,000.00', falta: 'Faltan $2,340.00', parte: undefined });
  assert.ok(Math.abs(t.equipo.parte - 0.22) < 1e-9);
  assert.deepEqual(t.invertir, { monto: '$0.00', nota: 'Empieza cuando la tarjeta quede en cero' });
  assert.equal(t.aviso, null);
  assert.equal(t.bajada, 'De todo lo ganado hasta hoy: primero los gastos, luego la tarjeta del equipo y después invertir.', 'dice que es de todo lo ganado, no del mes de arriba');
});
test('textosReparto: equipo completo, barra llena y lo que sobra para invertir', () => {
  const p = paginaNegocio();
  const t = jsonDe(p.textosReparto({ ingresos: 100000, gastos: 10000, equipo: 50000, aEquipo: 50000, faltaEquipo: 0, paraInvertir: 40000, faltaGastos: 0, nombres: ['GPU', 'Monitor'] }));
  assert.deepEqual(t.equipo, { titulo: 'A la tarjeta del equipo · GPU, Monitor', parte: 1, linea: '$500.00 de $500.00', falta: 'Completa' });
  assert.deepEqual(t.invertir, { monto: '$400.00', nota: 'Lo que sobra después de los gastos y el equipo' });
});
test('textosReparto: sin equipo solo sale «Para invertir»; sin nada que repartir no sale la sección', () => {
  const p = paginaNegocio();
  const t = jsonDe(p.textosReparto({ ingresos: 100000, gastos: 10000, equipo: 0, aEquipo: 0, faltaEquipo: 0, paraInvertir: 90000, faltaGastos: 0, nombres: [] }));
  assert.equal(t.equipo, null);
  assert.deepEqual(t.invertir, { monto: '$900.00', nota: 'Lo que sobra después de los gastos y el equipo' });
  assert.equal(p.textosReparto(p.repartoDinero([], '2026-12')), null);
});
test('textosReparto: lo ganado no cubre los gastos, avisa cuánto falta y la barra queda vacía', () => {
  const p = paginaNegocio();
  const t = jsonDe(p.textosReparto({ ingresos: 1000, gastos: 5000, equipo: 20000, aEquipo: 0, faltaEquipo: 20000, paraInvertir: 0, faltaGastos: 4000, nombres: [] }));
  assert.equal(t.aviso, 'Lo ganado todavía no cubre los gastos: faltan $40.00.');
  assert.deepEqual(t.equipo, { titulo: 'A la tarjeta del equipo', parte: 0, linea: '$0.00 de $200.00', falta: 'Faltan $200.00' });
  const solo = jsonDe(p.textosReparto({ ingresos: 0, gastos: 500, equipo: 0, aEquipo: 0, faltaEquipo: 0, paraInvertir: 0, faltaGastos: 500, nombres: [] }));
  assert.deepEqual([solo.equipo, solo.aviso], [null, 'Lo ganado todavía no cubre los gastos: faltan $5.00.']);
});
test('avisosRevision: el inicio con la cámara brincando y la primera frase que niega (7-dic-2026)', () => {
  const p = pagina();
  const a = JSON.parse(JSON.stringify(p.avisosRevision({ duracion: 150, revision: { cortes: 9, cortes_inicio: 5, primera_frase: 'Tu amoxicilina no cura tu gripa.', niega: true, cifra: false, gancho: 2 } })));
  const t = a.map(x => [x.tipo, x.titulo]);
  assert.ok(t.some(x => x[0] === 'ojo' && x[1] === 'La cámara cambia de lugar 5 veces en los primeros 8 s'));
  assert.ok(t.some(x => x[0] === 'ojo' && x[1] === 'La primera frase niega'));
  assert.equal(a.find(x => x.titulo === 'La primera frase niega').notas[0].para, 'Guion');
  const bien = JSON.parse(JSON.stringify(p.avisosRevision({ duracion: 150, revision: { cortes: 4, cortes_inicio: 1, primera_frase: 'Tu última fila de loseta salió en cuña.', niega: false, cifra: false } })));
  assert.ok(!bien.some(x => x.tipo === 'ojo'));
  assert.ok(bien.some(x => x.titulo === 'La primera frase no niega ni abre con una cifra'));
});

// ── Render final esta noche y la medición del propio video (18-dic-2026) ──
test('segPorCuadroMedido prefiere lo medido en esta misma tarjeta', () => {
  const p = pagina(), tr = [{ n: 50, tipo: 'cuadros_escenas', estado: 'hecho', resultado: { finalSeg: 0.61, motor: 'EEVEE' } }, { n: 48, tipo: 'render_final', estado: 'hecho', resultado: { segPorCuadro: 1.2 } },
    { n: 47, tipo: 'cuadros_escenas', estado: 'hecho', resultado: { finalSeg: 1.93 } }, { n: 46, tipo: 'render_final', estado: 'hecho', resultado: { segPorCuadro: 0.5, motor: 'EEVEE' } }];
  assert.equal(p.segPorCuadroMedido(tr, 50), 0.61); assert.equal(p.segPorCuadroMedido(tr, 51), 0.5); assert.equal(p.segPorCuadroMedido(tr), 0.5);
  assert.equal(p.segPorCuadroMedido(tr, 48), 1.2);   // su final se hizo en Cycles y así se corrige
  assert.equal(p.segPorCuadroMedido(tr, 47), 0.5);   // medida vieja (Cycles) de un video sin final: ahora saldrá en EEVEE
});
test('empiezaDeNoche: de día, hoy a las 10 p.m.; de noche, ya', () => {
  const p = pagina(), t = iso => Date.parse(iso);
  assert.equal(p.empiezaDeNoche(t('2026-12-18T15:43:00-08:00')), t('2026-12-18T22:00:00-08:00'));
  assert.equal(p.empiezaDeNoche(t('2026-12-18T21:59:00-08:00')), t('2026-12-18T22:00:00-08:00'));
  assert.equal(p.empiezaDeNoche(t('2026-12-18T23:10:00-08:00')), t('2026-12-18T23:10:00-08:00'));
  assert.equal(p.empiezaDeNoche(t('2026-12-19T06:00:00-08:00')), t('2026-12-19T22:00:00-08:00'));
});
test('un render que espera la noche lo dice; de noche ya solo está en fila', () => {
  const p = pagina(), dia = Date.parse('2026-12-18T15:43:00-08:00'), noche = Date.parse('2026-12-18T22:00:30-08:00');
  const tr = { id: 'r', n: 45, tipo: 'render_final', estado: 'pendiente', avance: 0, creado: dia, datos: { noche: true } };
  assert.match(p.textoTrabajo(tr, { cuando: dia }, dia), /esta noche, desde las 10 p\.m\./);
  assert.equal(p.textoTrabajo(tr, { cuando: noche }, noche), 'Render final en fila');
  assert.match(p.procesoTrabajo(tr, { cuando: dia }, dia, [tr]).pasos[0].detalle, /Empieza esta noche/);
});

test('lugarEnRed: cuántas vistas por video faltan para pasar al siguiente; en primer lugar no falta nadie', () => {
  const p = pagina(), l = p.lugarEnRed({ lugar: 5, de: 12, normal: 14500, siguiente: { nombre: 'Otro', normal: 22000 } });
  assert.equal(l.faltan, 7500); assert.equal(l.siguiente, 'Otro'); assert.ok(l.parte > 0.65 && l.parte < 0.67);
  const uno = p.lugarEnRed({ lugar: 1, de: 12, normal: 9, siguiente: null }); assert.equal(uno.siguiente, null); assert.equal(uno.parte, 1);
  assert.equal(p.lugarEnRed(null), null);
});
