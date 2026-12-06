#!/usr/bin/env node
// Habla con el conector oficial de TikTok A TRAVÉS de Ultron (Ultron guarda el permiso; aquí nunca se ve).
//
//   node tiktok_conector.js enlace                    da el enlace para autorizar tu cuenta de TikTok (dura 15 minutos)
//   node tiktok_conector.js estado                    si ya está conectado
//   node tiktok_conector.js herramientas              la lista de herramientas y lo que piden
//   node tiktok_conector.js usar <herramienta> '{json}'   usa una herramienta de solo lectura y enseña lo que regresa
//
// Usa ULTRON_URL y ULTRON_SITIO_TOKEN (de GitHub o del archivo de llaves de la compu). La llave no se imprime.
const fs = require('fs');
const ENV_LOCAL = (() => { try { return fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8'); } catch { return ''; } })();
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');
const URL_U = (llave('ULTRON_URL') || 'https://ultron.ultron-worker.workers.dev').replace(/\/+$/, ''), TOKEN = llave('ULTRON_SITIO_TOKEN');

async function ultron(ruta, cuerpo) {
  const r = await fetch(URL_U + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(90000) });
  const j = await r.json().catch(() => ({ error: 'Ultron contestó ' + r.status }));
  if (!r.ok || j.error) throw new Error(j.error || 'Ultron contestó ' + r.status);
  return j;
}
module.exports = { ultron, usar: (h, a) => ultron('/tiktok-mcp/llamar', { herramienta: h, argumentos: a || {} }) };

if (require.main === module) (async () => {
  if (!TOKEN) throw new Error('falta ULTRON_SITIO_TOKEN');
  const [cmd, h, a] = process.argv.slice(2);
  if (cmd === 'enlace') console.log((await ultron('/tiktok-mcp/enlace', {})).url);
  else if (cmd === 'estado') console.log(JSON.stringify(await ultron('/tiktok-mcp/estado'), null, 1));
  else if (cmd === 'herramientas') {
    const r = await ultron('/tiktok-mcp/llamar', { herramienta: 'tools/list' });
    for (const t of r.tools || []) console.log('\n## ' + t.name + '\n' + String(t.description || '').slice(0, 300) + '\nPide: ' + JSON.stringify(t.inputSchema || {}).slice(0, 1500));
  }
  else if (cmd === 'usar') console.log(JSON.stringify(await ultron('/tiktok-mcp/llamar', { herramienta: h, argumentos: a ? JSON.parse(a) : {} }), null, 1).slice(0, 12000));
  else console.log('Usa: enlace | estado | herramientas | usar <herramienta> \'{json}\'');
})().catch(e => { console.error('No se pudo: ' + e.message); process.exit(1); });
