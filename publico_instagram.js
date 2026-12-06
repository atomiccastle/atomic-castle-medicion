#!/usr/bin/env node
// Tu público de Instagram: quiénes son tus seguidores (edad, hombres y mujeres, países y ciudades), quiénes SÍ interactúan
// este mes (que no siempre son los mismos), a qué hora están en línea y cómo le fue a la cuenta en los últimos 28 días.
// Usa el mismo permiso de página de Meta que ya mide el tablero (instagram_manage_insights). No pide nada nuevo.
//
//   node publico_instagram.js            mide si la última vez fue hace 6 horas o más (Meta lo actualiza una vez al día)
//   node publico_instagram.js --forzar   mide ya
//
// Las horas en línea vienen en hora del Pacífico (los días de Meta empiezan a las 00:00 de California), la misma de San Diego.
// Meta solo da edades, países y ciudades con 100 seguidores o más, y el público que interactúa con 100 cuentas o más.
// Escribe datos/publico_instagram.json. Si algo falla, deja lo de antes y lo dice (nunca detiene la medición).
const fs = require('fs'), path = require('path');
const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'publico_instagram.json');
const ENV_LOCAL = (() => { try { return fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8'); } catch { return ''; } })();
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const TOKEN = llave('META_PAGE_TOKEN'), IG = llave('META_IG_ID');
const G = 'https://graph.facebook.com/v27.0/', CADA_MIN = 350, HISTORIA = 180;
const red = (n, d = 1) => n == null ? null : Math.round(n * 10 ** d) / 10 ** d;
const EDADES = ['13-17', '18-24', '25-34', '35-44', '45-54', '55-64', '65+'];

async function pide(ruta, p = {}) {
  const r = await fetch(G + ruta + '?' + new URLSearchParams(p), { headers: { authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(30000) });
  const j = await r.json();
  if (j.error) throw new Error('Meta contestó: ' + String(j.error.message || 'error').slice(0, 140) + ' (código ' + j.error.code + ')');
  return j;
}
// Un desglose (edad, sexo, país o ciudad) de follower_demographics o engaged_audience_demographics
async function desglose(metrica, por, extra = {}) {
  const j = await pide(IG + '/insights', { metric: metrica, period: 'lifetime', metric_type: 'total_value', breakdown: por, ...extra });
  return (((j.data || [])[0] || {}).total_value?.breakdowns?.[0]?.results || []).map(x => ({ k: x.dimension_values, v: x.value || 0 }));
}
// Edad y sexo: una fila por rango, con hombres, mujeres y sin dato, y su parte del total
function edadesDe(filas) {
  const total = filas.reduce((a, x) => a + x.v, 0) || 1, por = {};
  for (const x of filas) { const [e, s] = x.k; const f = por[e] = por[e] || { rango: e, hombres: 0, mujeres: 0, sin_dato: 0 }; f[s === 'M' ? 'hombres' : s === 'F' ? 'mujeres' : 'sin_dato'] += x.v; }
  const edades = EDADES.filter(e => por[e]).map(e => { const f = por[e], t = f.hombres + f.mujeres + f.sin_dato; return { ...f, total: t, pct: red(100 * t / total) }; });
  const suma = k => edades.reduce((a, f) => a + f[k], 0);
  return { edades, sexo: { hombres_pct: red(100 * suma('hombres') / total), mujeres_pct: red(100 * suma('mujeres') / total), sin_dato_pct: red(100 * suma('sin_dato') / total) }, contados: total };
}
const partes = (filas, max, nombre) => { const t = filas.reduce((a, x) => a + x.v, 0) || 1;
  return filas.sort((a, b) => b.v - a.v).slice(0, max).map(x => ({ [nombre]: x.k[0], cuentas: x.v, pct: red(100 * x.v / t) })); };

(async () => {
  if (!TOKEN || !IG) return console.log('público de Instagram: falta META_PAGE_TOKEN o META_IG_ID, no se mide');
  let antes = null; try { antes = JSON.parse(fs.readFileSync(SALIDA, 'utf8')); } catch {}
  if (antes && !process.argv.includes('--forzar') && Date.now() - Date.parse(antes.leido) < CADA_MIN * 6e4) return console.log('público de Instagram: se midió hace menos de 6 horas, se salta');
  const avisos = [], intenta = async (nombre, f) => { try { return await f(); } catch (e) { avisos.push(nombre + ': ' + e.message); return null; } };
  const cuenta = await pide(IG, { fields: 'followers_count,media_count' });
  // Tus seguidores
  const seg = await intenta('edad y sexo', async () => edadesDe(await desglose('follower_demographics', 'age,gender')));
  const paises = await intenta('países', async () => partes(await desglose('follower_demographics', 'country'), 12, 'pais'));
  const ciudades = await intenta('ciudades', async () => partes(await desglose('follower_demographics', 'city'), 10, 'ciudad'));
  // Quienes sí interactúan (le dan me gusta, comentan, comparten o guardan) en este mes
  const activos = await intenta('público que interactúa', async () => ({
    ...edadesDe(await desglose('engaged_audience_demographics', 'age,gender', { timeframe: 'this_month' })),
    paises: partes(await desglose('engaged_audience_demographics', 'country', { timeframe: 'this_month' }), 12, 'pais') }));
  // A qué hora están en línea: el promedio de cada hora en los días completos de los últimos 28
  const hoy = Math.floor(Date.now() / 1000), hace = hoy - 28 * 86400;
  const enLinea = await intenta('horas en línea', async () => {
    const j = await pide(IG + '/insights', { metric: 'online_followers', period: 'lifetime', since: hace, until: hoy });
    const dias = (((j.data || [])[0] || {}).values || []).map(x => x.value || {}).filter(v => Object.keys(v).length === 24);
    if (!dias.length) return null;
    return { dias: dias.length, horas: Array.from({ length: 24 }, (_, h) => ({ h, en_linea: Math.round(dias.reduce((a, v) => a + (v[h] || 0), 0) / dias.length) })) };
  });
  // La cuenta en los últimos 28 días
  const mes = await intenta('totales de 28 días', async () => {
    const j = await pide(IG + '/insights', { metric: 'reach,views,profile_views,accounts_engaged,total_interactions', period: 'day', metric_type: 'total_value', since: hace, until: hoy });
    const v = Object.fromEntries((j.data || []).map(x => [x.name, x.total_value?.value ?? null]));
    let nuevos = null, dejaron = null;
    try {
      const s = await pide(IG + '/insights', { metric: 'follows_and_unfollows', period: 'day', metric_type: 'total_value', breakdown: 'follow_type', since: hace, until: hoy });
      for (const x of s.data?.[0]?.total_value?.breakdowns?.[0]?.results || []) { if (x.dimension_values[0] === 'FOLLOWER') nuevos = x.value; if (x.dimension_values[0] === 'NON_FOLLOWER') dejaron = x.value; }
    } catch (e) { avisos.push('seguidores nuevos: ' + e.message); }
    return { personas_alcanzadas: v.reach, vistas: v.views, visitas_al_perfil: v.profile_views, cuentas_que_interactuaron: v.accounts_engaged, interacciones: v.total_interactions, seguidores_nuevos: nuevos, dejaron_de_seguir: dejaron };
  });
  // Un renglón por día para ver cómo cambia el público con el tiempo (lo más nuevo al final)
  const dia = new Date().toLocaleDateString('sv', { timeZone: 'America/Los_Angeles' });
  const historia = ((antes && antes.historia) || []).filter(x => x.dia !== dia);
  historia.push({ dia, seguidores: cuenta.followers_count, hombres_pct: seg?.sexo.hombres_pct ?? null, pais1: paises?.[0] ? paises[0].pais + ' ' + paises[0].pct : null,
    edad1: seg ? seg.edades.slice().sort((a, b) => b.total - a.total)[0]?.rango : null, edad1_activos: activos ? activos.edades.slice().sort((a, b) => b.total - a.total)[0]?.rango : null });
  // Si algo no llegó esta vez, se queda lo de antes (con su fecha) en lugar de borrarlo
  const out = { leido: new Date().toISOString(), seguidores: cuenta.followers_count,
    seguidores_detalle: seg ? { ...seg, paises, ciudades } : antes?.seguidores_detalle || null,
    activos_mes: activos || antes?.activos_mes || null, en_linea: enLinea || antes?.en_linea || null, ultimos_28_dias: mes || antes?.ultimos_28_dias || null,
    historia: historia.slice(-HISTORIA), avisos,
    nota: 'Horas en hora del Pacífico. Edades y países según lo que dicen los perfiles; Meta los da con 100 seguidores o más.' };
  fs.writeFileSync(SALIDA, JSON.stringify(out, null, 1));
  console.log('público de Instagram: ' + cuenta.followers_count + ' seguidores' + (seg ? ', ' + seg.edades.length + ' rangos de edad' : '') + (paises ? ', ' + paises.length + ' países' : '') + (enLinea ? ', horas de ' + enLinea.dias + ' días' : '') + (avisos.length ? ' · avisos: ' + avisos.join(' | ') : ''));
})().catch(e => console.log('público de Instagram: no se pudo (' + e.message + ')'));
