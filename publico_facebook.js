#!/usr/bin/env node
// Tu público de Facebook: de qué países y ciudades son los seguidores de la página, y cómo le fue a la página en 28 días
// (seguidores nuevos y los que se fueron, visitas a la página, interacciones). Usa el mismo permiso de página de Meta.
// Meta ya no da la edad ni el sexo de los seguidores de una página (lo quitó en 2024), así que eso no sale.
//
//   node publico_facebook.js            mide si la última vez fue hace 6 horas o más
//   node publico_facebook.js --forzar   mide ya
//
// Escribe datos/publico_facebook.json. Si falla, deja lo de antes y lo dice (nunca detiene la medición).
const fs = require('fs'), path = require('path');
const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'publico_facebook.json');
const ENV_LOCAL = (() => { try { return fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8'); } catch { return ''; } })();
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const TOKEN = llave('META_PAGE_TOKEN'), PAG = llave('META_PAGE_ID'), G = 'https://graph.facebook.com/v27.0/', CADA_MIN = 350;
const red = (n, d = 1) => n == null ? null : Math.round(n * 10 ** d) / 10 ** d;

async function pide(ruta, p = {}) {
  const r = await fetch(G + ruta + '?' + new URLSearchParams(p), { headers: { authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(30000) });
  const j = await r.json();
  if (j.error) throw new Error('Meta contestó: ' + String(j.error.message || 'error').slice(0, 140) + ' (código ' + j.error.code + ')');
  return j;
}
// El último día con dato de una métrica que reparte a los seguidores (por país o ciudad)
async function reparto(metrica, max, nombre) {
  const hoy = Math.floor(Date.now() / 1000);
  const j = await pide(PAG + '/insights', { metric: metrica, period: 'day', since: hoy - 7 * 86400, until: hoy });
  const vals = ((j.data || [])[0] || {}).values || [];
  const v = vals.slice().reverse().find(x => x.value && Object.keys(x.value).length);
  if (!v) return null;
  const filas = Object.entries(v.value).map(([k, n]) => ({ k, n: Number(n) || 0 })), total = filas.reduce((a, x) => a + x.n, 0) || 1;
  return { dia: v.end_time, contados: total, lista: filas.sort((a, b) => b.n - a.n).slice(0, max).map(x => ({ [nombre]: nombre === 'ciudad' ? x.k.split(',')[0] : x.k, cuentas: x.n, pct: red(100 * x.n / total) })) };
}
const suma28 = async metrica => { const hoy = Math.floor(Date.now() / 1000);
  const j = await pide(PAG + '/insights', { metric: metrica, period: 'day', since: hoy - 28 * 86400, until: hoy });
  return (((j.data || [])[0] || {}).values || []).reduce((a, x) => a + (Number(x.value) || 0), 0); };

(async () => {
  if (!TOKEN || !PAG) return console.log('público de Facebook: falta META_PAGE_TOKEN o META_PAGE_ID, no se mide');
  let antes = null; try { antes = JSON.parse(fs.readFileSync(SALIDA, 'utf8')); } catch {}
  if (antes && !process.argv.includes('--forzar') && Date.now() - Date.parse(antes.leido) < CADA_MIN * 6e4) return console.log('público de Facebook: se midió hace menos de 6 horas, se salta');
  const avisos = [], intenta = async (n, f) => { try { return await f(); } catch (e) { avisos.push(n + ': ' + e.message); return null; } };
  const pagina = await pide(PAG, { fields: 'followers_count' });
  const paises = await intenta('países', () => reparto('page_follows_country', 12, 'pais'));
  const ciudades = await intenta('ciudades', () => reparto('page_follows_city', 10, 'ciudad'));
  const mes = await intenta('28 días', async () => ({ seguidores_nuevos: await suma28('page_daily_follows_unique'), dejaron_de_seguir: await suma28('page_daily_unfollows_unique'),
    visitas_a_la_pagina: await suma28('page_views_total'), interacciones: await suma28('page_post_engagements') }));
  const out = { leido: new Date().toISOString(), seguidores: pagina.followers_count ?? null,
    paises: paises ? paises.lista : antes?.paises || null, ciudades: ciudades ? ciudades.lista : antes?.ciudades || null, contados: paises ? paises.contados : antes?.contados || null,
    ultimos_28_dias: mes || antes?.ultimos_28_dias || null, avisos, nota: 'Meta ya no da la edad ni el sexo de los seguidores de una página.' };
  fs.writeFileSync(SALIDA, JSON.stringify(out, null, 1));
  console.log('público de Facebook: ' + out.seguidores + ' seguidores' + (paises ? ', ' + paises.lista.length + ' países' : '') + (mes ? ', +' + mes.seguidores_nuevos + ' en 28 días' : '') + (avisos.length ? ' · avisos: ' + avisos.join(' | ') : ''));
})().catch(e => console.log('público de Facebook: no se pudo (' + e.message + ')'));
