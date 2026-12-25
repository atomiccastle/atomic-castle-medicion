#!/usr/bin/env node
// Habla con el Video Hub en Ultron con la llave del despertador (HUB_TOKEN). Lo usan el despertador y Claude.
//
//   node hub/hub.js tarjetas                              las tarjetas del hub (número, nombre, etapa, estado)
//   node hub/hub.js avance <id> <0-1> [mensaje]           cuánto lleva un trabajo
//   node hub/hub.js fin <id> <hecho|error|pregunta> <mensaje>   termina un trabajo (manda el aviso al celular)
//   node hub/hub.js subir <n> <tipo> <archivo>            sube un archivo a la tarjeta (borrador, audio, foto, miniatura)
//   node hub/hub.js carpeta <tarjeta> <carpeta>           liga la tarjeta con la carpeta de su video en films
//   node hub/hub.js notas <tarjeta>                       trae las notas del hub a la carpeta del video (NOTAS.md y notas/)
//   node hub/hub.js hechas <tarjeta>                      regresa al hub las notas que quedaron hechas (con su respuesta)
//   node hub/hub.js aprendizaje                         escribe guias/Lo que pides en los borradores.md (lo que aprendió Ultron)
//   node hub/hub.js borrador <tarjeta>                    pide a la compu subir el borrador nuevo; al terminar llega el aviso
//   node hub/hub.js guion <tarjeta> <archivo>             sube el guion de guiones/<archivo> a la tarjeta (versión nueva) y los liga
//   node hub/hub.js guion-notas <tarjeta>                 tus notas y cambios sin guardar del guion (para corregirlo en el chat)
//   node hub/hub.js guion-hechas <tarjeta>                tras subir el guion corregido, marca hechas las notas de versiones anteriores
//   node hub/hub.js paquete <tarjeta>                     arma Atomic/videos/<nombre>/ con lo aprobado (video, miniatura, guion, texto, .srt)
//                                                         y enseña lo que se va a publicar en cada red. NO publica nada.
//   node hub/hub.js publicado <tarjeta> <enlace>…         ya salió: guarda los enlaces y la tarjeta pasa a «Publicados»
//
// Llaves: ULTRON_URL y HUB_TOKEN de las variables del sistema o de films/.env. Nunca se imprimen.
const fs = require('fs');
const ENV_LOCAL = (() => { try { return fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8'); } catch { return ''; } })();
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const URL_U = () => (llave('ULTRON_URL') || 'https://ultron.ultron-worker.workers.dev').replace(/\/+$/, '');

// Una llamada a Ultron: con cuerpo es POST, sin cuerpo es GET
async function ultronHub(ruta, cuerpo) {
  const token = llave('HUB_TOKEN');
  if (!token) throw new Error('falta HUB_TOKEN (corre: node hub/llave.js)');
  const r = await fetch(URL_U() + ruta, { method: cuerpo === undefined ? 'GET' : 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Ultron contestó ' + r.status);
  return j;
}
// Sube un archivo a la tarjeta n. Tipos: borrador, audio, foto, miniatura, tira, datos
async function subir(n, tipo, archivo) {
  const token = llave('HUB_TOKEN');
  if (!token) throw new Error('falta HUB_TOKEN (corre: node hub/llave.js)');
  // El archivo entero en memoria (hasta 95 MB) y con tope de 10 min: el envío por flujo, al fallar, dejó al despertador sin red
  let r;
  try {
    r = await fetch(URL_U() + '/hub/subir?n=' + encodeURIComponent(n) + '&tipo=' + encodeURIComponent(tipo), { method: 'PUT',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/octet-stream' }, body: fs.readFileSync(archivo), signal: AbortSignal.timeout(600000) });
  } catch (e) {   // «fetch failed» solo no dice nada: la causa (ECONNRESET, ETIMEDOUT, certificado…) viene en e.cause
    const c = e && e.cause; throw new Error('No se pudo subir ' + tipo + ': ' + ((c && (c.code || c.message)) || (e && e.message) || e));
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Ultron contestó ' + r.status);
  return j;
}
// Pide un trabajo como si tocaras su botón en el hub (si ya está en fila o corriendo, Ultron no lo duplica)
async function pideTrabajo(n, tipo, datos) {
  const token = llave('ULTRON_SITIO_TOKEN');
  if (!token) throw new Error('falta ULTRON_SITIO_TOKEN en films/.env');
  const r = await fetch(URL_U() + '/hub/trabajo', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ n: Number(n), tipo, datos }), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Ultron contestó ' + r.status);
  return j;
}
// Baja un archivo del hub (por ejemplo la foto de una nota) a un archivo local
async function bajar(clave, destino) {
  const r = await fetch(URL_U() + '/hub/archivo-de?clave=' + encodeURIComponent(clave), { headers: { authorization: 'Bearer ' + llave('HUB_TOKEN') }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error('No se pudo bajar ' + clave + ' (' + r.status + ')');
  fs.writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
}
// Lo que Ultron aprendió de tus notas del hub, escrito para Claude (lo lee antes de un video nuevo o de corregir)
const F_APRENDIZAJE = require('path').join(__dirname, '..', '..', 'guias', 'Lo que pides en los borradores.md');
function mdAprendizaje(resumen, fecha) {
  const cuerpo = resumen && resumen.total ? resumen.texto : '- Todavía no hay notas en el Video Hub.';
  return '# Lo que pides en los borradores\n\n' +
    'Lo escribe solo el despertador del Video Hub con lo que Ultron aprendió de tus notas (de todos los videos). Al día: ' + fecha + '\n\n' +
    'Antes de un video nuevo o de corregir uno, léelo y adelántate: lo que el usuario suele pedir ya debe venir hecho.\n\n' + cuerpo + '\n';
}
// Lo mismo, de los guiones: lo que Claude lee antes de escribir el siguiente
const F_GUIONES = require('path').join(__dirname, '..', '..', 'guias', 'Lo que pides en los guiones.md');
function mdGuiones(resumen, fecha) {
  const cuerpo = resumen && resumen.texto ? resumen.texto : '- Todavía no hay cambios ni decisiones tuyas en los guiones del Video Hub.';
  return '# Lo que pides en los guiones\n\n' +
    'Lo escribe solo el despertador del Video Hub con lo que Ultron aprendió de tus guiones: lo que cambias en el hub, los avisos que aceptas o quitas y cómo le fue a cada video. Al día: ' + fecha + '\n\n' +
    'Antes de escribir un guion, léelo y adelántate: lo que el usuario suele cambiar ya debe venir así.\n\n' + cuerpo + '\n';
}
// El corpus para Ultron: el gancho de cada guion de guiones/ con cómo le fue a su video en el tablero (node tablero.js --evaluacion)
async function subeCorpusGuiones() {
  const path = require('path'), { execFileSync } = require('child_process'), G = require('./guion.js');
  const dir = path.join(__dirname, '..', '..', 'guiones');
  const archivos = fs.readdirSync(dir).filter(f => f.endsWith('.md') && !/para grabar/i.test(f)).map(f => ({ nombre: f, md: fs.readFileSync(path.join(dir, f), 'utf8'), mtime: fs.statSync(path.join(dir, f)).mtimeMs }));
  let mapa = {}; try { mapa = JSON.parse(fs.readFileSync(path.join(__dirname, 'guiones-videos.json'), 'utf8')); } catch {}
  let videos = [];
  try { videos = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, '..', 'tablero.js'), '--evaluacion'], { cwd: path.join(__dirname, '..'), maxBuffer: 64 * 1024 * 1024, timeout: 120000, windowsHide: true }).toString('utf8')).videos || []; } catch {}
  const corpus = G.corpusGuiones(archivos, mapa, videos);
  await ultronHub('/hub/aprendizaje-guion', { corpus });
  return corpus;
}
async function escribeAprendizaje() {
  try { await subeCorpusGuiones(); } catch (e) { console.error('No se pudo subir el corpus de guiones: ' + e.message); }
  const { resumen, guiones } = await ultronHub('/hub/aprendizaje');
  const fecha = new Date().toLocaleString('es-MX', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short' });
  fs.mkdirSync(require('path').dirname(F_APRENDIZAJE), { recursive: true });
  fs.writeFileSync(F_APRENDIZAJE, mdAprendizaje(resumen, fecha));
  fs.writeFileSync(F_GUIONES, mdGuiones(guiones, fecha));
  return resumen;
}
module.exports = { ultronHub, pideTrabajo, subir, bajar, llave, URL_U, mdAprendizaje, mdGuiones, escribeAprendizaje, subeCorpusGuiones, F_APRENDIZAJE, F_GUIONES };

if (require.main === module) (async () => {
  const [cmd, a, b, ...resto] = process.argv.slice(2);
  if (cmd === 'tarjetas') {
    const { tarjetas } = await ultronHub('/hub/tarjetas');
    for (const t of tarjetas) console.log('#' + t.n + ' · ' + t.nombre + ' · ' + t.etapa + ' · ' + t.estado + (t.borrado ? ' · borrada' : t.publicado ? ' · publicada' : ''));
    if (!tarjetas.length) console.log('No hay tarjetas en el hub.');
  } else if (cmd === 'avance') {
    await ultronHub('/hub/avance', { id: a, avance: Number(b), mensaje: resto.join(' ') || undefined }); console.log('ok');
  } else if (cmd === 'fin') {
    await ultronHub('/hub/fin', { id: a, estado: b, mensaje: resto.join(' ') }); console.log('ok');
  } else if (cmd === 'carpeta') {
    // Liga una tarjeta con la carpeta de su video en films (para los trabajos del borrador)
    const path = require('path'), F = path.join(__dirname, 'carpetas.json'), films = 'C:/Users/ev3re/Documents/VideoHub/films';
    if (!/^\d+$/.test(a || '') || !/^[\w.-]+$/.test(b || '')) throw new Error('Usa: carpeta <tarjeta> <nombre de la carpeta en films>');
    if (!fs.existsSync(path.join(films, b))) throw new Error('No existe la carpeta films/' + b);
    let mapa = {}; try { mapa = JSON.parse(fs.readFileSync(F, 'utf8')); } catch {}
    mapa[a] = b; fs.writeFileSync(F, JSON.stringify(mapa, null, 2) + '\n');
    console.log('Tarjeta ' + a + ' → films/' + b);
  } else if (cmd === 'subir') {
    const r = await subir(Number(a), b, resto[0]);
    console.log('Subido: ' + r.clave + ' (versión ' + r.version + ')');
  } else if (cmd === 'borrador') {
    // Pide el trabajo «El borrador» como el botón del hub: el despertador sube borrador, tira y datos, y al terminar avisa al celular
    const path = require('path'), mapa = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'carpetas.json'), 'utf8')); } catch { return {}; } })();
    if (!/^\d+$/.test(a || '')) throw new Error('Usa: borrador <tarjeta>');
    if (!mapa[a]) throw new Error('La tarjeta ' + a + ' no tiene carpeta: node hub/hub.js carpeta ' + a + ' <nombre>');
    // Si render/borrador.mp4 ya está armado, va en la fila ligera (no espera detrás de un render ni de armar escenas)
    const films = 'C:/Users/ev3re/Documents/VideoHub/films';
    const listo = fs.existsSync(require('path').join(films, mapa[a], 'render', 'borrador.mp4'));
    await pideTrabajo(a, 'subir_borrador', listo ? { nombre: mapa[a], listo: true } : { nombre: mapa[a] });
    console.log('Pedido: tu compu ' + (listo ? 'sube ya el borrador armado' : 'renderiza y sube el borrador') + ' de ' + mapa[a] + ' (tarjeta ' + a + ') y te avisa al celular cuando esté en el hub.');
  } else if (cmd === 'guion') {
    // Sube el guion de guiones/<archivo> a la tarjeta (versión nueva en el hub) y liga la tarjeta con ese archivo
    if (!/^\d+$/.test(a || '') || !b) throw new Error('Usa: guion <tarjeta> <archivo en guiones/, por ejemplo serie-de-luces.md>');
    const r = await require('./trabajos.js').subeGuion(Number(a), b);
    console.log('Guion ' + require('path').basename(b) + ' en la tarjeta ' + a + ' (versión ' + r.version + ').');
  } else if (cmd === 'guion-notas') {
    // Lo que dejaste en el guion del hub para Claude: tus notas y tus cambios que todavía no se guardan en el archivo
    if (!/^\d+$/.test(a || '')) throw new Error('Usa: guion-notas <tarjeta>');
    const { guion, ediciones, notas } = await ultronHub('/hub/guion-de?n=' + a);
    if (!guion) { console.log('La tarjeta ' + a + ' no tiene guion en el hub.'); return; }
    const frases = new Map(guion.datos.parrafos.flat().map((f, i) => [f.id, { i: i + 1, texto: f.texto }]));
    const de = id => { const f = frases.get(id); return f ? 'Frase ' + f.i + ' («' + f.texto + '»)' : id; };
    console.log('Guion ' + guion.archivo + ', versión ' + guion.version + '.');
    const pend = (notas || []).filter(x => x.estado === 'pendiente');
    console.log('\nNotas para Claude (' + pend.length + '):'); for (const x of pend) console.log('- ' + de(x.frase) + ': ' + x.texto);
    const sin = (ediciones || []).filter(e => e.version === guion.version && !e.aplicada);
    console.log('\nCambios sin guardar (' + sin.length + '):'); for (const e of sin) console.log('- ' + de(e.frase) + ' → ' + (e.despues ? '«' + e.despues + '»' : '(borrada)') + (e.quien === 'ultron' ? ' (sugerencia de Ultron que aceptaste)' : ''));
  } else if (cmd === 'guion-hechas') {
    // Después de corregir el guion con tus notas y subir la versión nueva: las notas pendientes de versiones anteriores quedan hechas
    if (!/^\d+$/.test(a || '')) throw new Error('Usa: guion-hechas <tarjeta>');
    const { guion, notas } = await ultronHub('/hub/guion-de?n=' + a);
    if (!guion) { console.log('La tarjeta ' + a + ' no tiene guion en el hub.'); return; }
    const ids = (notas || []).filter(x => x.estado === 'pendiente' && x.version < guion.version).map(x => x.id);
    if (ids.length) await ultronHub('/hub/guion/notas-hechas', { n: Number(a), ids });
    console.log(ids.length + (ids.length === 1 ? ' nota quedó hecha' : ' notas quedaron hechas') + ' (de versiones anteriores a la ' + guion.version + ').');
  } else if (cmd === 'aprendizaje') {
    const r = await escribeAprendizaje();
    console.log((r.total ? r.total + ' notas resumidas' : 'Sin notas todavía') + ' en ' + F_APRENDIZAJE);
  } else if (cmd === 'notas' || cmd === 'hechas') {
    // notas: trae las notas del hub a la carpeta del video (NOTAS.md y notas/); hechas: regresa al hub las que quedaron hechas
    if (!/^\d+$/.test(a || '')) throw new Error('Usa: ' + cmd + ' <tarjeta>');
    const T = require('./trabajos.js'), { nombre, dir } = T.carpetaDe(Number(a)), { notas } = await ultronHub('/hub/notas-de?n=' + a);
    if (cmd === 'notas') {
      await T.escribeNotas(dir, notas);
      console.log(notas.length + ' notas del hub en films/' + nombre + '/NOTAS.md (' + notas.filter(x => x.estado !== 'hecha').length + ' pendientes).');
    } else {
      const hechas = await T.devuelveHechas(Number(a), dir, new Set(notas.filter(x => x.estado !== 'hecha').map(x => x.id)));
      console.log(hechas.length + ' notas hechas regresaron al hub.');
    }
  } else if (cmd === 'paquete') {
    // Para «publica <video>» en la conversación Video Hub: Claude enseña esto, espera el «sí» y publica como siempre
    if (!/^\d+$/.test(a || '')) throw new Error('Usa: paquete <tarjeta>');
    const path = require('path'), T = require('./trabajos.js'), { dir } = T.carpetaDe(Number(a));
    const guiones = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'guiones.json'), 'utf8')); } catch { return {}; } })();
    const films = 'C:/Users/ev3re/Documents/VideoHub/films';
    const revisaFlechas = d => new Promise((ok, mal) => require('child_process').execFile(films + '/.venv/Scripts/python.exe', [films + '/_biblioteca/candado_flechas.py', d, 'estricto'],
      { windowsHide: true, timeout: 600000 }, (e, so, se) => e ? mal(new Error(String(se || so || e.message).trim().split('\n').pop())) : ok()));
    const r = await require('./entrega.js').paquete(Number(a), { api: ultronHub, dir, atomic: path.join(__dirname, '..', '..'), guion: guiones[a], candado: revisaFlechas });
    console.log(r.resumen);
  } else if (cmd === 'publicado') {
    const enlaces = [b, ...resto].filter(Boolean);
    if (!/^\d+$/.test(a || '') || !enlaces.length) throw new Error('Usa: publicado <tarjeta> <enlace> [<enlace>…]');
    await ultronHub('/hub/entrega/publicado', { n: Number(a), enlaces });
    console.log('Tarjeta ' + a + ' publicada con ' + enlaces.length + (enlaces.length === 1 ? ' enlace' : ' enlaces') + ': pasa a «Publicados».');
  } else console.log('Usa: tarjetas | avance <id> <0-1> [mensaje] | fin <id> <hecho|error|pregunta> <mensaje> | carpeta <tarjeta> <carpeta> | subir <n> <tipo> <archivo> | notas <tarjeta> | hechas <tarjeta> | borrador <tarjeta> | guion <tarjeta> <archivo> | guion-notas <tarjeta> | paquete <tarjeta> | publicado <tarjeta> <enlace>…');
})().catch(e => { console.error('No se pudo: ' + e.message); process.exit(1); });
