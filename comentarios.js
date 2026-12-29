#!/usr/bin/env node
// Comentarios de tus videos en Facebook, Instagram, YouTube y TikTok (TikTok por su conector oficial, a través de Ultron),
// y los borradores de respuesta que escribe Ultron (el Worker de Cloudflare). Corre en GitHub y en la compu, cada 2 horas.
//
//   node comentarios.js            lee si la última vez fue hace más de 110 minutos
//   node comentarios.js --forzar   lee ya
//
// Con «Ultron contesta solo» prendido en el Studio (29-dic-2026), después de leer publica, descarta o te deja cada comentario
// (comentarios_auto.js). Eso solo pasa en GitHub: correrlo en la compu nunca publica.
//
// Gasta en YouTube 1 unidad por video (unos 8). No guarda nombres de quien comenta: solo el texto, los me gusta y la fecha.
// Marca «contestado» cuando ya hay una respuesta del canal; esos ya no llevan borrador.
// Facebook pide el permiso «pages_read_user_content»: mientras no esté, se salta.
const fs = require('fs');
const path = require('path');
const Auto = require('./comentarios_auto.js');

const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'comentarios.json'), F_BORRADORES = path.join(AQUI, 'datos', 'borradores.json'), F_AUTO = path.join(AQUI, 'datos', 'auto_comentarios.json');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const CADA_MIN = 110, POR_VIDEO = 50, BORRADORES_POR_VUELTA = 24, POR_LLAMADA = 6;
const CANAL_YT = 'UCfNobrYrrtwt64cy_PFHhJg';
const G = 'https://graph.facebook.com/v27.0/';

if (!process.argv.includes('--forzar') && fs.existsSync(SALIDA)) {
  const min = (Date.now() - Date.parse(JSON.parse(fs.readFileSync(SALIDA, 'utf8')).leido)) / 6e4;
  if (min < CADA_MIN) { console.log('comentarios: leídos hace ' + Math.round(min) + ' min; toca dentro de ' + Math.round(CADA_MIN - min) + ' min'); process.exit(0); }
}

const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Una pregunta: lleva «?» o empieza como pregunta («cómo…», «por qué…», «qué pasa si…»)
const esPregunta = t => /\?/.test(t) || /^\s*[¿¡]?\s*(como|por ?que|que|cual|cuales|donde|cuanto|cuanta|quien|se puede|y si|sirve)\b/.test(norm(t));
const ultima = JSON.parse(fs.readFileSync(path.join(AQUI, 'datos', 'ultima.json'), 'utf8'));
const meta = async (ruta, T) => { const r = await (await fetch(G + ruta, { headers: { authorization: 'Bearer ' + T } })).json(); if (r.error) throw new Error(r.error.message.slice(0, 140)); return r; };

(async () => {
  const errores = [], videos = [], no_se_leen = ['TikTok: su entrada oficial no da comentarios'];
  const T = llave('META_PAGE_TOKEN'), PAGINA = llave('META_PAGE_ID'), IG = llave('META_IG_ID');

  // Facebook (con el permiso de la página; necesita pages_read_user_content)
  if (T && ultima.facebook) {
    let sinPermiso = false;
    for (const v of ultima.facebook.videos) {
      if (sinPermiso) break;
      try {
        const r = await meta(v.id + '/comments?filter=toplevel&order=reverse_chronological&limit=' + POR_VIDEO
          + '&fields=id,message,created_time,like_count,comment_count,permalink_url,from{id},comments.limit(25){from{id}}', T);
        videos.push({ red: 'facebook', id: v.id, enlace: v.enlace || null, comentarios: (r.data || [])
          .filter(c => !(c.from && c.from.id === PAGINA))
          .map(c => ({ id: c.id, enlace: c.permalink_url || null, texto: (c.message || '').slice(0, 600), me_gusta: c.like_count ?? 0, fecha: c.created_time,
            respuestas: c.comment_count ?? 0, pregunta: esPregunta(c.message),
            contestado: ((c.comments && c.comments.data) || []).some(x => x.from && x.from.id === PAGINA) })) });
      } catch (e) {
        if (/permission|pages_read_user_content|#10|#200/i.test(e.message)) { sinPermiso = true; no_se_leen.unshift('Facebook: falta el permiso pages_read_user_content'); }
        else errores.push('Facebook ' + v.id + ': ' + e.message);
      }
    }
  }

  // Instagram (con el permiso de la página)
  if (T && ultima.instagram) {
    let yo = null; try { yo = IG ? (await meta(IG + '?fields=username', T)).username : null; } catch {}
    for (const v of ultima.instagram.videos) {
      try {
        const r = await meta(v.id + '/comments?fields=id,text,timestamp,like_count,username,replies{username}&limit=' + POR_VIDEO, T);
        let enlace = null; try { enlace = (await meta(v.id + '?fields=permalink', T)).permalink || null; } catch {}
        videos.push({ red: 'instagram', id: v.id, enlace, comentarios: (r.data || [])
          .filter(c => !(yo && c.username === yo))
          .map(c => ({ id: c.id, texto: (c.text || '').slice(0, 600), me_gusta: c.like_count ?? 0, fecha: c.timestamp, pregunta: esPregunta(c.text),
            respuestas: ((c.replies && c.replies.data) || []).length,
            contestado: !!yo && ((c.replies && c.replies.data) || []).some(x => x.username === yo) })) });
      } catch (e) { errores.push('Instagram ' + v.id + ': ' + e.message); }
    }
  }

  // YouTube (con la llave pública)
  const K = llave('YOUTUBE_API_KEY');
  if (K && ultima.youtube) for (const v of ultima.youtube.videos) {
    if (!v.comentarios) { videos.push({ red: 'youtube', id: v.id, enlace: 'https://www.youtube.com/watch?v=' + v.id, comentarios: [] }); continue; }
    try {
      const yt = async q => { const r = await (await fetch('https://www.googleapis.com/youtube/v3/' + q, { headers: { 'x-goog-api-key': K } })).json(); if (r.error) throw new Error(String(r.error.message).slice(0, 120)); return r; };
      const r = await yt('commentThreads?part=snippet,replies&order=relevance&textFormat=plainText&maxResults=' + POR_VIDEO + '&videoId=' + v.id);
      const lista = [];
      for (const i of r.items || []) {
        const s = i.snippet.topLevelComment.snippet;
        if (s.authorChannelId && s.authorChannelId.value === CANAL_YT) continue;   // los del propio canal
        const total = i.snippet.totalReplyCount ?? 0, vistas = (i.replies && i.replies.comments) || [];
        let contestado = vistas.some(x => x.snippet.authorChannelId && x.snippet.authorChannelId.value === CANAL_YT);
        if (!contestado && total > vistas.length) {
          try { contestado = ((await yt('comments?part=snippet&maxResults=100&parentId=' + i.id)).items || []).some(x => x.snippet.authorChannelId && x.snippet.authorChannelId.value === CANAL_YT); } catch {}
        }
        lista.push({ id: i.id, enlace: 'https://www.youtube.com/watch?v=' + v.id + '&lc=' + i.id, texto: (s.textDisplay || '').slice(0, 600), me_gusta: s.likeCount ?? 0,
          fecha: s.publishedAt, respuestas: total, pregunta: esPregunta(s.textDisplay), contestado });
      }
      videos.push({ red: 'youtube', id: v.id, enlace: 'https://www.youtube.com/watch?v=' + v.id, comentarios: lista });
    } catch (e) { errores.push('YouTube ' + v.id + ': ' + e.message); }
  }

  // TikTok (por el conector oficial de TikTok, a través de Ultron, que guarda el permiso)
  const URL_U = llave('ULTRON_URL'), TOKEN_U = llave('ULTRON_SITIO_TOKEN');
  no_se_leen.splice(no_se_leen.indexOf('TikTok: su entrada oficial no da comentarios'), 1);
  if (URL_U && TOKEN_U && ultima.tiktok) {
    let conectado = true;
    for (const v of ultima.tiktok.videos) {
      if (!conectado) break;
      try {
        const r = await fetch(URL_U.replace(/\/+$/, '') + '/tiktok-mcp/llamar', { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN_U, 'content-type': 'application/json' }, signal: AbortSignal.timeout(60000),
          body: JSON.stringify({ herramienta: 'account_user_comment_list_get', argumentos: { video_id: String(v.id), max_count: 30, include_replies: true, sort_field: 'likes', sort_order: 'desc', status: 'PUBLIC' } }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) throw new Error(j.error || 'Ultron contestó ' + r.status);
        const datos = j.datos || {};
        if (datos.code != null && datos.code !== 0) throw new Error('TikTok dijo: ' + String(datos.message || datos.code).slice(0, 120));
        const lista = ((datos.data || {}).comments || []).filter(c => !c.owner && c.comment_id);
        videos.push({ red: 'tiktok', id: v.id, enlace: 'https://www.tiktok.com/@atomiccastle/video/' + v.id, comentarios: lista.map(c => ({
          id: String(c.comment_id), enlace: 'https://www.tiktok.com/@atomiccastle/video/' + v.id, texto: (c.text || '').slice(0, 600), me_gusta: c.likes ?? 0,
          fecha: /^\d+$/.test(String(c.create_time)) ? new Date(Number(c.create_time) * 1000).toISOString() : (c.create_time ? new Date(String(c.create_time).replace(' ', 'T') + 'Z').toISOString() : null),
          respuestas: c.replies ?? 0, pregunta: esPregunta(c.text), contestado: (c.reply_list || []).some(x => x.owner) })) });
      } catch (e) {
        if (/no está conectado|ya no sirve/.test(e.message)) { conectado = false; no_se_leen.unshift('TikTok: falta conectar el conector de TikTok en el tablero'); }
        else errores.push('TikTok ' + v.id + ': ' + e.message);
      }
    }
  }

  fs.writeFileSync(SALIDA, JSON.stringify({ leido: new Date().toISOString(), videos, errores, no_se_leen }, null, 1));
  const todos = videos.flatMap(v => v.comentarios.map(c => ({ ...c, red: v.red, video_id: v.id })));
  const total = todos.length, preg = todos.filter(c => c.pregunta).length, cont = todos.filter(c => c.contestado).length;
  console.log('comentarios: ' + total + ' de ' + videos.length + ' videos (' + preg + ' preguntas, ' + cont + ' ya contestados)' + (errores.length ? '; errores: ' + errores.join(' · ') : ''));

  const auto = await automatico(todos, videos).catch(e => { console.error('comentarios automáticos: ' + e.message); return null; });
  // Lo que Ultron contestó o descartó solo ya no necesita borrador
  const resuelto = c => auto && auto.prendido && ['publica', 'publicada', 'descarta'].includes((auto.decisiones[Auto.clave(c)] || {}).d);
  await borradores(todos.filter(c => c.contestado || !resuelto(c)), new Set(videos.map(v => v.red)));
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });

// ───────── Ultron contesta solo ─────────
// Con el interruptor apagado no decide ni publica nada: solo guarda que está apagado, para que la página lo diga.
async function automatico(todos, videos) {
  const URL_ = llave('ULTRON_URL').replace(/\/+$/, ''), TOKEN = llave('ULTRON_SITIO_TOKEN');
  let antes = null; try { antes = JSON.parse(fs.readFileSync(F_AUTO, 'utf8')); } catch {}
  if (!URL_ || !TOKEN || !process.env.GITHUB_ACTIONS) return antes;
  const pide = async (ruta, cuerpo) => { const r = await fetch(URL_ + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(90000) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const it = await pide('/comentarios/auto');
  if (it.status !== 200) throw new Error((it.j && it.j.error) || 'Ultron contestó ' + it.status);
  const guarda = (e, res) => { const s = { cuando: new Date().toISOString(), prendido: it.j.prendido === true, ultima: res || (antes && antes.ultima) || null, historial: e.historial, decisiones: e.decisiones }; fs.writeFileSync(F_AUTO, JSON.stringify(s, null, 1)); return s; };
  if (!it.j.prendido) return antes ? guarda(Auto.nuevoEstado(antes)) : null;
  const tituloDe = (red, id) => (((ultima[red] && ultima[red].videos) || []).find(x => String(x.id) === String(id)) || {}).titulo || '';
  const { estado, res } = await Auto.vuelta({ todos, estado: antes, tituloDe, pide, guarda });
  // Los que acaba de contestar quedan marcados desde ya
  const listos = new Set(todos.filter(c => c.contestado).map(Auto.clave));
  for (const v of videos) for (const c of v.comentarios) if (listos.has(v.red + ':' + c.id)) c.contestado = true;
  const lectura = JSON.parse(fs.readFileSync(SALIDA, 'utf8')); lectura.videos = videos; fs.writeFileSync(SALIDA, JSON.stringify(lectura, null, 1));
  console.log('automáticos: ' + res.publicadas + ' publicadas, ' + res.descartadas + ' descartadas, ' + res.revisa + ' para ti, ' + res.fila + ' en la fila' + (res.error ? '; aviso: ' + res.error : ''));
  return guarda(estado, res);
}

// ───────── Borradores de Ultron ─────────
// Uno por comentario sin contestar, las preguntas primero (y luego los de más me gusta). Se quitan los ya contestados.
async function borradores(todos, redesLeidas) {
  let bor = {}; try { bor = JSON.parse(fs.readFileSync(F_BORRADORES, 'utf8')).borradores || {}; } catch {}
  const clave = c => c.red + ':' + c.id, vivos = new Map(todos.map(c => [clave(c), c]));
  let quitados = 0;
  for (const k of Object.keys(bor)) {
    const c = vivos.get(k), red = k.split(':')[0];
    // Fuera: ya contestado, o ya no aparece en una red que sí se leyó, o tiene más de 30 días
    if ((c && c.contestado) || (!c && redesLeidas.has(red)) || Date.now() - Date.parse(bor[k].creado) > 30 * 864e5) { delete bor[k]; quitados++; }
  }
  const URL_ = llave('ULTRON_URL'), TOKEN = llave('ULTRON_SITIO_TOKEN');
  const faltan = todos.filter(c => !c.contestado && !bor[clave(c)] && (c.texto || '').trim())
    .sort((a, b) => (b.pregunta - a.pregunta) || (b.me_gusta - a.me_gusta) || (b.fecha || '').localeCompare(a.fecha || ''))
    .slice(0, BORRADORES_POR_VUELTA);
  let hechos = 0, error = null;
  if (URL_ && TOKEN && faltan.length) {
    const videoDe = (red, id) => { const v = (ultima[red] && ultima[red].videos || []).find(x => String(x.id) === String(id)); return v ? (v.titulo || '').slice(0, 160) : ''; };
    for (let i = 0; i < faltan.length; i += POR_LLAMADA) {
      const lote = faltan.slice(i, i + POR_LLAMADA);
      try {
        const r = await fetch(URL_ + '/borradores', { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' },
          body: JSON.stringify({ items: lote.map(c => ({ id: clave(c), red: c.red, titulo: videoDe(c.red, c.video_id), texto: c.texto, pregunta: c.pregunta })) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
        for (const b of j.borradores || []) {
          if (!vivos.has(b.id)) continue;
          bor[b.id] = { texto: b.texto || null, saltado: !b.texto, creado: new Date().toISOString() };
          hechos++;
        }
      } catch (e) { error = e.message; break; }
    }
  }
  fs.writeFileSync(F_BORRADORES, JSON.stringify({ actualizado: new Date().toISOString(), borradores: bor }, null, 1));
  console.log('borradores: ' + hechos + ' nuevos, ' + quitados + ' quitados (ya contestados o viejos), ' + Object.keys(bor).length + ' guardados'
    + (!URL_ || !TOKEN ? ' (sin ULTRON_URL/ULTRON_SITIO_TOKEN: no se piden)' : '') + (error ? '; error: ' + error : ''));
}
