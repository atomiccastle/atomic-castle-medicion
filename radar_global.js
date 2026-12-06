// El radar en TODO YouTube (no solo los canales de la lista): los Shorts más vistos de los últimos 14 días sobre
// «cómo funciona» y parecidos, en español y en inglés, con cuántas veces sacaron lo normal de su canal.
// Es lo que hacía vidIQ. Corre en GitHub cada 4 horas (se salta las de en medio) con la llave gratis de YouTube:
// cada vuelta gasta unas 410 unidades de las 10,000 diarias (4 búsquedas de 100 y unas pocas lecturas).
//
//   node radar_global.js            (con YOUTUBE_API_KEY)
//   node radar_global.js --forzar   busca aunque no hayan pasado 4 horas
//
// Deja datos/radar_global.json. Si falla, deja el de antes.
const fs = require('fs'), path = require('path');
const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'radar_global.json');
const ENV_LOCAL = (() => { try { return fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8'); } catch { return ''; } })();
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const MIO = 'UCfNobrYrrtwt64cy_PFHhJg';   // Atomic Castle: no sale en su propio radar
const CONSULTAS = [
  { q: 'cómo funciona por dentro', idioma: 'es' },
  { q: 'cómo sabe la máquina', idioma: 'es' },
  { q: 'para qué sirve esta pieza', idioma: 'es' },
  { q: 'how it works inside', idioma: 'en' },
];
const DIAS = 14;
let unidades = 0;
async function api(recurso, p, costo) {
  unidades += costo;
  const r = await fetch('https://www.googleapis.com/youtube/v3/' + recurso + '?' + new URLSearchParams({ ...p, key: llave('YOUTUBE_API_KEY') }));
  const j = await r.json();
  if (!r.ok) throw new Error(((j.error || {}).message || 'YouTube contestó ' + r.status).slice(0, 160));
  return j;
}
const segundos = d => { const m = String(d).match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };

(async () => {
  if (!llave('YOUTUBE_API_KEY')) return console.log('radar global: falta YOUTUBE_API_KEY');
  let antes = null; try { antes = JSON.parse(fs.readFileSync(SALIDA, 'utf8')); } catch {}
  if (antes && !process.argv.includes('--forzar') && Date.now() - Date.parse(antes.leido) < 230 * 6e4) return console.log('radar global: se buscó hace menos de 4 horas, se salta');
  let enLista = new Set(); try { enLista = new Set(JSON.parse(fs.readFileSync(path.join(AQUI, 'datos', 'rivales.json'), 'utf8')).canales.map(c => c.id)); } catch {}
  const desde = new Date(Date.now() - DIAS * 864e5).toISOString();
  const encontrados = new Map();   // id → consulta
  for (const c of CONSULTAS) {
    const b = await api('search', { part: 'id', type: 'video', q: c.q, order: 'viewCount', videoDuration: 'short', maxResults: 50, publishedAfter: desde, relevanceLanguage: c.idioma }, 100);
    for (const it of b.items || []) if (it.id && it.id.videoId && !encontrados.has(it.id.videoId)) encontrados.set(it.id.videoId, c);
  }
  const ids = [...encontrados.keys()], videos = [];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await api('videos', { part: 'snippet,statistics,contentDetails', id: ids.slice(i, i + 50).join(',') }, 1);
    for (const v of j.items || []) {
      const dur = segundos(v.contentDetails.duration); if (dur > 185 || v.snippet.channelId === MIO) continue;
      const leng = (v.snippet.defaultAudioLanguage || v.snippet.defaultLanguage || '').slice(0, 2); if (leng && !['es', 'en'].includes(leng)) continue;   // solo español e inglés
      const horas = Math.max(1, (Date.now() - Date.parse(v.snippet.publishedAt)) / 36e5), vistas = +v.statistics.viewCount || 0;
      videos.push({ id: v.id, titulo: v.snippet.title, canal: v.snippet.channelTitle, canal_id: v.snippet.channelId, publicado: v.snippet.publishedAt,
        vistas, por_hora: Math.round(vistas / horas), dur, idioma: encontrados.get(v.id).idioma, consulta: encontrados.get(v.id).q, en_lista: enLista.has(v.snippet.channelId) });
    }
  }
  // Lo normal de cada canal: su promedio de vistas por video (barato: 1 unidad por cada 50 canales)
  const canales = [...new Set(videos.map(v => v.canal_id))], promedio = {}, subs = {};
  for (let i = 0; i < canales.length; i += 50) {
    const j = await api('channels', { part: 'statistics', id: canales.slice(i, i + 50).join(',') }, 1);
    for (const c of j.items || []) { const n = +c.statistics.videoCount || 0; promedio[c.id] = n ? (+c.statistics.viewCount || 0) / n : null; subs[c.id] = c.statistics.hiddenSubscriberCount ? null : +c.statistics.subscriberCount || null; }
  }
  for (const v of videos) { v.subs = subs[v.canal_id] ?? null; v.veces = promedio[v.canal_id] ? Math.round(v.vistas / promedio[v.canal_id] * 10) / 10 : null; }
  const lista = videos.filter(v => v.vistas >= 20000).sort((a, b) => (b.veces ?? 0) - (a.veces ?? 0) || b.vistas - a.vistas).slice(0, 60);
  fs.writeFileSync(SALIDA, JSON.stringify({ leido: new Date().toISOString(), dias: DIAS, consultas: CONSULTAS, unidades, videos: lista }, null, 1));
  console.log('radar global: ' + lista.length + ' videos (' + lista.filter(v => !v.en_lista).length + ' de canales fuera de la lista), ' + unidades + ' unidades');
})().catch(e => console.log('radar global: no se pudo (' + e.message + ')'));
