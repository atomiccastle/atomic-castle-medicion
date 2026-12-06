#!/usr/bin/env node
// TikTok por dentro, por el conector oficial de TikTok (a través de Ultron, que guarda el permiso):
// tu público (edad, hombres y mujeres, países, ciudades y a qué hora están en línea), la cuenta día por día (60 días)
// y cada video con su tiempo promedio visto, % que lo vio completo, curva de retención, de dónde llegó la gente y quién lo vio.
//
//   node tiktok_negocio.js            mide si la última vez fue hace 3 horas o más
//   node tiktok_negocio.js --forzar   mide ya
//
// TikTok da los datos de la cuenta con 24 a 48 horas de atraso. Las horas de actividad se guardan como las da TikTok
// (no dice en qué zona vienen). Escribe datos/tiktok_negocio.json; si falla, deja lo de antes.
const fs = require('fs'), path = require('path');
const { usar } = require('./tiktok_conector.js');
const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'tiktok_negocio.json'), CADA_MIN = 170;
const red = (n, d = 1) => n == null || !Number.isFinite(Number(n)) ? null : Math.round(Number(n) * 10 ** d) / 10 ** d;
const pct = p => red(100 * Number(p));
const dia = ms => new Date(ms).toISOString().slice(0, 10);
const datosDe = r => { if (r.error) throw new Error(typeof r.datos === 'string' ? r.datos.slice(0, 160) : JSON.stringify(r.datos).slice(0, 160));
  const d = r.datos || {}; if (d.code != null && d.code !== 0) throw new Error('TikTok dijo: ' + String(d.message || d.code).slice(0, 160)); return d.data || d; };
const titulo = c => String(c || '').split(/\r?\n/)[0].replace(/\s*#\S+/g, '').trim().slice(0, 140);
const FUENTES = { 'For You': 'Para ti', Follow: 'Siguiendo', Search: 'Búsqueda', 'Personal Profile': 'Tu perfil', Sound: 'Sonido', 'Direct Message': 'Mensajes', Others: 'Otros', Hashtag: 'Hashtags' };

(async () => {
  let antes = null; try { antes = JSON.parse(fs.readFileSync(SALIDA, 'utf8')); } catch {}
  if (antes && !process.argv.includes('--forzar') && Date.now() - Date.parse(antes.leido) < CADA_MIN * 6e4) return console.log('tiktok por dentro: se midió hace menos de 3 horas, se salta');
  const avisos = [];
  // 1) La cuenta y su público (60 días hacia atrás, lo más que da TikTok)
  const C = datosDe(await usar('account_user_get', { start_date: dia(Date.now() - 59 * 864e5), end_date: dia(Date.now() - 864e5),
    fields: ['username', 'followers_count', 'following_count', 'total_likes', 'videos_count', 'video_views', 'unique_video_views', 'profile_views', 'likes', 'comments', 'shares',
      'daily_new_followers', 'daily_lost_followers', 'engaged_audience', 'audience_activity', 'audience_ages', 'audience_genders', 'audience_countries', 'audience_cities', 'is_business_account'] }));
  const metr = (C.metrics || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const dias = metr.map(m => ({ d: m.date, vistas: m.video_views ?? null, visitas_perfil: m.profile_views ?? null, me_gusta: m.likes ?? null, comentarios: m.comments ?? null,
    compartidos: m.shares ?? null, nuevos: m.daily_new_followers ?? null, perdidos: m.daily_lost_followers ?? null, interactuaron: m.engaged_audience ?? null, seguidores: m.followers_count ?? null }))
    .filter((x, i, l) => l.slice(0, i + 1).some(y => (y.vistas || 0) > 0));   // sin los días de antes de que TikTok midiera
  while (dias.length && !dias[dias.length - 1].vistas && !dias[dias.length - 1].seguidores) dias.pop();   // ni los que TikTok todavía no llena
  // A qué hora están en línea: el promedio de los últimos 7 días que traen horas. TikTok no dice en qué zona vienen:
  // se guardan tal cual y la página lo marca «por confirmar» hasta compararlas con TikTok Studio.
  const conHoras = metr.filter(m => (m.audience_activity || []).length >= 20).slice(-7);
  let horas = null;
  if (conHoras.length) {
    const suma = Array(24).fill(0);
    for (const m of conHoras) for (const a of m.audience_activity) suma[Number(a.hour) % 24] += Number(a.count) || 0;
    horas = { dias: conHoras.length, zona: 'la que da TikTok (por confirmar)', zona_confirmada: false, horas: suma.map((s, h) => ({ h, en_linea: Math.round(s / conHoras.length) })) };
  }
  const EDAD = { '18-24': '18-24', '25-34': '25-34', '35-44': '35-44', '45-54': '45-54', '55+': '55+' };
  const edades = (C.audience_ages || []).map(a => ({ rango: EDAD[a.age] || a.age, pct: pct(a.percentage) })).sort((a, b) => parseInt(a.rango) - parseInt(b.rango));
  const g = Object.fromEntries((C.audience_genders || []).map(x => [String(x.gender).toLowerCase(), pct(x.percentage)]));
  const todosP = (C.audience_countries || []).map(x => ({ pais: x.country, pct: pct(x.percentage) }));
  const otrosPaises = (todosP.find(x => /^others?$/i.test(x.pais)) || {}).pct ?? null;
  const paises = todosP.filter(x => !/^others?$/i.test(x.pais)).sort((a, b) => b.pct - a.pct).slice(0, 12);
  const ciudades = (C.audience_cities || []).filter(x => !/ Other$/.test(x.city_name)).map(x => ({ ciudad: String(x.city_name).replace(/^[A-Z]{2} /, ''), pais: String(x.city_name).slice(0, 2), pct: pct(x.percentage) })).sort((a, b) => b.pct - a.pct).slice(0, 10);
  const publico = { edades, sexo: { hombres_pct: g.male ?? null, mujeres_pct: g.female ?? null, sin_dato_pct: g.other ?? null }, paises, otros_paises_pct: otrosPaises, ciudades, en_linea: horas,
    nota: 'TikTok da edad, sexo y países de tus seguidores (con 100 o más) en porcentaje, sin el número de cuentas.' };
  // 2) Cada video (todas las páginas; TikTok da hasta 20 por página)
  const campos = ['item_id', 'caption', 'create_time', 'video_duration', 'video_views', 'reach', 'likes', 'comments', 'shares', 'favorites', 'average_time_watched', 'full_video_watched_rate',
    'total_time_watched', 'new_followers', 'profile_views', 'video_view_retention', 'impression_sources', 'audience_types', 'audience_genders', 'audience_countries', 'share_url'];
  const videos = []; let cursor = null;
  for (let pagina = 0; pagina < 5; pagina++) {
    let P; try { P = datosDe(await usar('account_user_post_list_get', { max_count: 20, fields: campos, ...(cursor ? { cursor } : {}) })); } catch (e) { avisos.push('videos: ' + e.message); break; }
    for (const v of P.videos || []) {
      const dur = Number(v.video_duration) || null;
      const curva = (v.video_view_retention || []).map(x => [Number(x.second), pct(x.percentage)]).filter(x => Number.isFinite(x[0])).sort((a, b) => a[0] - b[0]);
      const tipos = Object.fromEntries((v.audience_types || []).map(x => [x.type, pct(x.percentage)]));
      const gv = Object.fromEntries((v.audience_genders || []).map(x => [String(x.gender).replace(/_vv$/, '').toLowerCase(), pct(x.percentage)]));
      videos.push({ id: String(v.item_id), titulo: titulo(v.caption), publicado: v.create_time ? new Date(Number(v.create_time) * 1000).toISOString() : null, segundos: red(dur, 0),
        vistas: v.video_views ?? null, alcance: v.reach ?? null, me_gusta: v.likes ?? null, comentarios: v.comments ?? null, compartidos: v.shares ?? null, favoritos: v.favorites ?? null,
        segundos_promedio: red(v.average_time_watched), parte_vista_pct: dur && v.average_time_watched ? red(100 * v.average_time_watched / dur) : null, completo_pct: pct(v.full_video_watched_rate),
        minutos_vistos: v.total_time_watched != null ? Math.round(v.total_time_watched / 60) : null, seguidores_nuevos: v.new_followers ?? null, visitas_perfil: v.profile_views ?? null,
        // La curva: cuántos de cada 100 siguen viendo; 20 puntos repartidos en el video
        curva: curva.length ? Array.from({ length: 21 }, (_, i) => { const s = dur ? dur * i / 20 : i; const p = curva.reduce((m, x) => Math.abs(x[0] - s) < Math.abs(m[0] - s) ? x : m, curva[0]); return [red(i / 20, 2), p[1]]; }) : null,
        fuentes: (v.impression_sources || []).map(x => ({ fuente: FUENTES[x.impression_source] || x.impression_source, pct: pct(x.percentage) })).filter(x => x.pct > 0).sort((a, b) => b.pct - a.pct),
        nuevos_pct: tipos.NEW_VIEWER ?? null, regresan_pct: tipos.RETURN_VIEWER ?? null, seguidores_pct: tipos.FOLLOWER_PERCENT ?? null,
        hombres_pct: gv.male ?? null, mujeres_pct: gv.female ?? null,
        paises: (v.audience_countries || []).filter(x => !/^others?$/i.test(x.country)).map(x => ({ pais: x.country, pct: pct(x.percentage) })).sort((a, b) => b.pct - a.pct).slice(0, 5), enlace: v.share_url ? String(v.share_url).split('?')[0] : null });
    }
    if (!P.has_more || !P.cursor) break; cursor = P.cursor;
  }
  // De dónde llega la gente, sumando los videos (pesado por sus vistas)
  const totV = videos.reduce((a, v) => a + (v.fuentes.length ? v.vistas || 0 : 0), 0), porF = {};
  for (const v of videos) for (const f of v.fuentes) porF[f.fuente] = (porF[f.fuente] || 0) + (v.vistas || 0) * f.pct / 100;
  const fuentes = totV ? Object.entries(porF).map(([fuente, n]) => ({ fuente, pct: red(100 * n / totV) })).sort((a, b) => b.pct - a.pct) : null;
  const out = { leido: new Date().toISOString(), cuenta: { usuario: C.username || null, seguidores: C.followers_count ?? null, me_gusta_total: C.total_likes ?? null, videos: C.videos_count ?? null, es_empresa: C.is_business_account ?? null },
    publico, dias, fuentes, videos, avisos, nota: 'Los datos de la cuenta llegan con 24 a 48 horas de atraso. Los de cada video son de toda su vida.' };
  fs.writeFileSync(SALIDA, JSON.stringify(out, null, 1));
  console.log('tiktok por dentro: ' + videos.length + ' videos, ' + dias.length + ' días, público con ' + edades.length + ' edades y ' + paises.length + ' países' + (avisos.length ? ' · avisos: ' + avisos.join(' | ') : ''));
})().catch(e => console.log('tiktok por dentro: no se pudo (' + e.message + ')'));
