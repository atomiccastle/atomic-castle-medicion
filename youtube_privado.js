// Los números PRIVADOS de YouTube (los de YouTube Studio) para el tablero: cuánto se quedan a ver, qué parte del video ven,
// la curva de retención, de dónde llegan las vistas y cuántos suscriptores dejó cada video.
// Usa el permiso de solo lectura (YouTube Analytics) que dio el usuario; desde el 28-nov-2026 ya no vence.
// Corre en GitHub cada 3 horas (se salta las corridas de en medio): YouTube Analytics lleva de 1 a 3 días de atraso.
//
//   node youtube_privado.js            (con YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET y YOUTUBE_REFRESH_TOKEN)
//   node youtube_privado.js --forzar   mide aunque no hayan pasado 3 horas
//
// Deja datos/youtube_privado.json. Si falla, deja el archivo de antes y lo dice (nunca detiene la medición).
const fs = require('fs'), path = require('path');
const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'youtube_privado.json');
const ENV_LOCAL = (() => { try { return fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8'); } catch { return ''; } })();
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const dia = ms => new Date(ms).toISOString().slice(0, 10);
const red = (n, d = 1) => n == null ? null : Math.round(n * 10 ** d) / 10 ** d;

const FUENTES = { SHORTS: 'Feed de Shorts', YT_SEARCH: 'Búsqueda de YouTube', SUBSCRIBER: 'Suscriptores e inicio', YT_CHANNEL: 'Página del canal', RELATED_VIDEO: 'Videos sugeridos',
  YT_OTHER_PAGE: 'Otras páginas de YouTube', EXT_URL: 'Fuera de YouTube', NO_LINK_OTHER: 'Directo o desconocido', PLAYLIST: 'Listas', NOTIFICATION: 'Notificaciones', HASHTAGS: 'Hashtags',
  SOUND_PAGE: 'Página del sonido', END_SCREEN: 'Pantalla final', ADVERTISING: 'Anuncios', SHORTS_CONTENT_LINKS: 'Enlaces en Shorts', CAMPAIGN_CARD: 'Tarjetas', ANNOTATION: 'Anotaciones' };

let FICHA = null;
async function ficha() {
  if (FICHA) return FICHA;
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: llave('YOUTUBE_CLIENT_ID'), client_secret: llave('YOUTUBE_CLIENT_SECRET'), refresh_token: llave('YOUTUBE_REFRESH_TOKEN'), grant_type: 'refresh_token' }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error === 'invalid_grant' ? 'el permiso de YouTube Analytics ya no sirve (renovarlo con yt_permiso.js y subirlo a GitHub)' : 'Google contestó ' + (j.error || r.status));
  return FICHA = j.access_token;
}
async function informe(metricas, { dimensiones = '', filtros = '', orden = '', max = 0, desde, hasta }) {
  const p = { ids: 'channel==MINE', startDate: desde, endDate: hasta, metrics: metricas };
  if (dimensiones) p.dimensions = dimensiones; if (filtros) p.filters = filtros; if (orden) p.sort = orden; if (max) p.maxResults = max;
  const r = await fetch('https://youtubeanalytics.googleapis.com/v2/reports?' + new URLSearchParams(p), { headers: { authorization: 'Bearer ' + await ficha() } });
  const j = await r.json();
  if (!r.ok) throw new Error(((j.error || {}).message || 'YouTube Analytics contestó ' + r.status).slice(0, 200));
  const cols = (j.columnHeaders || []).map(c => c.name);
  return (j.rows || []).map(f => Object.fromEntries(f.map((v, i) => [cols[i], v])));
}
const fuentesDe = filas => { const t = filas.reduce((a, x) => a + x.views, 0);
  return filas.map(x => ({ fuente: FUENTES[x.insightTrafficSourceType] || x.insightTrafficSourceType, vistas: x.views, pct: t ? red(100 * x.views / t) : null })); };

(async () => {
  if (!llave('YOUTUBE_REFRESH_TOKEN')) return console.log('youtube privado: falta YOUTUBE_REFRESH_TOKEN, no se mide');
  let antes = null; try { antes = JSON.parse(fs.readFileSync(SALIDA, 'utf8')); } catch {}
  if (antes && !process.argv.includes('--forzar') && Date.now() - Date.parse(antes.leido) < 170 * 6e4) return console.log('youtube privado: se midió hace menos de 3 horas, se salta');
  // Todo lo del canal: desde un año antes (el canal es más nuevo; YouTube regresa lo que haya)
  const o = { desde: dia(Date.now() - 365 * 864e5), hasta: dia(Date.now()) };
  let filas;
  try { filas = await informe('views,engagedViews,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,subscribersLost,likes,shares', { ...o, dimensiones: 'video', orden: '-views', max: 50 }); }
  catch { filas = await informe('views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,subscribersLost,likes,shares', { ...o, dimensiones: 'video', orden: '-views', max: 50 }); }
  const videos = [];
  for (const f of filas) {
    const v = { id: f.video, vistas: f.views, vistas_con_interes: f.engagedViews ?? null,
      se_quedaron_pct: f.engagedViews != null && f.views ? red(100 * f.engagedViews / f.views) : null,
      segundos_que_ven: f.averageViewDuration, parte_del_video_pct: red(f.averageViewPercentage), minutos_vistos: f.estimatedMinutesWatched,
      suscriptores: f.subscribersGained - f.subscribersLost, me_gusta: f.likes, compartidos: f.shares };
    try { v.fuentes = fuentesDe(await informe('views', { ...o, dimensiones: 'insightTrafficSourceType', orden: '-views', filtros: 'video==' + f.video })).slice(0, 5); } catch { v.fuentes = null; }
    // La curva: qué parte de quienes empezaron sigue viendo en cada punto (puede pasar de 100 si lo repiten); 20 puntos
    try {
      const c = await informe('audienceWatchRatio', { ...o, dimensiones: 'elapsedVideoTimeRatio', filtros: 'video==' + f.video, orden: 'elapsedVideoTimeRatio' });
      v.curva = c.filter((x, i) => i % 5 === 4 || i === 0).map(x => [red(x.elapsedVideoTimeRatio, 2), red(100 * x.audienceWatchRatio)]);
    } catch { v.curva = null; }
    videos.push(v);
  }
  let fuentes = null; try { fuentes = fuentesDe(await informe('views', { desde: dia(Date.now() - 28 * 864e5), hasta: o.hasta, dimensiones: 'insightTrafficSourceType', orden: '-views' })); } catch {}
  const out = { leido: new Date().toISOString(), desde: o.desde, hasta: o.hasta, nota: 'YouTube Analytics lleva de 1 a 3 días de atraso.', fuentes_28_dias: fuentes, videos };
  fs.writeFileSync(SALIDA, JSON.stringify(out, null, 1));
  console.log('youtube privado: ' + videos.length + ' videos, ' + (fuentes ? fuentes.length + ' fuentes' : 'sin fuentes'));
})().catch(e => console.log('youtube privado: no se pudo (' + e.message + ')'));
