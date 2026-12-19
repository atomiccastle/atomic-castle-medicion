#!/usr/bin/env node
// Ultron del día, sin Claude: qué va bien, qué va mal y qué hacer hoy, con los números ya medidos.
// Corre en GitHub una vez al día (desde las 10 AM de San Diego) y escribe ultron/dia.json, que el sitio enseña en Inicio y en Ultron.
//
//   node ultron_dia.js            lo escribe si todavía no hay uno de hoy
//   node ultron_dia.js --forzar   lo escribe ya
//   node ultron_dia.js --probar   lo enseña sin guardarlo
//
// Reglas (las mismas del tablero): un video se califica solo a la misma edad que los otros (node tablero.js --evaluacion);
// un video «pendiente» no se llama bueno ni malo. Cada red por separado, sin sumar ni restar redes. Cada número sale de los datos;
// la IA de Cloudflare (Ultron, /redactar) solo redacta el resumen, y si escribe un número que no venía, se usa el resumen fijo.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AQUI = __dirname, SALIDA = path.join(AQUI, 'ultron', 'dia.json');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const FORZAR = process.argv.includes('--forzar'), PROBAR = process.argv.includes('--probar');

const ZONA = 'America/Los_Angeles';
const diaP = ms => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date(ms));
const horaP = ms => Number(new Intl.DateTimeFormat('en-US', { timeZone: ZONA, hour: 'numeric', hourCycle: 'h23' }).format(new Date(ms)));

// ¿Ya hay uno de hoy? (también si lo escribió Claude a mano: no se pisa)
if (!FORZAR && !PROBAR) {
  if (horaP(Date.now()) < 10) { console.log('ultron del día: todavía no son las 10 AM en San Diego'); process.exit(0); }
  try { const a = JSON.parse(fs.readFileSync(SALIDA, 'utf8')); if (a.fecha && diaP(Date.parse(a.fecha)) === diaP(Date.now())) { console.log('ultron del día: ya hay uno de hoy'); process.exit(0); } } catch {}
}

const d = JSON.parse(execFileSync(process.execPath, [path.join(AQUI, 'tablero.js'), '--datos-json'], { cwd: AQUI, maxBuffer: 64 * 1024 * 1024 }).toString('utf8'));

const RED = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' }, REDES = Object.keys(RED);
const n = v => Math.round(v).toLocaleString('es-MX');
const corto = v => v == null ? 'sin dato' : v >= 1e6 ? (Math.round(v / 1e5) / 10).toLocaleString('es-MX') + ' millones' : v >= 1e4 ? Math.round(v / 1e3) + ' mil' : n(v);
const deVistas = (v, que = "vistas") => corto(v) + (v >= 1e6 ? " de " : " ") + que;
// «veces lo normal» sin cifras que engañan (2-dic-2026): con pocos videos para comparar, la mediana es chica y salían «837×»
// que no dicen nada. Arriba de 20 se dice «más de 20×»; abajo de 0.1, «menos de 0.1×».
const veces = v => v >= 20 ? 'más de 20×' : v < 0.1 ? 'menos de 0.1×' : (v >= 10 ? Math.round(v) : v).toLocaleString('es-MX') + '×';
const lugar = k => k === 1 ? 'tu video más rápido ahí' : 'tu ' + k + 'º video más rápido ahí';
const aLaEdad = e => e < 48 ? 'a las ' + e + ' h' : 'a los ' + (e / 24) + ' días';
const seguroDe = comp => comp >= 10 ? 'medio' : 'por probar';
const bien = [], mal = [], hoy = [];

// 1. Videos calificados a la misma edad (uno por video, con todas sus redes calificadas)
for (const v of d.videos) {
  const evs = REDES.filter(r => v.redes[r] && v.redes[r].evaluacion && v.redes[r].evaluacion.estado === 'evaluado').map(r => ({ r, ...v.redes[r].evaluacion }));
  if (!evs.length) continue;
  const det = evs.map(e => veces(e.veces) + ' en ' + RED[e.r] + ' (' + corto(e.vistas_edad) + ' ' + aLaEdad(e.edad) + ' de salir; lo normal ahí a esa edad: ' + corto(e.normal) + ', de ' + e.comparables + ' videos)').join('; ');
  const arriba = evs.filter(e => e.veces >= 1.5).sort((a, b) => b.veces - a.veces), abajo = evs.filter(e => e.veces <= 0.7).sort((a, b) => a.veces - b.veces);
  const comp = Math.min(...evs.map(e => e.comparables));
  if (arriba.length) bien.push({ peso: 50 + Math.log2(arriba[0].veces), titulo: '«' + v.nombre + '» va ' + veces(arriba[0].veces) + ' lo normal en ' + RED[arriba[0].r], detalle: 'Comparado con tus otros videos a la misma edad: ' + det + '.', seguro: seguroDe(comp) });
  else if (abajo.length) mal.push({ peso: 50 - Math.log2(abajo[0].veces), titulo: '«' + v.nombre + '» va por debajo de lo normal en ' + RED[abajo[0].r], detalle: 'Comparado con tus otros videos a la misma edad: ' + det + '.', seguro: seguroDe(comp) });
}

// 2. Lo que está despegando ahora (vistas por hora contra lo normal del canal en esa red)
const desp = {};
for (const x of d.despegues || []) if (x.nivel === 'despegando') (desp[x.video] ||= []).push(x);
for (const [video, xs] of Object.entries(desp)) {
  xs.sort((a, b) => b.por_hora - a.por_hora);
  bien.push({ peso: 60, titulo: '«' + video + '» está despegando en ' + xs.map(x => RED[x.red]).join(' y '),
    detalle: 'En la última hora: ' + xs.map(x => n(x.por_hora) + ' vistas por hora en ' + RED[x.red] + (x.rango ? ' (' + lugar(x.rango) + ')' : '')).join('; ') + '.', seguro: 'alto', por_hora: xs[0].por_hora, red: xs[0].red, rango: xs[0].rango });
}

// 3. Cada red: ayer contra anteayer (días completos de la hora del Pacífico; cada red con su propia medida)
for (const r of REDES) {
  const x = d.diario && d.diario[r]; if (!x) continue;
  const dias = x.dias.filter(z => z.v != null && !z.parcial); if (dias.length < 2) continue;
  const [a, b] = dias.slice(-2), cambio = a.v > 0 ? (b.v - a.v) / a.v : null; if (cambio == null) continue;
  const que = x.tipo === 'alcance' ? 'cuentas alcanzadas' : 'vistas';
  const txt = 'Ayer (' + b.d.slice(5) + ') ' + deVistas(b.v, que) + ' contra ' + corto(a.v) + ' el día anterior (' + a.d.slice(5) + ').';
  if (cambio >= 0.25) bien.push({ peso: 30 + cambio, titulo: RED[r] + (cambio >= 2 ? ' se multiplicó por ' + Math.round(1 + cambio) + ' de un día al otro' : ' subió ' + Math.round(cambio * 100) + ' % de un día al otro'), detalle: txt, seguro: 'alto' });
  else if (cambio <= -0.3) mal.push({ peso: 30 - cambio, titulo: RED[r] + ' bajó ' + Math.round(-cambio * 100) + ' % de un día al otro', detalle: txt + ' Es normal que un video baje después de su pico; si no sale uno nuevo, sigue bajando.', seguro: 'alto' });
}

// 4. Metas cumplidas en las últimas 24 horas
const QUE = { seguidores: r => r === 'youtube' ? 'suscriptores' : 'seguidores', vistas: () => 'vistas' };
for (const l of (d.logros || []).filter(l => Date.now() - Date.parse(l.cuando) < 24 * 36e5).slice(0, 2))
  bien.push({ peso: 40, titulo: 'Llegaste a ' + corto(l.hito) + ' ' + (l.red === 'total' ? 'vistas en las cuatro redes' : QUE[l.tipo](l.red) + ' en ' + RED[l.red]), detalle: 'Lo cruzó la medición del ' + new Date(l.cuando).toLocaleString('es-MX', { timeZone: ZONA, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).replace(/.$/, '') + '.', seguro: 'alto' });

// 5. Redes que no se pudieron medir
for (const e of (d.errores || []).slice(0, 2)) mal.push({ peso: 70, titulo: 'Una red no se pudo medir', detalle: String(e).slice(0, 200), seguro: 'alto' });

// 6. Preguntas en los comentarios sin contestar
const preguntas = ((d.comentarios && d.comentarios.lista) || []).filter(c => c.pregunta && !c.contestado);
if (preguntas.length >= 15) mal.push({ peso: 20, titulo: 'Tienes ' + preguntas.length + ' preguntas sin contestar en los comentarios', detalle: 'Las que tienen borrador de respuesta están en la sección Comentarios, listas para revisar y copiar.', seguro: 'alto' });

// ── Qué hacer hoy ──
const acciones = [];   // el botón de cada tarea (mismo orden que «hoy»): { boton, enlace }
const top = preguntas.filter(c => c.borrador).sort((a, b) => (b.me_gusta || 0) - (a.me_gusta || 0) || (b.respuestas || 0) - (a.respuestas || 0))[0];
if (top) acciones[hoy.length] = { boton: 'Contestar', enlace: '#comentarios' };
if (top) hoy.push('Contesta primero la pregunta de ' + RED[top.red] + ' en «' + (top.video || 'tu video') + '»: «' + String(top.texto).replace(/\s+/g, ' ').slice(0, 120) + '». Tiene borrador listo en Comentarios.');
const ya = new Map();
for (const x of [...((d.rivales || {}).recientes || []), ...((d.rivales || {}).virales || [])]) if (x.tema != null && !ya.has(x.tema)) ya.set(x.tema, x);
const temas = (d.ideas && d.ideas.temas) || [];
// Solo de temas que pasan tu filtro (o que no lo tienen todavía): nunca se avisa de uno que reprueba (2-dic-2026)
for (const [num, x] of [...ya].filter(([num, x]) => Date.now() - Date.parse(x.publicado) < 72 * 36e5 && !(temas.find(t => t.n === num)?.filtro_res?.veredicto === 'no')).slice(0, 1)) {
  const t = temas.find(t => t.n === num);
  acciones[hoy.length] = { boton: 'Ver rivales', enlace: '#rivales' };
  // Primero lo que hay que saber (corto: la página lo pone en negritas) y luego el detalle
  hoy.push('Ojo: ' + x.canal + ' sacó tu tema #' + num + (t ? ' (' + t.tema + ')' : '') + '. Su video «' + String(x.titulo).replace(/(^|\s)#\S+/g, '').trim().slice(0, 80) + '» lleva ' + deVistas(x.vistas) + ': si lo haces, busca una pieza que no enseñó.');
}
const est = d.estadistica, probDe = t => est && est.temas.find(x => x.n === t.n);
// Desde el 9-dic-2026 el siguiente es el de más probabilidad de pegar (estadistica.js, «viral»: tu canal según el filtro y los rivales)
const viralDe = t => est && est.viral && (est.viral.temas || []).find(x => x.n === t.n), puestoDe = t => (viralDe(t) || {}).puesto ?? null;
// El filtro de 4 preguntas (reglas E y F de la guía; filtro.js): no se propone uno que reprueba ni uno que un rival acaba de sacar;
// primero los que pasan, luego los que pasan a medias, al final los que todavía no se pasan por el filtro.
const rango = t => ({ pasa: 0, medias: 1 })[t.filtro_res && t.filtro_res.veredicto] ?? (t.filtro_res ? 9 : 2);
const libres = temas.filter(t => (!t.estado || t.estado === 'propuesto') && !ya.has(t.n) && rango(t) < 9)
  .sort((a, b) => (puestoDe(a) ?? 999) - (puestoDe(b) ?? 999) || rango(a) - rango(b) || ((probDe(b) || {}).p10 ?? -1) - ((probDe(a) || {}).p10 ?? -1));
const siguiente = temas.find(t => t.estado === 'escogido' && !ya.has(t.n)) || libres[0];
const filtroTxt = t => !t.filtro_res ? '. Todavía no pasa por el filtro de temas' : t.filtro_res.veredicto === 'pasa' ? '. Pasa el filtro de temas'
  : t.filtro_res.veredicto === 'medias' ? '. Pasa el filtro a medias (' + t.filtro_res.medias.join(', ') + ')'
  : t.filtro_res.veredicto === 'otra_pieza' ? '. Un rival ya sacó esta pieza: hazlo con otra' : '. Reprueba el filtro (' + t.filtro_res.reprueba.join(', ') + ')';
if (siguiente) { const e = probDe(siguiente), vi = viralDe(siguiente);
  acciones[hoy.length] = { boton: siguiente.estado === 'escogido' ? 'Abrir' : 'Empezar', enlace: '#hub' };
  hoy.push('Siguiente video: #' + siguiente.n + ' ' + siguiente.tema + (siguiente.estado === 'escogido' ? ' (ya lo escogiste)' : '') +
    (vi && vi.veredicto ? ' (puesto ' + vi.puesto + ' del banco)' : '') + filtroTxt(siguiente) +
    (e ? '. En el nicho, ' + e.p + ' % de probabilidad de pegar (entre ' + e.p10 + ' y ' + e.p90 + ' %, de ' + e.videos + ' videos; ' + e.seguro + ')' : '') +
    (vi && vi.prueba ? '. Prueba de interés: ' + vi.prueba.slice(0, 160) : siguiente.numero ? '. Por qué: ' + String(siguiente.numero).slice(0, 140) : '') + '.'); }
// Lo que falta subir: un video que está en 2 redes o más y falta en alguna (el cargador estuvo 10 días sin TikTok).
// Primero el que más vistas junta en las redes donde sí está.
const faltan = d.videos.map(v => ({ v, en: REDES.filter(r => v.redes[r]), total: REDES.reduce((s, r) => s + ((v.redes[r] && v.redes[r].vistas) || 0), 0) }))
  .filter(x => x.en.length >= 2 && x.en.length < REDES.length).sort((a, b) => b.total - a.total);
for (const x of faltan.slice(0, 1)) {
  const no = REDES.filter(r => !x.v.redes[r]).map(r => RED[r]);
  acciones[hoy.length] = { boton: 'Ver video', enlace: '#video/' + x.v.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') };
  hoy.push('Sube «' + x.v.nombre + '» a ' + no.join(' y ') + ': no está ahí y en las otras redes lleva ' + deVistas(x.total) + (faltan.length > 1 ? ' (hay ' + faltan.length + ' videos a los que les falta una red)' : '') + '.');
}
for (const [video] of Object.entries(desp).slice(0, 1)) acciones[hoy.length] = { boton: 'Contestar', enlace: '#comentarios' };
for (const [video] of Object.entries(desp).slice(0, 1)) hoy.push('«' + video + '» está despegando: contesta sus comentarios mientras sube, que es cuando más gente los lee.');
const m = d.monetizacion && d.monetizacion.suscriptores;
if (m && m.actual != null) {
  if (m.actual >= m.meta) bien.push({ peso: 45, titulo: 'Ya pasaste los ' + n(m.meta) + ' suscriptores de YouTube', detalle: 'Tienes ' + n(m.actual) + '. Para monetizar Shorts falta también llegar a 10 millones de vistas de Shorts en 90 días.', seguro: 'alto' });
  else hoy.push('Te faltan ' + n(m.meta - m.actual) + ' suscriptores para los ' + n(m.meta) + ' de YouTube' + (m.llega ? ' (a este ritmo llegas el ' + new Date(m.llega).toLocaleDateString('es-MX', { timeZone: ZONA, day: 'numeric', month: 'long' }) + ')' : '') + '.');
}

// El titular de la tarjeta de Inicio: lo más importante en una frase corta
const primero = [...bien].sort((a, b) => b.peso - a.peso)[0];
const titular = primero && primero.por_hora ? 'Tu «' + primero.titulo.match(/«(.+?)»/)[1] + '» sigue subiendo: ' + corto(primero.por_hora) + ' vistas por hora en ' + RED[primero.red] + (primero.rango === 1 ? '. Es tu video más rápido ahí.' : '.')
  : primero ? primero.titulo + '.' : null;
const orden = l => l.sort((a, b) => b.peso - a.peso).map(({ peso, ...x }) => x);
const B = orden(bien).slice(0, 4), M = orden(mal).slice(0, 3), H = hoy.slice(0, 5);
const pendientes = d.videos.filter(v => v.evaluacion && v.evaluacion.estado === 'pendiente').length;

// ── El resumen: la IA de Cloudflare lo redacta con estos hechos; si falla o inventa un número, va el resumen fijo ──
const hechos = [...B.map(x => 'Bien: ' + x.titulo + '. ' + x.detalle), ...M.map(x => 'Mal: ' + x.titulo + '. ' + x.detalle),
  pendientes ? 'Pendientes de calificar (todavía sin videos a la misma edad para compararlos): ' + pendientes + ' de ' + d.videos.length + ' videos.' : ''].filter(Boolean).join('\n');
const fijo = (B[0] ? B[0].titulo + '.' : 'Hoy no hay nada que destaque con datos suficientes.') + (M[0] ? ' Ojo: ' + M[0].titulo.charAt(0).toLowerCase() + M[0].titulo.slice(1) + '.' : '');

(async () => {
  let resumen = fijo, deIA = false;
  const U = llave('ULTRON_URL'), T = llave('ULTRON_SITIO_TOKEN');
  if (U && T && hechos) {
    try {
      const r = await fetch(U.replace(/\/+$/, '') + '/redactar', { method: 'POST', signal: AbortSignal.timeout(60000),
        headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' }, body: JSON.stringify({ tarea: 'resumen-dia', hechos }) });
      const j = await r.json().catch(() => ({}));
      // los miles con coma, como en México («36 214» → «36,214»)
      if (r.ok && j.texto) { resumen = j.texto.replace(/(\d)[\s   ](?=\d{3}(?!\d))/g, '$1,'); deIA = true; } else console.log('ultron del día: resumen fijo (' + (j.motivo || j.error || 'HTTP ' + r.status) + ')');
    } catch (e) { console.log('ultron del día: resumen fijo (' + e.message + ')'); }
  }
  const salida = { _nota: 'Lo escribe ultron_dia.js en GitHub una vez al día, con los números ya medidos (sin Claude). La IA de Cloudflare solo redacta el resumen. Los borradores de respuesta están en la sección Comentarios y NUNCA se publican solos.',
    autor: 'ultron', fecha: new Date().toISOString(), con_datos_de: d.leido, resumen, resumen_ia: deIA, titular, bien: B.map(({ por_hora, red, rango, ...x }) => x), mal: M, hoy: H, hoy_acciones: H.map((_, i) => acciones[i] || null), casillas_anteriores: d.ultron?.casillas_anteriores || null, borradores: [] };
  if (PROBAR) { console.log(JSON.stringify(salida, null, 1)); return; }
  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 1) + '\n');
  console.log('ultron del día: ' + B.length + ' bien, ' + M.length + ' mal, ' + H.length + ' para hoy' + (deIA ? ', resumen de la IA' : ', resumen fijo'));
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
