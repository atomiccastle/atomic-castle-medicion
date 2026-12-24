#!/usr/bin/env node
// Instagram del nicho: los reels de otras cuentas del nicho, con sus vistas, y cuáles le ganaron a lo normal de su cuenta.
// Usa la entrada oficial de Meta (business_discovery), que deja leer las cuentas de empresa o de creador por su nombre de
// usuario: seguidores y sus últimos reels con vistas, me gusta y comentarios. Las cuentas personales no se pueden leer.
//
//   node nicho_instagram.js              mide si la última vez fue hace 2 horas o más (y busca cuentas nuevas cada 7 días)
//   node nicho_instagram.js --forzar     mide ya
//   node nicho_instagram.js --descubrir  busca ya la cuenta de Instagram de cada canal rival de YouTube
//
// Las cuentas están en rivales/cuentas-instagram.txt (una por línea: el usuario y, después de #, una nota). Las que
// encuentra solo (con el mismo nombre que el canal de YouTube) se agregan ahí con la nota «encontrada sola».
// «Lo normal» de una cuenta es la mediana de las vistas de sus reels de 3 días o más (sus últimos 30).
// Escribe datos/nicho_instagram.json.
const fs = require('fs');
const path = require('path');
const nicho = require('./nicho.js');

const AQUI = __dirname, F_LISTA = path.join(AQUI, 'rivales', 'cuentas-instagram.txt'), F_SAL = path.join(AQUI, 'datos', 'nicho_instagram.json');
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const TOKEN = llave('META_PAGE_TOKEN'), IG = llave('META_IG_ID'), YT = llave('YOUTUBE_API_KEY');
const FORZAR = process.argv.includes('--forzar'), DESCUBRIR = process.argv.includes('--descubrir');
const CADA_H = 2, DESCUBRIR_D = 7, DIAS = 30, MAX_REELS = 30;
const leeJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const mediana = l => { const s = l.filter(x => x != null).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const leeLista = () => { try { return fs.readFileSync(F_LISTA, 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Za-z0-9._]{1,30})\s*(?:#\s*(.*))?$/)).filter(m => m && !m[0].trim().startsWith('#')).map(m => ({ u: m[1].toLowerCase(), nota: (m[2] || '').trim() })); } catch { return []; } };

// La línea del texto que dice de qué trata: la primera pregunta, o la primera que no sea promoción (enlaces, cursos, «sígueme»)
function textoDe(caption) {
  const lineas = String(caption || '').split(/\r?\n/).map(l => l.replace(/\s*#\S+/g, '').trim()).filter(l => l.length > 3);
  const promo = /(enlace|link|bio\b|curso|aprender a hacer|s[ií]gue(me|nos)|suscr[ií]bete|comenta|descuento|c[oó]digo)/i;
  const l = lineas.find(x => /[¿?]/.test(x) && !promo.test(x)) || lineas.find(x => !promo.test(x)) || lineas[0] || '';
  return l.slice(0, 140);
}

async function cuenta(u, campos) {
  const f = `business_discovery.username(${u}){username,name,followers_count,media_count${campos ? ',' + campos : ''}}`;
  const r = await fetch(`https://graph.facebook.com/v27.0/${IG}?fields=${encodeURIComponent(f)}`, { headers: { authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(30000) });
  const j = await r.json();
  if (j.error) { const e = new Error(String(j.error.message || 'error').slice(0, 120)); e.codigo = j.error.code; e.sub = j.error.error_subcode; throw e; }
  return j.business_discovery;
}

// Busca la cuenta de Instagram de cada canal rival de YouTube probando su nombre de usuario de YouTube (@...) y su nombre sin espacios
async function descubre(lista) {
  if (!YT) { console.log('instagram del nicho: sin llave de YouTube, no se buscan cuentas nuevas'); return []; }
  const ids = [], listas = nicho.leeNicho(path.join(AQUI, 'rivales'));   // sin los canales fuera del nicho ni los que faltan de revisar
  for (const f of ['canales.txt', 'canales-ingles.txt', 'canales-descubiertos.txt', 'canales-descubiertos-ingles.txt']) {
    try { for (const l of fs.readFileSync(path.join(AQUI, 'rivales', f), 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*(UC[\w-]{22})/); if (m && nicho.seVigila(m[1], listas)) ids.push(m[1]); } } catch {}
  }
  const candidatos = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const r = await fetch('https://www.googleapis.com/youtube/v3/channels?' + new URLSearchParams({ part: 'snippet', id: ids.slice(i, i + 50).join(','), key: YT }));
    const j = await r.json();
    for (const c of j.items || []) {
      const opciones = [String(c.snippet.customUrl || '').replace(/^@/, ''), String(c.snippet.title || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._]/g, '')]
        .map(x => x.toLowerCase()).filter(x => x.length >= 3 && x.length <= 30);
      candidatos.set(c.id, { titulo: c.snippet.title, opciones: [...new Set(opciones)] });
    }
  }
  const ya = new Set(lista.map(x => x.u)), nuevas = [];
  for (const { titulo, opciones } of candidatos.values()) {
    for (const u of opciones) {
      if (ya.has(u)) break;
      // Con menos de 1,000 seguidores casi siempre es otra persona con el mismo nombre: no se agrega
      try { const b = await cuenta(u); if (b && b.media_count > 0 && (b.followers_count || 0) >= 1000) { nuevas.push({ u: b.username.toLowerCase(), nota: 'encontrada sola: «' + titulo.replace(/[#\r\n]/g, ' ') + '» en YouTube · ' + b.followers_count + ' seguidores' }); ya.add(b.username.toLowerCase()); break; } }
      catch { /* no existe, es personal o no se puede leer */ }
    }
  }
  return nuevas;
}

(async () => {
  if (!TOKEN || !IG) { console.log('instagram del nicho: faltan META_PAGE_TOKEN y META_IG_ID'); return; }
  const antes = leeJ(F_SAL, null);
  if (!FORZAR && !DESCUBRIR && antes && Date.now() - Date.parse(antes.leido) < CADA_H * 36e5) { console.log('instagram del nicho: medido hace menos de ' + CADA_H + ' horas'); return; }
  let lista = leeLista();
  if (DESCUBRIR || !antes || !antes.descubierto || Date.now() - Date.parse(antes.descubierto) > DESCUBRIR_D * 864e5) {
    const nuevas = await descubre(lista);
    if (nuevas.length) {
      fs.appendFileSync(F_LISTA, nuevas.map(x => x.u.padEnd(22) + ' # ' + x.nota).join('\n') + '\n');
      lista = leeLista();
    }
    console.log('instagram del nicho: ' + nuevas.length + ' cuentas nuevas encontradas' + (nuevas.length ? ' (' + nuevas.map(x => x.u).join(', ') + ')' : ''));
    var descubierto = new Date().toISOString();
  }
  const ahora = Date.now(), cuentas = [], reels = [], errores = [];
  for (const { u } of lista) {
    try {
      // Con su portada (thumbnail_url); si Meta no la deja pedir para esta cuenta, se pide como antes, sin portada
      const CAMPOS = 'id,caption,like_count,comments_count,timestamp,media_product_type,permalink,view_count';
      let b; try { b = await cuenta(u, `media.limit(${MAX_REELS}){${CAMPOS},thumbnail_url}`); } catch (e) { if (e.codigo !== 100) throw e; b = await cuenta(u, `media.limit(${MAX_REELS}){${CAMPOS}}`); }
      const media = ((b.media && b.media.data) || []).filter(m => m.media_product_type === 'REELS' && m.view_count != null);
      const normal = mediana(media.filter(m => ahora - Date.parse(m.timestamp) >= 3 * 864e5).map(m => m.view_count)) ?? mediana(media.map(m => m.view_count));
      cuentas.push({ u: b.username, nombre: b.name || b.username, seguidores: b.followers_count ?? null, normal: normal != null ? Math.round(normal) : null, reels: media.length, publicaciones: b.media_count ?? null });   // publicaciones: cuántas tiene la cuenta en total (posiciones.js)
      for (const m of media) {
        const horas = (ahora - Date.parse(m.timestamp)) / 36e5; if (horas > DIAS * 24) continue;
        reels.push({ cuenta: b.username, id: m.id, enlace: /^https:\/\/www\.instagram\.com\//.test(m.permalink || '') ? m.permalink : null,
          texto: textoDe(m.caption), publicado: m.timestamp, horas: Math.round(horas * 10) / 10,
          portada: /^https:\/\/[a-z0-9.-]+\.(cdninstagram\.com|fbcdn\.net)\//.test(m.thumbnail_url || '') ? m.thumbnail_url : null,
          vistas: m.view_count, me_gusta: m.like_count ?? null, comentarios: m.comments_count ?? null,
          veces: normal ? Math.round(m.view_count / normal * 10) / 10 : null });
      }
    } catch (e) { errores.push(u + ': ' + e.message); }
  }
  reels.sort((a, b) => (b.veces || 0) - (a.veces || 0) || b.vistas - a.vistas);
  const salida = { leido: new Date().toISOString(), descubierto: descubierto || (antes && antes.descubierto) || null, cuentas, reels: reels.slice(0, 60), errores };
  fs.writeFileSync(F_SAL, JSON.stringify(salida, null, 1) + '\n');
  console.log('instagram del nicho: ' + cuentas.length + ' cuentas, ' + reels.length + ' reels de ' + DIAS + ' días; ' + reels.filter(r => (r.veces || 0) >= 5).length + ' con 5× o más' + (errores.length ? '; no se pudieron leer: ' + errores.join(' · ') : ''));
})().catch(e => { console.error('instagram del nicho: ' + e.message); process.exit(1); });
