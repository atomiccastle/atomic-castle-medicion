#!/usr/bin/env node
// Permisos para que Ultron publique las respuestas que apruebas en el tablero. Se corre UNA vez por red, en la compu.
//
//   node permiso_responder.js meta      Facebook e Instagram: leer y contestar comentarios
//   node permiso_responder.js youtube   YouTube: contestar comentarios
//
// Abre la página de Meta o de Google en tu navegador; tú escoges la cuenta y das «Permitir». La página regresa a esta
// compu (localhost) con un código, y el programa guarda el permiso en films/.env y lo copia, sin imprimirlo, a Cloudflare
// (el Worker «ultron») y a GitHub. Nada se publica por correr esto: solo se publica lo que apruebes en el tablero.
const fs = require('fs'), http = require('http'), crypto = require('crypto'), path = require('path');
const { exec, execFileSync } = require('child_process');

const F_ENV = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
const GH = 'C:/Users/ev3re/tools/gh/bin/gh.exe', REPO = 'atomiccastle/atomic-castle-medicion';
const WORKER = path.join(__dirname, 'ultron-worker');
const leeEnv = n => { const m = fs.readFileSync(F_ENV, 'utf8').match(new RegExp('^' + n + '=(.*)$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : ''; };
function guardaEnv(n, v) {
  let s = fs.readFileSync(F_ENV, 'utf8');
  if (new RegExp('^' + n + '=', 'm').test(s)) s = s.replace(new RegExp('^' + n + '=.*$', 'm'), () => n + '=' + v);
  else s = s.replace(/\s*$/, '\n') + n + '=' + v + '\n';
  fs.writeFileSync(F_ENV, s);
}
// Copia un valor a un secreto sin que aparezca en la pantalla ni en la línea de comandos (va por la entrada)
const aCloudflare = (n, v) => execFileSync(process.execPath, [path.join(WORKER, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), 'secret', 'put', n], { cwd: WORKER, input: v, stdio: ['pipe', 'ignore', 'pipe'] });
const aGitHub = (n, v) => execFileSync(GH, ['secret', 'set', n, '--repo', REPO], { input: v, stdio: ['pipe', 'ignore', 'pipe'] });

// Abre la página y espera el código en localhost
function pideCodigo(urlPermiso, puerto) {
  return new Promise((ok, mal) => {
    const estado = crypto.randomBytes(16).toString('hex');
    const s = http.createServer((q, r) => {
      const u = new URL(q.url, 'http://localhost:' + puerto);
      if (u.pathname !== '/') { r.writeHead(404); return r.end(); }
      const listo = u.searchParams.get('state') === estado && u.searchParams.get('code');
      r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      r.end('<meta charset="utf-8"><body style="font-family:sans-serif;background:#0E1015;color:#eee;padding:40px"><h2>' + (listo ? 'Listo. Ya puedes cerrar esta pestaña.' : 'No se dio el permiso.') + '</h2>');
      s.close();
      listo ? ok(listo) : mal(new Error(u.searchParams.get('error_description') || u.searchParams.get('error') || 'no llegó el código'));
    }).listen(puerto, '127.0.0.1', () => {
      const dir = urlPermiso(estado);
      console.log('Abriendo la página del permiso en tu navegador… (si no se abre, copia esta dirección: ' + dir + ')');
      if (!process.argv.includes('--sin-abrir')) exec('start "" "' + dir + '"');
    });
    setTimeout(() => { s.close(); mal(new Error('pasaron 10 minutos sin respuesta')); }, 10 * 60e3);
  });
}

async function meta() {
  const APP = leeEnv('META_APP_ID'), SECRETO = leeEnv('META_APP_SECRET'), G = 'https://graph.facebook.com/v27.0/';
  if (!APP || !SECRETO) throw new Error('faltan META_APP_ID y META_APP_SECRET en films/.env');
  const PUERTO = 8793, REGRESO = 'http://localhost:' + PUERTO + '/';
  const PERMISOS = ['pages_show_list', 'pages_read_engagement', 'read_insights', 'business_management', 'instagram_basic', 'instagram_manage_insights',
    'instagram_manage_comments', 'pages_read_user_content', 'pages_manage_engagement'];
  const codigo = await pideCodigo(e => 'https://www.facebook.com/v27.0/dialog/oauth?' + new URLSearchParams({ client_id: APP, redirect_uri: REGRESO, state: e, scope: PERMISOS.join(','), response_type: 'code' }), PUERTO);
  const pide = async (ruta, params, permiso) => { const r = await fetch(G + ruta + '?' + new URLSearchParams(params), permiso ? { headers: { authorization: 'Bearer ' + permiso } } : {}); const j = await r.json(); if (j.error) throw new Error('Meta: ' + j.error.message); return j; };
  const corto = (await pide('oauth/access_token', { client_id: APP, client_secret: SECRETO, redirect_uri: REGRESO, code: codigo })).access_token;
  const largo = (await pide('oauth/access_token', { grant_type: 'fb_exchange_token', client_id: APP, client_secret: SECRETO, fb_exchange_token: corto })).access_token;
  const cuentas = (await pide('me/accounts', { fields: 'id,name,access_token,instagram_business_account{id}', limit: 50 }, largo)).data || [];
  const pag = cuentas.find(c => c.id === leeEnv('META_PAGE_ID')) || cuentas.find(c => /atomic/i.test(c.name));
  if (!pag) throw new Error('ese permiso no trae la página Atomic Castle: hay que escogerla en la ventana de Facebook');
  const d = (await pide('debug_token', { input_token: pag.access_token }, APP + '|' + SECRETO)).data || {};
  const faltan = PERMISOS.filter(p => !(d.scopes || []).includes(p));
  guardaEnv('META_PAGE_TOKEN', pag.access_token);
  if (pag.instagram_business_account) guardaEnv('META_IG_ID', pag.instagram_business_account.id);
  aCloudflare('META_PAGE_TOKEN', pag.access_token); aGitHub('META_PAGE_TOKEN', pag.access_token);
  console.log('Permiso de la página «' + pag.name + '» guardado (films/.env, Cloudflare y GitHub). Vence: ' + (d.expires_at ? new Date(d.expires_at * 1000).toLocaleDateString('es-MX') : 'no tiene fecha') + '.');
  console.log(faltan.length ? 'OJO, Meta no dio estos permisos: ' + faltan.join(', ') + '. Sin ellos no se puede contestar en esa red.' : 'Tiene todos los permisos: leer y contestar en Facebook e Instagram.');
}

async function youtube() {
  const ID = leeEnv('YOUTUBE_CLIENT_ID'), SECRETO = leeEnv('YOUTUBE_CLIENT_SECRET');
  if (!ID || !SECRETO) throw new Error('faltan YOUTUBE_CLIENT_ID y YOUTUBE_CLIENT_SECRET en films/.env');
  const PUERTO = 8792, REGRESO = 'http://127.0.0.1:' + PUERTO;
  const codigo = await pideCodigo(e => 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: ID, redirect_uri: REGRESO, response_type: 'code',
    scope: 'https://www.googleapis.com/auth/youtube.force-ssl', access_type: 'offline', prompt: 'consent', state: e }), PUERTO);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: codigo, client_id: ID, client_secret: SECRETO, redirect_uri: REGRESO, grant_type: 'authorization_code' }) });
  const j = await r.json();
  if (!j.refresh_token) throw new Error('Google no dio un permiso duradero (' + (j.error || 'sin refresh_token') + ')');
  const c = ((await (await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { authorization: 'Bearer ' + j.access_token } })).json()).items || [])[0];
  if (!c || c.id !== 'UCfNobrYrrtwt64cy_PFHhJg') throw new Error('esa cuenta no es el canal Atomic Castle (' + (c ? c.snippet.title : 'sin canal') + '): corre otra vez y escoge Atomic Castle');
  guardaEnv('YOUTUBE_RESPONDER_TOKEN', j.refresh_token);
  aCloudflare('YT_CLIENT_ID', ID); aCloudflare('YT_CLIENT_SECRET', SECRETO); aCloudflare('YT_REFRESH_TOKEN', j.refresh_token);
  console.log('Permiso para contestar en YouTube guardado (canal ' + c.snippet.title + ') en films/.env y Cloudflare.');
  console.log('Si la app de Google está «en prueba», este permiso se vence a los 7 días; para que no se venza hay que pasarla a «producción» en Google Cloud.');
}

const red = process.argv[2];
(red === 'meta' ? meta() : red === 'youtube' ? youtube() : Promise.reject(new Error('uso: node permiso_responder.js meta | youtube')))
  .catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
