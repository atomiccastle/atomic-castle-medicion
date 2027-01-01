#!/usr/bin/env node
// Rivales y virales: lo que subieron los canales del nicho y cuáles le están ganando a lo normal de su canal.
// Corre en GitHub (con la llave de YouTube de los Secrets) y en la compu. Sin navegador, sin Claude.
//
//   node rivales.js            mide si la última vez fue hace más de 55 minutos (cada hora, desde el plan de paga de Cloudflare)
//   node rivales.js --forzar   mide ya
//
// Gasta unas 103 unidades de la llave de YouTube por vuelta (65 canales, 31-dic-2026): 1 por cada 50 canales, 1 por la lista de
// Shorts de cada canal y 1 por cada 50 videos. Cada hora son unas 2,500 de las 10,000 del día; sube con cada canal nuevo.
// Si se acaba el permiso del día, para ahí mismo y deja la lista de antes (el 29-dic-2026 guardó una vacía encima).
// «Outlier» (como en vidIQ): las vistas de un video entre las vistas normales (la mediana) de su propio canal. Desde el
// 24-dic-2026, en «lo que subieron» y en los virales del mes ese número son las veces justas (veces_justas.js): lo normal de un
// canal nunca cuenta como menos de 10,000 vistas, para que un canal que casi no tiene vistas no llene la lista de virales con
// videos de 2 mil. El catálogo guarda el número sin ajustar (la estadística de temas y los guiones de rivales siempre lo usaron así).
const fs = require('fs');
const path = require('path');
const { vecesJustas } = require('./veces_justas.js');
const nicho = require('./nicho.js');
const cuota = require('./cuota_youtube.js');

const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'rivales.json');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');

const CADA_MIN = 55;               // no medir más seguido que esto (salvo --forzar)
const HORAS_RECIENTES = 72;        // «lo que subieron»: los videos de las últimas 72 horas
const DIAS_VIRALES = 30;           // «virales del mes»
const OUTLIER_VIRAL = 5;           // desde cuántas veces lo normal se cuenta como viral
const MAX_SHORT_S = 180;           // YouTube llama Short a lo de 3 minutos o menos

if (!process.argv.includes('--forzar') && fs.existsSync(SALIDA)) {
  const antes = JSON.parse(fs.readFileSync(SALIDA, 'utf8'));
  const min = (Date.now() - Date.parse(antes.leido)) / 6e4;
  if (min < CADA_MIN) { console.log('rivales: medidos hace ' + Math.round(min) + ' min; toca dentro de ' + Math.round(CADA_MIN - min) + ' min'); process.exit(0); }
}

const leeLista = (f, idioma, nuevo = false) => {
  const ruta = path.join(AQUI, 'rivales', f); if (!fs.existsSync(ruta)) return [];
  return fs.readFileSync(ruta, 'utf8').split(/\r?\n/)
    .map(l => l.match(/^\s*(UC[\w-]{22})\s*(?:#\s*([^(]*))?/)).filter(Boolean).map(m => ({ id: m[1], nombre: (m[2] || '').trim(), idioma, ...(nuevo ? { nuevo: true } : {}) }));
};
// Los de tu lista y los que encontró solo el radar (descubre_canales.js); si uno está en las dos, cuenta el de tu lista.
// Los que la revisión de nicho dejó fuera (rivales/canales-revisados.txt, nicho.js) ya no se miden.
const LISTAS = nicho.leeNicho(path.join(AQUI, 'rivales'));
const canales = [...leeLista('canales.txt', 'es'), ...leeLista('canales-ingles.txt', 'en'), ...leeLista('canales-descubiertos.txt', 'es', true), ...leeLista('canales-descubiertos-ingles.txt', 'en', true)]
  .filter((c, i, a) => a.findIndex(x => x.id === c.id) === i)
  .filter(c => nicho.estadoDe(c.id, LISTAS) !== 'fuera');
const banco = JSON.parse(fs.readFileSync(path.join(AQUI, 'rivales', 'banco.json'), 'utf8')).temas;

const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim();
const temaDe = titulo => { const t = ' ' + norm(titulo) + ' '; return banco.find(b => b.palabras.some(p => t.includes(' ' + norm(p) + ' '))) || null; };
const segundos = d => { const m = (d || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : null; };
const mediana = l => { const s = l.filter(x => x != null).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

(async () => {
  const K = llave('YOUTUBE_API_KEY'); if (!K) { console.error('ERROR: falta YOUTUBE_API_KEY'); process.exit(1); }
  const H = { headers: { 'x-goog-api-key': K } }, G = 'https://www.googleapis.com/youtube/v3/';
  let unidades = 0;
  const pide = async url => { unidades++; const r = await fetch(G + url, H); const j = await r.json().catch(() => ({})); if (j.error) throw new Error(String(j.error.message || j.error.code).slice(0, 140)); return j; };
  const errores = [], ahora = Date.now();
  const sinCuota = e => { if (cuota.esCuota(e)) throw new Error(cuota.AVISO + ' Se queda la lista de rivales de antes.'); };

  // 1. Datos de todos los canales (de 50 en 50: 1 unidad cada tanda)
  const info = {};
  for (let i = 0; i < canales.length; i += 50) {
    try { for (const c of (await pide('channels?part=snippet,statistics&id=' + canales.slice(i, i + 50).map(c => c.id).join(','))).items || [])
      info[c.id] = { nombre: c.snippet.title, subs: c.statistics.hiddenSubscriberCount ? null : Number(c.statistics.subscriberCount), vistas: Number(c.statistics.viewCount || 0), videos: Number(c.statistics.videoCount || 0) }; }
    catch (e) { sinCuota(e); errores.push('canales: ' + e.message); }
  }
  // 2. La lista de Shorts de cada canal (los últimos 30)
  const idsPorCanal = {};
  for (const c of canales) {
    try { idsPorCanal[c.id] = ((await pide('playlistItems?part=contentDetails&maxResults=30&playlistId=UUSH' + c.id.slice(2))).items || []).map(x => x.contentDetails.videoId); }
    catch (e) {
      sinCuota(e);
      try { idsPorCanal[c.id] = ((await pide('playlistItems?part=contentDetails&maxResults=30&playlistId=UU' + c.id.slice(2))).items || []).map(x => x.contentDetails.videoId); }
      catch (e2) { sinCuota(e2); errores.push((c.nombre || c.id) + ': ' + e2.message); idsPorCanal[c.id] = []; }
    }
  }
  // 3. Los datos de esos videos (de 50 en 50)
  const todos = Object.values(idsPorCanal).flat(), vids = {};
  for (let i = 0; i < todos.length; i += 50) {
    try { for (const v of (await pide('videos?part=snippet,statistics,contentDetails&id=' + todos.slice(i, i + 50).join(','))).items || []) vids[v.id] = v; }
    catch (e) { sinCuota(e); errores.push('videos: ' + e.message); }
  }

  const salidaCanales = [], recientes = [], virales = [], catalogo = [];
  for (const c of canales) {
    const lista = (idsPorCanal[c.id] || []).map(id => vids[id]).filter(Boolean).map(v => ({
      id: v.id, titulo: v.snippet.title, publicado: v.snippet.publishedAt, vistas: Number(v.statistics.viewCount || 0),
      me_gusta: v.statistics.likeCount != null ? Number(v.statistics.likeCount) : null, comentarios: v.statistics.commentCount != null ? Number(v.statistics.commentCount) : null,
      dur: segundos(v.contentDetails.duration) })).filter(v => v.dur == null || v.dur <= MAX_SHORT_S);
    // Lo normal del canal: la mediana de sus Shorts de más de 3 días (los recién nacidos todavía no juntan sus vistas)
    const maduros = lista.filter(v => ahora - Date.parse(v.publicado) > 3 * 864e5);
    const med = mediana((maduros.length >= 5 ? maduros : lista).map(v => v.vistas));
    const nombre = ((info[c.id] || {}).nombre || c.nombre || c.id).trim();
    salidaCanales.push({ id: c.id, nombre, idioma: c.idioma, ...(c.nuevo ? { nuevo: true } : {}), subs: (info[c.id] || {}).subs ?? null, mediana: med, shorts: lista.length, videos: (info[c.id] || {}).videos || null });   // videos: cuántos tiene el canal en total (para «quién crece más por video subido», posiciones.js)
    for (const v of lista) {
      const horas = (ahora - Date.parse(v.publicado)) / 36e5, deSuCanal = med ? Math.round(v.vistas / med * 10) / 10 : null;
      const fila = { canal: nombre, canal_id: c.id, idioma: c.idioma, ...(c.nuevo ? { nuevo: true } : {}), id: v.id, titulo: v.titulo, publicado: v.publicado, horas: Math.round(horas * 10) / 10,
        vistas: v.vistas, por_hora: horas > 0.5 ? Math.round(v.vistas / horas) : null, outlier: vecesJustas(v.vistas, deSuCanal),
        dur: v.dur, tema: (temaDe(v.titulo) || {}).n ?? null };
      // El catálogo (los últimos 30 Shorts de cada canal) es lo que busca «¿Ya está hecho?» en el tablero
      catalogo.push({ c: salidaCanales.length - 1, id: v.id, t: v.titulo, p: v.publicado.slice(0, 10), v: v.vistas, o: deSuCanal });
      if (horas <= HORAS_RECIENTES) recientes.push(fila);
      if (horas <= DIAS_VIRALES * 24 && fila.outlier != null && fila.outlier >= OUTLIER_VIRAL) virales.push(fila);
    }
  }
  recientes.sort((a, b) => (b.por_hora || 0) - (a.por_hora || 0));
  virales.sort((a, b) => b.outlier - a.outlier);

  const salida = { leido: new Date().toISOString(), unidades, canales: salidaCanales, recientes, virales: virales.slice(0, 40), catalogo, errores };
  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 1));
  // La historia de cada rival: una fila por canal y por día (hora del Pacífico), que nunca se borra. Si ya hay fila de hoy, se cambia por la más nueva.
  {
    const FH = path.join(path.dirname(SALIDA), 'historia_rivales.csv'), hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
    const viejas = fs.existsSync(FH) ? fs.readFileSync(FH, 'utf8').trim().split(/\r?\n/).slice(1).filter(l => l && !l.startsWith(hoy + ',')) : [];
    const limpio = s => String(s ?? '').replace(/[,\n\r]/g, ' ');
    const nuevas = salidaCanales.filter(c => info[c.id]).map(c => [hoy, c.id, limpio(c.nombre), c.idioma, c.subs ?? '', info[c.id].vistas, info[c.id].videos, c.mediana != null ? Math.round(c.mediana) : ''].join(','));
    if (nuevas.length) fs.writeFileSync(FH, 'dia_pacifico,canal_id,nombre,idioma,suscriptores,vistas_canal,videos_canal,mediana_shorts\n' + [...viejas, ...nuevas].join('\n') + '\n');
  }
  // El historial de cada Short en Ultron (Worker de Cloudflare): con él, el plugin compara un video contra los de su canal
  // a la misma edad (YouTube solo da las vistas de hoy). Si falla, no detiene nada.
  let enHistoria = '';
  const U = llave('ULTRON_URL'), T = llave('ULTRON_SITIO_TOKEN');
  if (U && T) {
    const porCanal = {}; for (const f of catalogo) (porCanal[salidaCanales[f.c].id] ||= []).push(f.id);
    const cuerpo = { canales: salidaCanales.map(c => ({ id: c.id, v: (porCanal[c.id] || []).map(id => vids[id]).filter(Boolean)
      .map(v => [v.id, Date.parse(v.snippet.publishedAt), Number(v.statistics.viewCount || 0)]) })) };
    try {
      const r = await fetch(U.replace(/\/+$/, '') + '/historia-canales', { method: 'POST', signal: AbortSignal.timeout(20000),
        headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
      enHistoria = r.ok ? ', historial en Ultron: ' + ((await r.json()).canales) + ' canales' : ', historial en Ultron: falló (' + r.status + ')';
    } catch (e) { enHistoria = ', historial en Ultron: falló (' + e.message + ')'; }
  }
  const conTema = recientes.filter(r => r.tema != null);
  console.log('rivales: ' + salidaCanales.length + ' canales, ' + recientes.length + ' videos de las últimas ' + HORAS_RECIENTES + ' h, ' + virales.length + ' virales del mes (' + OUTLIER_VIRAL + '× o más), ' + unidades + ' unidades' + enHistoria
    + (conTema.length ? '\n  OJO, temas del banco: ' + conTema.map(r => '#' + r.tema + ' «' + r.titulo.slice(0, 50) + '» (' + r.canal + ')').join(' · ') : '')
    + (errores.length ? '\n  errores: ' + errores.join(' · ') : ''));
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
