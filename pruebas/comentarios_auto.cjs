// Comentarios automáticos: reglas fijas, la vuelta y las rutas de Ultron. node --test pruebas/comentarios_auto.cjs. Sin servicios externos; textos inventados.
const test = require('node:test'), assert = require('node:assert/strict');
const { reglaFija, respuestaSirve, vuelta, nuevoEstado, DIAS } = require('../comentarios_auto.js');
const AHORA = Date.parse('2026-12-29T20:00:00Z');
const c = (id, texto, mas = {}) => ({ red: 'facebook', id: String(id), video_id: '9', texto, pregunta: /\?/.test(texto), me_gusta: 0, contestado: false, fecha: new Date(AHORA - 36e5 * (mas.horas || 1)).toISOString(), ...mas });
const regla = (t, mas) => { const r = reglaFija(c(1, t, mas), AHORA); return r && r.d + ':' + r.motivo; };

test('reglas fijas: puros emojis o etiquetas se descartan; con pregunta no', () => {
  for (const t of ['🤣🤣🤣', '@alguien @otra.cuenta', '👏123456789', '❤️']) assert.equal(regla(t), 'descarta:vacio', t);
  assert.equal(regla('??'), null);
});
test('reglas fijas: lo de más de 14 días se descarta, menos las preguntas', () => {
  assert.equal(regla('Muy buen video, me encantó', { horas: DIAS * 24 + 1 }), 'descarta:viejo');
  assert.equal(regla('¿Y si es de plástico?', { horas: DIAS * 24 + 1 }), 'revisa:pregunta_vieja');
  assert.equal(regla('Muy buen video, me encantó', { horas: DIAS * 24 - 1 }), null);
  assert.equal(regla('Muy buen video', { fecha: null }), 'revisa:no_se');
});
test('reglas fijas: riesgo y menores le quedan al usuario, en el comentario o en la respuesta escrita', () => {
  for (const t of ['por eso no puedo encender uno (tengo 17) 😭', 'Huele a gas en mi cocina', 'le quité los frenos', 'mi hijo de 5 años lo abrió', 'Se quemó la batería', 'EXPLOTÓ el tanque', 'la amoxicilina no sirve para eso']) assert.equal(regla(t), 'revisa:riesgo', t);
  for (const t of ['Yo compré uno hace 4 años y me encantó', 'Tengo 4 años con el mío', 'Tengo 2 iguales en casa', 'En cuanto se queda quieto ya nada lo frena']) assert.equal(regla(t), null, t);
  for (const t of ['Conecta el cable a la corriente', 'Mira https://x.com', 'Gracias #motor', '¿Y tú qué harías?', 'a'.repeat(241), '', null]) assert.equal(respuestaSirve(t), false, t);
  assert.equal(respuestaSirve('¡Gracias a ti por verlo!'), true);
});

// Un Ultron de mentiras: contesta lo que se le diga y anota lo que publicó
function ultron({ decide = {}, publicar = () => ({ status: 200, j: { ok: true } }) } = {}) {
  const publicadas = [];
  return { publicadas, pide: async (ruta, b) => {
    if (ruta === '/comentarios/decide') return { status: 200, j: { decisiones: b.items.map(i => ({ id: i.id, ...(decide[i.id] || { d: 'publica', motivo: 'elogio', texto: '¡Gracias!' }) })) } };
    const r = publicar(b, publicadas.length); if (r.status === 200) publicadas.push(b); return r;
  } };
}
const corre = (todos, u, mas = {}) => vuelta({ todos, estado: nuevoEstado(), tituloDe: () => 'Video', pide: u.pide, espera: async () => {}, ahora: AHORA, ...mas });

test('la vuelta publica, descarta y deja; nunca más de 8 por vuelta y lo demás queda en la fila', async () => {
  const todos = [...Array.from({ length: 11 }, (_, i) => c(i, 'Me encantó cómo lo explicaste')), c('x', 'Interesante'), c('y', 'Eso no es así')];
  const u = ultron({ decide: { 'facebook:x': { d: 'descarta', motivo: 'vacio' }, 'facebook:y': { d: 'revisa', motivo: 'correccion' } } });
  const { estado, res } = await corre(todos, u);
  assert.equal(u.publicadas.length, 8); assert.ok(u.publicadas.every(p => p.auto === true && p.texto === '¡Gracias!'));
  assert.deepEqual([res.publicadas, res.descartadas, res.revisa, res.fila], [8, 1, 1, 3]);
  assert.equal(estado.historial.filter(h => h.d === 'publicada').length, 8);
  // La siguiente vuelta no repite nada (la red ya los marca contestados) y acaba la fila
  const r2 = await corre(todos, u, { estado }); assert.equal(u.publicadas.length, 11); assert.equal(r2.res.fila, 0);
  assert.equal(new Set(u.publicadas.map(p => p.comentario_id)).size, 11);
});
test('ya contestado no se toca, y si lo contestaste tú en medio (409) no cuenta como error', async () => {
  const u = ultron({ publicar: () => ({ status: 409, j: { error: 'ya' } }) });
  const { estado, res } = await corre([c(1, 'Me gustó mucho'), c(2, 'Me gustó mucho', { contestado: true })], u);
  assert.equal(estado.decisiones['facebook:1'].d, 'publicada'); assert.equal(estado.decisiones['facebook:2'], undefined); assert.deepEqual([res.error, res.publicadas], [null, 0]);
});
test('si se apaga a media vuelta se detiene, y la fila sigue igual', async () => {
  const u = ultron({ publicar: (_, n) => n < 2 ? { status: 200, j: {} } : { status: 423, j: { error: 'Está apagado' } } });
  const { res } = await corre(Array.from({ length: 5 }, (_, i) => c(i, 'Me gustó mucho')), u);
  assert.deepEqual([res.publicadas, res.fila, res.error], [2, 3, 'Está apagado']);
});
test('si una red falla 3 veces le queda al usuario', async () => {
  const u = ultron({ publicar: () => ({ status: 502, j: { error: 'Meta contestó: no' } }) }), todos = [c(1, 'Me gustó mucho')]; let estado;
  for (let i = 0; i < 3; i++) ({ estado } = await corre(todos, u, { estado }));
  assert.deepEqual([estado.decisiones['facebook:1'].d, estado.decisiones['facebook:1'].motivo], ['revisa', 'no_salio']);
});
test('si la IA falla o Ultron no contesta, no se publica nada', async () => {
  const u = ultron({ decide: { 'facebook:1': { d: 'revisa', motivo: 'no_se', fallo: true } } });
  assert.equal((await corre([c(1, 'Me gustó mucho')], u)).estado.decisiones['facebook:1'], undefined); assert.equal(u.publicadas.length, 0);
  const caido = await corre([c(1, 'Me gustó mucho')], { pide: async () => { throw new Error('sin red'); } });
  assert.equal(caido.res.error, 'sin red'); assert.equal(caido.res.publicadas, 0);
});
test('el simulacro decide sin publicar; una pregunta no se descarta, y una respuesta con riesgo no sale', async () => {
  const u = ultron(), { res } = await corre([c(1, 'Me gustó mucho')], u, { publica: false }); assert.deepEqual([u.publicadas.length, res.fila], [0, 1]);
  const v = ultron({ decide: { 'facebook:1': { d: 'descarta', motivo: 'vacio' }, 'facebook:2': { d: 'publica', motivo: 'broma', texto: 'Préndelo con un cerillo' } } });
  const { estado } = await corre([c(1, 'Y mi tele wee?'), c(2, 'Qué risa me dio')], v);
  assert.deepEqual([estado.decisiones['facebook:1'].d, estado.decisiones['facebook:2'].d, v.publicadas.length], ['revisa', 'revisa', 0]);
});

test('lo que contesta la IA: basura o riesgo nunca es «publica», y la respuesta pasa por una segunda revisión', async () => {
  const { leeDecision, decide } = await import('../ultron-worker/src/comentarios_auto.js');
  assert.deepEqual(leeDecision('{"d":"publica","motivo":"elogio"}'), { d: 'publica', motivo: 'elogio' });
  assert.equal(leeDecision('```json\n{"d":"descarta","motivo":"vacio"}\n```').d, 'descarta');
  for (const t of ['Claro, publícalo', '', '{"d":"publicar"}', '{"d":"publica","motivo":"riesgo"}', '{"d":"publica"}']) assert.equal(leeDecision(t).d, 'revisa', t);
  const it = { red: 'facebook', titulo: '', texto: 'x' }, guion = (...r) => async () => r.shift(), si = '{"d":"publica","motivo":"broma"}';
  assert.deepEqual(await decide(it, guion(si, '«¡Qué buena!»', '{"ok":true}')), { d: 'publica', motivo: 'broma', texto: '¡Qué buena!' });
  assert.equal((await decide(it, guion(si, 'mala', '{"ok":false}', 'otra', '{"ok":true}'))).texto, 'otra');
  assert.equal((await decide(it, guion(si, 'mala', '{"ok":false}', 'mala', 'no sé'))).d, 'revisa');
  assert.deepEqual(await decide(it, async () => { throw new Error(); }), { d: 'revisa', motivo: 'no_se', fallo: true });
});

// Las rutas de verdad de Ultron (index.js), con una memoria y un YouTube de mentiras
test('el interruptor manda en cada publicación: apagado no sale nada, el tope es aparte y no se repite', async () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const js = fs.readFileSync(path.join(__dirname, '..', 'ultron-worker/src/index.js'), 'utf8').replace(/^export \{ .*$/gm, '').replace(/^import HABILIDAD .*$/m, 'const HABILIDAD = "";').replace(/^import \* as (\w+) .*$/gm, 'const $1 = {};').replace('export default {', 'const api = {');
  let salidas = 0;
  const w = vm.createContext({ TextEncoder, Response, Request, URL, URLSearchParams, crypto: { subtle: { digest: (...x) => crypto.subtle.digest(...x), timingSafeEqual: (a, b) => a.byteLength === b.byteLength && new Uint8Array(a).every((v, i) => v === new Uint8Array(b)[i]) } },
    fetch: async u => { if (/youtube\/v3/.test(u)) salidas++; return new Response(JSON.stringify({ access_token: 't', id: 'r1' })); } });
  vm.runInContext(js, w); const api = vm.runInContext('api', w), kv = new Map();
  const env = { SITIO_TOKEN: 's', YT_CLIENT_ID: 'a', YT_CLIENT_SECRET: 'b', YT_REFRESH_TOKEN: 'c', ORIGENES: '', COLA: { get: async (k, t) => { const v = kv.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); } } };
  const pide = async (ruta, b, llave = 's') => { const r = await api.fetch(new Request('https://local' + ruta, { method: b ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + llave }, body: b ? JSON.stringify(b) : undefined }), env); return { status: r.status, j: await r.json() }; };
  const pub = (id, mas) => pide('/publicar', { red: 'youtube', comentario_id: id, texto: 'Gracias', ...mas });
  assert.equal((await pide('/comentarios/auto', null, 'otra')).status, 401);
  assert.equal((await pide('/comentarios/auto')).j.prendido, false);
  assert.equal((await pub('c1', { auto: true })).status, 423); assert.equal(salidas, 0);
  assert.equal((await pide('/comentarios/auto', { prendido: 'true' })).status, 400);
  assert.equal((await pide('/comentarios/auto', { prendido: true })).j.prendido, true);
  assert.equal((await pub('c1', { auto: true })).status, 200); assert.equal((await pub('c1', { auto: true })).status, 409); assert.equal((await pub('c1')).status, 409); assert.equal(salidas, 1);
  for (const k of kv.keys()) if (k.startsWith('uso-auto:')) kv.set(k, '80');
  assert.equal((await pub('c2', { auto: true })).status, 429); assert.equal((await pub('c2')).status, 200);   // las tuyas siguen saliendo
  await pide('/comentarios/auto', { prendido: false }); assert.equal((await pub('c3', { auto: true })).status, 423); assert.equal(salidas, 2);
});
