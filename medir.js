#!/usr/bin/env node
// Mide las cuatro redes de Atomic Castle SIN navegador y guarda los números en la carpeta datos/.
// No usa a Claude ni ninguna librería: solo Node 20 o más nuevo. Corre igual en la nube (GitHub) que en la compu.
//
//   node medir.js            mide y guarda
//   node medir.js --ver      mide y solo enseña el resumen (no guarda nada)
//
// REGLA DEL CANAL: cada red se mide por separado, con su propia entrada oficial. Nunca se resta ni se mezcla.
// Si una red falla, queda como «sin dato» (vacío), nunca como cero, y el motivo va en «errores».
//
// Las llaves se leen de las variables de entorno (en GitHub: Settings → Secrets) y, si no están,
// del archivo de llaves de la compu. Nunca se imprimen ni se guardan en datos/.
//   YOUTUBE_API_KEY · META_PAGE_TOKEN · META_PAGE_ID · META_IG_ID · TIKTOK_CLIENT_KEY · TIKTOK_CLIENT_SECRET · TIKTOK_REFRESH_TOKEN
const fs = require('fs');
const path = require('path');
const { todas, grupos, deMeta } = require('./paginas.js');

const CANAL_YT = 'UCfNobrYrrtwt64cy_PFHhJg';
const INICIO_DEL_CANAL = Date.parse('2026-11-01');     // lo anterior (los TikTok de 2023) no se cuenta
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
const DATOS = path.join(__dirname, 'datos');
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');

async function json(url, opc = {}) {
  const r = await fetch(url, opc); const j = await r.json().catch(() => ({}));
  const e = j.error;
  if (e && (e.message || (e.code && e.code !== 'ok'))) throw new Error(String(e.message || e.code).slice(0, 160));
  if (!r.ok) throw new Error('contestó ' + r.status);
  return j;
}
const suma = (l, k = 'vistas') => l.reduce((a, v) => a + (v[k] || 0), 0);
// Números por día de Meta: desde antes del primer video del canal de ahora (18-nov-2026). Meta deja pedir hasta 93 días.
const DESDE_DIARIO = Math.max(Math.floor(Date.parse('2026-11-15') / 1000), Math.floor(Date.now() / 1000) - 90 * 86400);
const hastaDiario = () => Math.floor(Date.now() / 1000) + 86400;
// Instagram no acepta más de 30 días por consulta (Facebook sí, hasta 93): se parte en tramos. Desde mediados de dic-2026 el canal ya los pasa.
const tramos = (desde, hasta, dias = 30) => { const r = []; for (let a = desde; a < hasta; a += dias * 86400) r.push([a, Math.min(a + dias * 86400, hasta)]); return r; };
// Fecha de hoy en la hora del Pacífico (así cuentan los días Meta y YouTube).
const hoyPacifico = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
// Meta marca los días de Facebook con la hora en que TERMINAN (08:00 UTC del día siguiente): el día es la fecha de un día antes.
// Los de Instagram (time_series) traen la fecha del día mismo. Comprobado el 27-nov-2026 con el día en que se subió cada video
// (la máquina expendedora salió el 26: su salto cae el 26 en las dos redes). Los días que aún no llegan se quitan.
const porDia = (r, campo = 'vistas', restarDia = true) => (((r.data || [])[0] || {}).values || [])
  .map(v => ({ dia: new Date(Date.parse(v.end_time) - (restarDia ? 864e5 : 0)).toISOString().slice(0, 10), [campo]: v.value ?? null }))
  .filter(x => x.dia <= hoyPacifico());

// ───────── YouTube (llave pública: vistas exactas al momento) ─────────
async function youtube() {
  const K = llave('YOUTUBE_API_KEY'); if (!K) throw new Error('falta YOUTUBE_API_KEY');
  const H = { headers: { 'x-goog-api-key': K } }, G = 'https://www.googleapis.com/youtube/v3/';
  const c = (await json(G + 'channels?part=statistics&id=' + CANAL_YT, H)).items[0];
  // YouTube entrega 50 videos por página: se piden todas. La lista de Shorts (UUSH) puede no existir: ahí se usa la general (UU).
  const pagina = lista => async c => { const p = await json(G + 'playlistItems?part=contentDetails&maxResults=50&playlistId=' + lista + CANAL_YT.slice(2) + (c ? '&pageToken=' + encodeURIComponent(c) : ''), H); return { cosas: p.items, sigue: p.nextPageToken }; };
  let lista = 'UUSH', primera; try { primera = await pagina(lista)(); } catch { lista = 'UU'; primera = await pagina(lista)(); }
  const ids = (await todas(c => c ? pagina(lista)(c) : primera, x => x.contentDetails.videoId)).map(x => x.contentDetails.videoId);
  const vs = [];
  for (const g of grupos(ids, 50)) vs.push(...((await json(G + 'videos?part=snippet,statistics&maxResults=50&id=' + g.join(','), H)).items || []));
  const videos = vs.map(v => ({ id: v.id, titulo: v.snippet.title, publicado: v.snippet.publishedAt, portada: ((v.snippet.thumbnails || {}).high || (v.snippet.thumbnails || {}).medium || {}).url || null, vistas: Number(v.statistics.viewCount || 0), me_gusta: Number(v.statistics.likeCount || 0), comentarios: Number(v.statistics.commentCount || 0) }));
  return { seguidores: Number(c.statistics.subscriberCount), vistas: suma(videos), videos };
}

// ───────── Facebook e Instagram (permiso de la página; cada red de su propio reel) ─────────
async function meta() {
  const T = llave('META_PAGE_TOKEN'), PAG = llave('META_PAGE_ID'), IG = llave('META_IG_ID');
  if (!T || !PAG) throw new Error('faltan META_PAGE_TOKEN y META_PAGE_ID');
  const H = { headers: { authorization: 'Bearer ' + T } }, G = 'https://graph.facebook.com/v27.0/';
  const out = { facebook: null, instagram: null, errores: [] };
  try {
    const p = await json(G + PAG + '?fields=followers_count', H);
    const l = await todas(async c => deMeta(await json(G + PAG + '/video_reels?limit=50&fields=id,description,created_time,picture,views,likes.summary(true).limit(0),comments.summary(true).limit(0)' + (c ? '&after=' + encodeURIComponent(c) : ''), H)));
    const videos = l.map(r => ({ id: r.id, titulo: (r.description || '').split('\n')[0].slice(0, 110), publicado: r.created_time, portada: r.picture || null, vistas: r.views ?? null,
      me_gusta: ((r.likes || {}).summary || {}).total_count ?? null, comentarios: ((r.comments || {}).summary || {}).total_count ?? null }));
    out.facebook = { seguidores: p.followers_count, vistas: suma(videos), videos };
    // Por día: las vistas de todo lo de la página (Meta no da vistas por día de cada reel). Días de la hora del Pacífico.
    try { out.facebook.diario = porDia(await json(G + PAG + '/insights?metric=page_media_view&period=day&since=' + DESDE_DIARIO + '&until=' + hastaDiario(), H)); }
    catch (e) { out.errores.push('Facebook por día: ' + e.message); }
  } catch (e) { out.errores.push('Facebook: ' + e.message); }
  try {
    if (!IG) throw new Error('falta META_IG_ID');
    const p = await json(G + IG + '?fields=followers_count', H);
    const l = await todas(async c => deMeta(await json(G + IG + '/media?limit=50&fields=id,caption,media_product_type,timestamp,thumbnail_url,like_count,comments_count' + (c ? '&after=' + encodeURIComponent(c) : ''), H)));
    const videos = [];
    for (const m of l.filter(x => x.media_product_type === 'REELS')) {
      let v = {}; try { v = Object.fromEntries(((await json(G + m.id + '/insights?metric=views,reach,saved,shares', H)).data || []).map(x => [x.name, x.values[0].value])); } catch {}
      videos.push({ id: m.id, titulo: (m.caption || '').split('\n')[0].slice(0, 110), publicado: m.timestamp, portada: m.thumbnail_url || null, vistas: v.views ?? null, personas: v.reach ?? null,
        me_gusta: m.like_count ?? null, comentarios: m.comments_count ?? null, compartidos: v.shares ?? null, guardados: v.saved ?? null });
    }
    out.instagram = { seguidores: p.followers_count, vistas: suma(videos), videos };
    // Instagram no da vistas por día: da las cuentas alcanzadas por día (otra cosa; el tablero lo dice así).
    try {
      const dias = new Map();   // un día que salga en dos tramos cuenta una sola vez
      for (const [a, b] of tramos(DESDE_DIARIO, hastaDiario()))
        for (const x of porDia(await json(G + IG + '/insights?metric=reach&period=day&metric_type=time_series&since=' + a + '&until=' + b, H), 'alcance', false)) dias.set(x.dia, x);
      out.instagram.diario = [...dias.values()];
    }
    catch (e) { out.errores.push('Instagram por día: ' + e.message); }
  } catch (e) { out.errores.push('Instagram: ' + e.message); }
  return out;
}

// ───────── TikTok (permiso de un año; la ficha del día se pide en cada corrida) ─────────
async function tiktok() {
  const CK = llave('TIKTOK_CLIENT_KEY'), CS = llave('TIKTOK_CLIENT_SECRET'), RT = llave('TIKTOK_REFRESH_TOKEN');
  if (!CK || !CS || !RT) throw new Error('faltan las llaves de TikTok');
  const t = await json('https://open.tiktokapis.com/v2/oauth/token/', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: CK, client_secret: CS, grant_type: 'refresh_token', refresh_token: RT }) });
  if (!t.access_token) throw new Error('TikTok no dio acceso: ' + (t.error_description || t.error || 'sin motivo') + ' (hay que dar el permiso otra vez: tiktok_permiso.js)');
  const H = { authorization: 'Bearer ' + t.access_token, 'content-type': 'application/json' }, G = 'https://open.tiktokapis.com/v2/';
  const u = (await json(G + 'user/info/?fields=follower_count,likes_count,video_count', { headers: H })).data.user;
  // TikTok entrega 20 videos por página: se piden todas. Si una página falla, la red queda «sin dato», nunca con un total a medias.
  const lista = new Map(); let cursor;
  for (let i = 0; ; i++) {
    if (i >= 100) throw new Error('TikTok no terminó de entregar la lista de videos');
    const d = (await json(G + 'video/list/?fields=id,title,create_time,cover_image_url,view_count,like_count,comment_count,share_count', { method: 'POST', headers: H, body: JSON.stringify({ max_count: 20, ...(cursor ? { cursor } : {}) }) })).data;
    for (const v of d.videos || []) lista.set(v.id, v);
    if (!d.has_more) break;
    cursor = d.cursor;
  }
  const videos = [...lista.values()].filter(v => v.create_time * 1000 >= INICIO_DEL_CANAL).map(v => ({ id: v.id, titulo: (v.title || '').split('\n')[0].slice(0, 110), publicado: new Date(v.create_time * 1000).toISOString(), portada: v.cover_image_url || null,
    vistas: v.view_count, me_gusta: v.like_count, comentarios: v.comment_count, compartidos: v.share_count }));
  // Si TikTok cambió el permiso de fondo al renovarlo, la nube no puede guardarlo: se avisa para darlo otra vez.
  return { seguidores: u.follower_count, vistas: suma(videos), videos, aviso: t.refresh_token && t.refresh_token !== RT ? 'TikTok entregó un permiso nuevo: hay que actualizar TIKTOK_REFRESH_TOKEN' : null };
}

(async () => {
  const ahora = new Date().toISOString();
  const m = { leido: ahora, youtube: null, facebook: null, instagram: null, tiktok: null, errores: [] };
  try { m.youtube = await youtube(); } catch (e) { m.errores.push('YouTube: ' + e.message); }
  try { const x = await meta(); m.facebook = x.facebook; m.instagram = x.instagram; m.errores.push(...x.errores); } catch (e) { m.errores.push('Meta: ' + e.message); }
  try { m.tiktok = await tiktok(); if (m.tiktok.aviso) m.errores.push('TikTok: ' + m.tiktok.aviso); } catch (e) { m.errores.push('TikTok: ' + e.message); }

  const REDES = ['facebook', 'instagram', 'tiktok', 'youtube'];
  const v = r => m[r] ? m[r].vistas : '', s = r => m[r] ? m[r].seguidores : '';
  const total = REDES.every(r => m[r]) ? REDES.reduce((a, r) => a + m[r].vistas, 0) : '';   // el total solo existe si se midieron las cuatro
  console.log(REDES.map(r => r + ': ' + (m[r] ? m[r].vistas.toLocaleString('en-US') + ' vistas, ' + m[r].seguidores.toLocaleString('en-US') + ' seguidores' : 'SIN DATO')).join('\n'));
  console.log('total: ' + (total === '' ? 'sin dato (faltó una red)' : total.toLocaleString('en-US')));
  if (m.errores.length) console.log('errores:\n  ' + m.errores.join('\n  '));
  if (process.argv.includes('--ver')) return;

  fs.mkdirSync(DATOS, { recursive: true });
  fs.writeFileSync(path.join(DATOS, 'ultima.json'), JSON.stringify(m, null, 1));
  const agrega = (archivo, cabecera, filas) => { const f = path.join(DATOS, archivo); if (!fs.existsSync(f)) fs.writeFileSync(f, cabecera + '\n'); if (filas.length) fs.appendFileSync(f, filas.join('\n') + '\n'); };
  agrega('historial.csv', 'fecha_utc,facebook_vistas,instagram_vistas,tiktok_vistas,youtube_vistas,total_vistas,facebook_seguidores,instagram_seguidores,tiktok_seguidores,youtube_suscriptores,errores',
    [[ahora, v('facebook'), v('instagram'), v('tiktok'), v('youtube'), total, s('facebook'), s('instagram'), s('tiktok'), s('youtube'), m.errores.length].join(',')]);
  agrega('por_video.csv', 'fecha_utc,red,id,vistas,me_gusta,comentarios,compartidos',
    REDES.flatMap(r => m[r] ? m[r].videos.map(x => [ahora, r, x.id, x.vistas ?? '', x.me_gusta ?? '', x.comentarios ?? '', x.compartidos ?? ''].join(',')) : []));
  // Si no se pudo medir NINGUNA red, la corrida se marca como fallida para que GitHub avise por correo.
  if (REDES.every(r => !m[r])) process.exit(1);
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
