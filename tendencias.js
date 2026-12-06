#!/usr/bin/env node
// Tendencias (2-dic-2026): lo que la gente ve y busca AHORA, fuera del nicho, para subirte a la ola con un video tuyo.
//  - YouTube «lo más popular» en Ciencia y tecnología y en Hogar y manualidades (Howto), de México y de Estados Unidos
//    (videos.list chart=mostPopular: 1 unidad de la llave por lista, 4 por vuelta).
//  - Google Trends «Tendencias ahora» de México y de Estados Unidos (su RSS público, sin llave).
//  Ultron (/redactar, tarea «tendencias-ideas») marca cada una: si encaja con el canal (un aparato o mecanismo que se puede
//  enseñar por dentro), a medias o no, con el aparato y una idea de video. Solo las nuevas: lo ya marcado se guarda.
// Corre en GitHub cada 2 horas (se salta las de en medio). Deja datos/tendencias.json; si falla, deja el de antes.
//
//   node tendencias.js            (con YOUTUBE_API_KEY y, para las ideas, ULTRON_URL y ULTRON_SITIO_TOKEN)
//   node tendencias.js --forzar   aunque no hayan pasado 2 horas
const fs = require('fs'), path = require('path');
const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'tendencias.json');
const ENV_LOCAL = (() => { try { return fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8'); } catch { return ''; } })();
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const CADA_MIN = 110;
const LISTAS = [['MX', '28', 'Ciencia y tecnología'], ['US', '28', 'Ciencia y tecnología'], ['MX', '26', 'Hogar y manualidades'], ['US', '26', 'Hogar y manualidades']];
const PAISES_GOOGLE = ['MX', 'US'];

const segundos = d => { const m = String(d).match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };
const leeAntes = () => { try { return JSON.parse(fs.readFileSync(SALIDA, 'utf8')); } catch { return null; } };
const sinEntidades = s => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

// Las búsquedas que suben en Google, de su RSS: [{ q, trafico, noticias: [títulos], pais }]
function leeRssTrends(xml, pais) {
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const it = m[1], tag = t => sinEntidades((it.match(new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>')) || [])[1]);
    const noticias = [...it.matchAll(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/g)].map(x => sinEntidades(x[1])).slice(0, 2);
    return { q: tag('title'), trafico: tag('ht:approx_traffic'), noticias, pais };
  }).filter(x => x.q);
}
// Lo más popular de una lista de YouTube: [{ id, titulo, canal, vistas, publicado, segundos, short, pais, categoria }]
async function popularesYouTube(k, [pais, cat, nombre]) {
  const p = new URLSearchParams({ part: 'snippet,statistics,contentDetails', chart: 'mostPopular', regionCode: pais, videoCategoryId: cat, maxResults: '25', key: k });
  const r = await fetch('https://www.googleapis.com/youtube/v3/videos?' + p), j = await r.json();
  if (!r.ok) throw new Error(((j.error || {}).message || 'YouTube contestó ' + r.status).slice(0, 160));
  return (j.items || []).map(v => { const s = segundos(v.contentDetails?.duration); return { id: v.id, titulo: v.snippet.title, canal: v.snippet.channelTitle, vistas: Number(v.statistics?.viewCount) || 0, publicado: v.snippet.publishedAt, segundos: s, short: s > 0 && s <= 180, pais, categoria: nombre }; });
}
// Ultron marca las nuevas, de 20 en 20 (con muchas juntas su respuesta se corta): [{ id, encaja: 'si'|'medias'|'no', aparato, idea }]
async function marcaConUltron(items, maxGrupos = 3) {
  const U = llave('ULTRON_URL'), T = llave('ULTRON_SITIO_TOKEN');
  if (!U || !T || !items.length) return [];
  const out = [];
  for (let i = 0; i < items.length && i / 20 < maxGrupos; i += 20) {
    const r = await fetch(U.replace(/\/+$/, '') + '/redactar', { method: 'POST', signal: AbortSignal.timeout(120000), headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' },
      body: JSON.stringify({ tarea: 'tendencias-ideas', items: items.slice(i, i + 20) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Ultron contestó ' + r.status);
    if (Array.isArray(j.marcas)) out.push(...j.marcas);
  }
  return out;
}

async function main() {
  const antes = leeAntes();
  if (!process.argv.includes('--forzar') && antes?.leido && Date.now() - Date.parse(antes.leido) < CADA_MIN * 60000) { console.log('tendencias: medidas hace menos de 2 horas'); return; }
  const k = llave('YOUTUBE_API_KEY'), ahora = new Date().toISOString(), errores = [];
  // lo ya visto: desde cuándo está en tendencia y lo que dijo Ultron
  const previo = new Map([...(antes?.youtube || []).map(x => ['yt:' + x.id, x]), ...(antes?.busquedas || []).map(x => ['g:' + x.pais + ':' + x.q.toLowerCase(), x])]);
  let youtube = [];
  if (k) for (const l of LISTAS) { try { youtube.push(...await popularesYouTube(k, l)); } catch (e) { errores.push('YouTube ' + l[0] + ' ' + l[2] + ': ' + e.message); } }
  else errores.push('Falta YOUTUBE_API_KEY');
  // el mismo video en dos listas: una sola vez, con sus países juntos
  const porId = new Map();
  for (const v of youtube) { const y = porId.get(v.id); if (y) { if (!y.pais.includes(v.pais)) y.pais += ' · ' + v.pais; } else porId.set(v.id, { ...v }); }
  youtube = [...porId.values()];
  let busquedas = [];
  for (const pais of PAISES_GOOGLE) {
    try { const r = await fetch('https://trends.google.com/trending/rss?geo=' + pais, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('contestó ' + r.status); busquedas.push(...leeRssTrends(await r.text(), pais)); }
    catch (e) { errores.push('Google Trends ' + pais + ': ' + e.message); }
  }
  if (!youtube.length && !busquedas.length) { console.log('tendencias: no se pudo medir (' + errores.join('; ') + '), dejo lo de antes'); return; }
  const conPrevio = (clave, x) => { const p = previo.get(clave); return { ...x, desde: p?.desde || ahora, ...(p?.encaja ? { encaja: p.encaja, aparato: p.aparato, idea: p.idea } : {}) }; };
  youtube = youtube.map(x => conPrevio('yt:' + x.id, x));
  busquedas = busquedas.map(x => conPrevio('g:' + x.pais + ':' + x.q.toLowerCase(), x));
  // Ultron, solo con las que no tienen marca
  const faltan = [...youtube.filter(x => !x.encaja).map(x => ({ id: 'yt:' + x.id, t: x.titulo, extra: x.canal })), ...busquedas.filter(x => !x.encaja).map(x => ({ id: 'g:' + x.pais + ':' + x.q.toLowerCase(), t: x.q, extra: x.noticias.join(' / ') }))];
  try {
    const marcas = new Map((await marcaConUltron(faltan)).map(m => [m.id, m]));
    for (const x of youtube) { const m = marcas.get('yt:' + x.id); if (m) Object.assign(x, { encaja: m.encaja, aparato: m.aparato, idea: m.idea }); }
    for (const x of busquedas) { const m = marcas.get('g:' + x.pais + ':' + x.q.toLowerCase()); if (m) Object.assign(x, { encaja: m.encaja, aparato: m.aparato, idea: m.idea }); }
  } catch (e) { errores.push('Ultron: ' + e.message); }
  // lo que encaja primero; luego lo más visto o buscado
  const peso = x => ({ si: 0, medias: 1 }[x.encaja] ?? 2), trafico = s => Number(String(s).replace(/[^\d]/g, '')) || 0;
  youtube.sort((a, b) => peso(a) - peso(b) || b.vistas - a.vistas);
  busquedas.sort((a, b) => peso(a) - peso(b) || trafico(b.trafico) - trafico(a.trafico));
  const salida = { leido: ahora, fuentes: 'YouTube «lo más popular» (Ciencia y tecnología, Hogar y manualidades) y Google Trends, de México y Estados Unidos', errores, youtube, busquedas };   // todos: lo ya marcado no se vuelve a mandar a Ultron
  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 1) + '\n');
  const enc = [...youtube, ...busquedas].filter(x => x.encaja === 'si').length;
  console.log('tendencias: ' + youtube.length + ' videos y ' + busquedas.length + ' búsquedas (' + enc + ' encajan con el canal)' + (errores.length ? '; avisos: ' + errores.join('; ') : ''));
}
if (require.main === module) main().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
module.exports = { leeRssTrends, segundos };
