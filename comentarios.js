#!/usr/bin/env node
// Comentarios de tus videos en Instagram y YouTube (Facebook pide el permiso «pages_read_user_content», que no está;
// TikTok no deja leer comentarios con su entrada oficial). Corre en GitHub y en la compu, cada 2 horas.
//
//   node comentarios.js            lee si la última vez fue hace más de 110 minutos
//   node comentarios.js --forzar   lee ya
//
// Gasta en YouTube 1 unidad por video (unos 8). No guarda nombres de quien comenta: solo el texto, los me gusta y la fecha.
const fs = require('fs');
const path = require('path');

const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'comentarios.json');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const CADA_MIN = 110, POR_VIDEO = 50;

if (!process.argv.includes('--forzar') && fs.existsSync(SALIDA)) {
  const min = (Date.now() - Date.parse(JSON.parse(fs.readFileSync(SALIDA, 'utf8')).leido)) / 6e4;
  if (min < CADA_MIN) { console.log('comentarios: leídos hace ' + Math.round(min) + ' min; toca dentro de ' + Math.round(CADA_MIN - min) + ' min'); process.exit(0); }
}

const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Una pregunta: lleva «?» o empieza como pregunta («cómo…», «por qué…», «qué pasa si…»)
const esPregunta = t => /\?/.test(t) || /^\s*[¿¡]?\s*(como|por ?que|que|cual|cuales|donde|cuanto|cuanta|quien|se puede|y si|sirve)\b/.test(norm(t));
const ultima = JSON.parse(fs.readFileSync(path.join(AQUI, 'datos', 'ultima.json'), 'utf8'));

(async () => {
  const errores = [], videos = [];
  // Instagram (con el permiso de la página)
  const T = llave('META_PAGE_TOKEN');
  if (T && ultima.instagram) for (const v of ultima.instagram.videos) {
    try {
      const r = await (await fetch('https://graph.facebook.com/v27.0/' + v.id + '/comments?fields=id,text,timestamp,like_count&limit=' + POR_VIDEO, { headers: { authorization: 'Bearer ' + T } })).json();
      let enlace = null; try { enlace = (await (await fetch('https://graph.facebook.com/v27.0/' + v.id + '?fields=permalink', { headers: { authorization: 'Bearer ' + T } })).json()).permalink || null; } catch {}
      if (r.error) throw new Error(r.error.message.slice(0, 120));
      videos.push({ red: 'instagram', id: v.id, enlace, comentarios: (r.data || []).map(c => ({ id: c.id, texto: (c.text || '').slice(0, 600), me_gusta: c.like_count ?? 0, fecha: c.timestamp, pregunta: esPregunta(c.text) })) });
    } catch (e) { errores.push('Instagram ' + v.id + ': ' + e.message); }
  }
  // YouTube (con la llave pública)
  const K = llave('YOUTUBE_API_KEY');
  if (K && ultima.youtube) for (const v of ultima.youtube.videos) {
    if (!v.comentarios) { videos.push({ red: 'youtube', id: v.id, enlace: 'https://www.youtube.com/watch?v=' + v.id, comentarios: [] }); continue; }
    try {
      const r = await (await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&order=relevance&textFormat=plainText&maxResults=' + POR_VIDEO + '&videoId=' + v.id, { headers: { 'x-goog-api-key': K } })).json();
      if (r.error) throw new Error(String(r.error.message).slice(0, 120));
      videos.push({ red: 'youtube', id: v.id, enlace: 'https://www.youtube.com/watch?v=' + v.id, comentarios: (r.items || []).map(i => { const s = i.snippet.topLevelComment.snippet;
        return { id: i.id, enlace: 'https://www.youtube.com/watch?v=' + v.id + '&lc=' + i.id, texto: (s.textDisplay || '').slice(0, 600), me_gusta: s.likeCount ?? 0, fecha: s.publishedAt, respuestas: i.snippet.totalReplyCount ?? 0, pregunta: esPregunta(s.textDisplay) }; }) });
    } catch (e) { errores.push('YouTube ' + v.id + ': ' + e.message); }
  }
  fs.writeFileSync(SALIDA, JSON.stringify({ leido: new Date().toISOString(), videos, errores,
    no_se_leen: ['Facebook: falta el permiso pages_read_user_content', 'TikTok: su entrada oficial no da comentarios'] }, null, 1));
  const total = videos.reduce((a, v) => a + v.comentarios.length, 0), preg = videos.reduce((a, v) => a + v.comentarios.filter(c => c.pregunta).length, 0);
  console.log('comentarios: ' + total + ' de ' + videos.length + ' videos (' + preg + ' preguntas)' + (errores.length ? '; errores: ' + errores.join(' · ') : ''));
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
