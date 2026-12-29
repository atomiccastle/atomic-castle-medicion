// Comentarios automáticos (29-dic-2026): lo usa comentarios.js en cada lectura, solo si el interruptor del Studio está prendido.
// Primero reglas fijas (edad, riesgo, puros emojis) y luego la IA de Ultron (/comentarios/decide). Con duda, le queda al usuario.
//
//  reglaFija(c, ahora)  { d: 'descarta' | 'revisa', motivo } o null si le toca a la IA
//  vuelta({ … })                   decide lo nuevo y publica hasta POR_VUELTA respuestas; regresa el estado y el resumen
//
// d: 'publica' (en la fila), 'publicada', 'descarta' o 'revisa'. Lo decidido no se vuelve a decidir.
const DIAS = 14, POR_VUELTA = 8, DECIDE_POR_VUELTA = 60, POR_LOTE = 6, MAX_INTENTOS = 3, A_LA_VEZ = 3, PAUSA_MS = 3000, HISTORIAL = 200, GUARDA_DIAS = 90;
const clave = c => c.red + ':' + c.id;
const plano = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Temas en los que un error del canal puede lastimar a alguien: nunca se contestan solos
const RIESGO = new RegExp('\\b(' + [
  'gas(es)?', 'fugas?', 'butano', 'propano', 'gasolina', 'cilindros?', 'electric\\w*', 'electrocut\\w*', 'corriente', 'voltaje', 'volts?', 'voltios?', 'cortocircuito', 'descargas?', 'capacitor\\w*',
  'baterias?', 'pilas?', 'litio', 'frenos?', 'frenar', 'fuego', 'incendi\\w*', 'quem\\w*', 'flamas?', 'llamas', 'explo\\w*', 'revent\\w*', 'encend\\w*', 'prend\\w*', 'cerillos?', 'chispas?', 'humo', 'monoxido',
  'veneno\\w*', 'intoxic\\w*', 'murio', 'muri\\w+', 'muert\\w*', 'mata\\w*', 'accidentes?', 'hospital', 'sangre', 'lastim\\w*', 'peligr\\w*', 'ninos?', 'ninas?', 'bebes?', 'menor(es)? de edad',
  'ganzua\\w*', 'candados?', 'cerraduras?', 'robar\\w*', 'roban?', 'arma', 'armas', 'pistolas?', 'medicin\\w*', 'medicamento\\w*', 'antibiotic\\w*', '\\w+cilina', 'pastillas?', 'dosis', 'gripa', 'gripe', 'virus', 'bacterias?', 'enferm\\w*', 'doctor\\w*', 'suicid\\w*', 'demanda\\w*', 'estafa\\w*', 'engan(ar|e|o|aba|ado)', 'trampas?',
].join('|') + ')\\b');
// «tengo 17», «tengo 12 años», «mi hijo de 5 años»; no «lo compré hace 4 años» ni «tengo 4 años con el mío»
const MENOR = /\btengo (\d|1[0-7])( anos)?\s*($|[).,;!]|y\b|pero\b)|\b(hij|sobrin|niet|herman|chic|peque)\w*\b.{0,20}\b(\d|1[0-7]) anos\b/;
const hayRiesgo = t => { const p = plano(t); return RIESGO.test(p) || MENOR.test(p); };
// Sin una sola palabra: emojis, números, signos o puras cuentas etiquetadas
const sinPalabras = t => !(String(t || '').replace(/@[\w.]+/g, ' ').match(/\p{L}{2,}/u));

function reglaFija(c, ahora = Date.now()) {
  const dias = (ahora - Date.parse(c.fecha)) / 864e5;
  if (!Number.isFinite(dias)) return { d: 'revisa', motivo: 'no_se' };
  if (sinPalabras(c.texto) && !c.pregunta) return { d: 'descarta', motivo: 'vacio' };
  if (dias > DIAS) return c.pregunta ? { d: 'revisa', motivo: 'pregunta_vieja' } : { d: 'descarta', motivo: 'viejo' };
  if (hayRiesgo(c.texto)) return { d: 'revisa', motivo: 'riesgo' };
  return null;
}
// La respuesta que escribió la IA se publica solo si es corta y no trae riesgo, enlaces, hashtags ni preguntas
const respuestaSirve = t => !!t && t.length <= 240 && !hayRiesgo(t) && !/https?:|www\.|#\p{L}|[?¿]/iu.test(t);

function anota(estado, c, r, respuesta, ahora) {
  const cuando = new Date(ahora).toISOString();
  estado.decisiones[clave(c)] = { d: r.d, motivo: r.motivo, cuando, ...(r.d === 'publica' ? { texto: respuesta } : {}) };
  // Los viejos no llenan la lista: solo se cuentan
  if (['publicada', 'descarta'].includes(r.d) && r.motivo !== 'viejo') estado.historial = [{ clave: clave(c), red: c.red, video_id: String(c.video_id), enlace: c.enlace || null, comentario: (c.texto || '').slice(0, 300),
    respuesta: respuesta || null, d: r.d, motivo: r.motivo, cuando }, ...(estado.historial || [])].slice(0, HISTORIAL);
}

const nuevoEstado = e => ({ decisiones: (e && e.decisiones) || {}, historial: (e && e.historial) || [] });

// todos: los comentarios recién leídos (con red y video_id).
// pide(ruta, cuerpo): llama a Ultron y regresa { status, j }. tituloDe(red, video). publica: false = simulacro.
async function vuelta({ todos, estado: antes, tituloDe, pide, publica = true, espera = ms => new Promise(r => setTimeout(r, ms)), ahora = Date.now(), topes = {}, guarda = () => {} }) {
  const estado = nuevoEstado(antes), t = { decide: DECIDE_POR_VUELTA, publica: POR_VUELTA, ...topes };
  const res = { publicadas: 0, descartadas: 0, revisa: 0, fila: 0, error: null };
  for (const [k, x] of Object.entries(estado.decisiones)) if (ahora - Date.parse(x.cuando) > GUARDA_DIAS * 864e5) delete estado.decisiones[k];
  const pon = (c, r) => {
    if (r.d === 'publica' && !respuestaSirve(r.texto)) r = { d: 'revisa', motivo: 'no_se' };
    if (r.d === 'descarta' && c.pregunta && !['spam', 'insulto', 'viejo'].includes(r.motivo)) r = { d: 'revisa', motivo: 'pregunta' };   // una pregunta no se descarta sin que la veas
    anota(estado, c, r, r.texto || null, ahora); if (r.d === 'descarta') res.descartadas++; else if (r.d === 'revisa') res.revisa++;
  };

  // 1. Decidir lo nuevo, del más nuevo al más viejo
  const sin = todos.filter(c => !c.contestado && !estado.decisiones[clave(c)])
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  const paraIA = [];
  for (const c of sin) {
    const r = reglaFija(c, ahora);
    if (r) pon(c, r); else paraIA.push(c);
  }
  const lote = paraIA.slice(0, t.decide);
  const partes = []; for (let i = 0; i < lote.length; i += POR_LOTE) partes.push(lote.slice(i, i + POR_LOTE));
  const unLote = async parte => {
    const r = await pide('/comentarios/decide', { items: parte.map(c => ({ id: clave(c), red: c.red, titulo: tituloDe(c.red, c.video_id), texto: c.texto })) }).catch(e => ({ status: 0, j: { error: e.message } }));
    if (r.status !== 200) { res.error = (r.j && r.j.error) || 'Ultron contestó ' + r.status; return; }
    const por = new Map((r.j.decisiones || []).map(x => [x.id, x]));
    for (const c of parte) { const x = por.get(clave(c)); if (x && !x.fallo && ['publica', 'descarta', 'revisa'].includes(x.d)) pon(c, x); }   // si falló, se intenta en la otra vuelta
  };
  for (let i = 0; i < partes.length && !res.error; i += A_LA_VEZ) await Promise.all(partes.slice(i, i + A_LA_VEZ).map(unLote));

  // 2. Publicar de la fila, poco a poco
  const fila = todos.filter(c => !c.contestado && (estado.decisiones[clave(c)] || {}).d === 'publica').sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  if (publica) for (const c of fila.slice(0, t.publica)) {
    const k = clave(c), dec = estado.decisiones[k], txt = dec.texto;
    if (res.publicadas) await espera(PAUSA_MS);
    const r = await pide('/publicar', { red: c.red, comentario_id: c.id, video_id: String(c.video_id), texto: txt, auto: true }).catch(e => ({ status: 0, j: { error: e.message } }));
    if (r.status === 200) { anota(estado, c, { d: 'publicada', motivo: dec.motivo }, txt, ahora); c.contestado = true; res.publicadas++; guarda(estado); }
    else if (r.status === 409) { dec.d = 'publicada'; c.contestado = true; }                 // ya lo contestaste tú
    else if (r.status === 423 || r.status === 429) { res.error = r.j && r.j.error; break; }   // apagado o tope del día: lo demás sigue en la fila
    else { dec.intentos = (dec.intentos || 0) + 1; dec.error = String((r.j && r.j.error) || r.status).slice(0, 160); res.error = dec.error; if (dec.intentos >= MAX_INTENTOS) { dec.d = 'revisa'; dec.motivo = 'no_salio'; res.revisa++; } }
  }
  res.fila = todos.filter(c => !c.contestado && (estado.decisiones[clave(c)] || {}).d === 'publica').length;
  return { estado, res };
}

module.exports = { reglaFija, respuestaSirve, vuelta, nuevoEstado, clave, hayRiesgo, sinPalabras, DIAS, POR_VUELTA };
