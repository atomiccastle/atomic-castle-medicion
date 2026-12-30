#!/usr/bin/env node
// La llave de TikTok que comparten la medición de GitHub y la compu.
//
// TikTok cambia la llave de fondo («refresh token») CADA vez que se renueva y anula la anterior
// (developers.tiktok.com/docs/en/oauth-refresh-a-user-access-token). Los secretos de GitHub no se pueden reescribir
// desde una corrida, así que la llave de ahora se guarda en la memoria de Ultron (KV `tiktok:permiso`, ruta /tiktok-permiso),
// cifrada aquí mismo con una clave que sale de CIFRADO_REPO_CLAVE: ni Ultron ni el tablero la pueden leer.
//
// La ficha de acceso dura un día: mientras sirve se usa la misma y no se renueva nada.
// TIKTOK_REFRESH_TOKEN (secreto de GitHub y films/.env) solo es la de arranque, por si la guardada faltara o ya no sirviera.
//
//   node tiktok_llave.js      dice cuándo se renovó y cuándo se acaba el permiso (nunca enseña la llave)
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const F_ENV = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
const DIA = 86400e3, MARGEN = 20 * 60e3, AVISA_ANTES = 14 * DIA;

let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const porOmision = () => ({ CK: llave('TIKTOK_CLIENT_KEY'), CS: llave('TIKTOK_CLIENT_SECRET'), semilla: llave('TIKTOK_REFRESH_TOKEN'),
  url: llave('ULTRON_URL').replace(/\/+$/, ''), token: llave('ULTRON_SITIO_TOKEN'), clave: llave('CIFRADO_REPO_CLAVE'), fetch: (...a) => fetch(...a), ahora: () => Date.now(), espera: 2000 });

// ───────── Cifrado (AES-256-GCM, con su propia clave derivada) ─────────
function secreta(clave) {
  const k = Buffer.from(clave || '', 'base64');
  if (k.length !== 32) throw new Error('falta CIFRADO_REPO_CLAVE para la llave de TikTok');
  return Buffer.from(crypto.hkdfSync('sha256', k, Buffer.alloc(0), 'atomic-tiktok-permiso-1', 32));
}
function cierra(obj, clave) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', secreta(clave), iv);
  const t = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return 'v1.' + Buffer.concat([iv, c.getAuthTag(), t]).toString('base64url');
}
function abre(dato, clave) {
  const b = Buffer.from(String(dato).replace(/^v1\./, ''), 'base64url');
  const d = crypto.createDecipheriv('aes-256-gcm', secreta(clave), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}

// ───────── La memoria de Ultron (tres intentos) ─────────
async function ultron(o, dato) {
  let motivo = '';
  for (let i = 0; i < 3; i++) {
    if (i && o.espera) await new Promise(r => setTimeout(r, o.espera * i));
    try {
      const r = await o.fetch(o.url + '/tiktok-permiso', { method: dato ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + o.token, 'content-type': 'application/json' },
        body: dato ? JSON.stringify({ dato }) : undefined, signal: AbortSignal.timeout(20000) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && !j.error) return j;
      motivo = 'contestó ' + r.status;
    } catch (e) { motivo = e.message; }
  }
  throw new Error('Ultron no ' + (dato ? 'guardó' : 'entregó') + ' la llave de TikTok (' + motivo + ')');
}

// Lo que contestó TikTok → lo que se guarda
async function guardaPermiso(j, opc = {}) {
  const o = { ...porOmision(), ...opc }, t = o.ahora();
  const p = { access: j.access_token, hasta: t + (Number(j.expires_in) || 7200) * 1000, refresh: j.refresh_token,
    vence: Number(j.refresh_expires_in) ? t + Number(j.refresh_expires_in) * 1000 : null, renovado: new Date(t).toISOString() };
  await ultron(o, cierra(p, o.clave));
  return p;
}

const fechaDe = ms => new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'America/Los_Angeles' }).format(ms);
const porVencer = (p, t) => p.vence && p.vence - t < AVISA_ANTES ? 'el permiso se acaba el ' + fechaDe(p.vence) + ': hay que darlo otra vez en la compu con tiktok_permiso.js' : null;

// La ficha de acceso: la guardada si todavía sirve; si no, se renueva y se guarda la llave nueva.
// Regresa { access, aviso }. Con { forzar: true } renueva aunque parezca viva.
async function ficha(opc = {}) {
  const o = { ...porOmision(), ...opc }, t = o.ahora();
  if (!o.CK || !o.CS) throw new Error('faltan las llaves de TikTok');
  if (!o.url || !o.token) throw new Error('faltan ULTRON_URL y ULTRON_SITIO_TOKEN para la llave de TikTok');
  secreta(o.clave);
  // Si Ultron no contesta se detiene aquí: renovar sin poder leer cuál es la llave de ahora la echaría a perder.
  const { dato } = await ultron(o);
  let g = null; if (dato) { try { g = abre(dato, o.clave); } catch { /* cifrada con otra clave: se arranca de nuevo */ } }
  if (g && g.access && !o.forzar && t < g.hasta - MARGEN) return { access: g.access, aviso: porVencer(g, t) };
  let motivo = 'no hay ninguna guardada';
  for (const refresh of [...new Set([g && g.refresh, o.semilla].filter(Boolean))]) {
    const r = await o.fetch('https://open.tiktokapis.com/v2/oauth/token/', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: o.CK, client_secret: o.CS, grant_type: 'refresh_token', refresh_token: refresh }) });
    const j = await r.json().catch(() => ({}));
    if (j.access_token) {
      const nueva = { ...j, refresh_token: j.refresh_token || refresh };
      try { const p = await guardaPermiso(nueva, o); return { access: j.access_token, aviso: porVencer(p, t) }; }
      catch (e) { return { access: j.access_token, aviso: 'la llave nueva no se pudo guardar: ' + e.message }; }
    }
    motivo = String(j.error_description || j.error || 'contestó ' + r.status).slice(0, 160);
    if (j.error !== 'invalid_grant') throw new Error('TikTok no dio acceso: ' + motivo);   // un tropiezo de TikTok: no se gasta la otra llave
  }
  throw new Error('TikTok no dio acceso: ' + motivo + ' (hay que dar el permiso otra vez en la compu: tiktok_permiso.js)');
}

module.exports = { ficha, guardaPermiso, cierra, abre };
if (require.main === module) (async () => {
  const o = porOmision(), { dato } = await ultron(o);
  if (!dato) return console.log('Todavía no hay llave guardada en Ultron.');
  const p = abre(dato, o.clave), h = ms => ms ? new Date(ms).toLocaleString('es-MX', { timeZone: 'America/Los_Angeles' }) : 'TikTok no lo dijo';
  console.log('Renovada: ' + h(Date.parse(p.renovado)) + '\nLa ficha del día sirve hasta: ' + h(p.hasta) + '\nEl permiso se acaba: ' + h(p.vence) + ' (hora de San Diego)');
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
