#!/usr/bin/env node
// Las llaves del Video Hub, sin que aparezcan en pantalla ni en la línea de comandos:
//   node hub/llave.js           HUB_TOKEN: la llave del despertador para hablar con Ultron (/hub/latido, /hub/fin…)
//   node hub/llave.js --firma   HUB_FIRMA: el secreto con que Ultron firma los enlaces de los borradores (R2)
// Se genera al azar, se guarda en films/.env y se pasa a Cloudflare por la entrada de «wrangler secret put».
// Si la llave ya existe en films/.env, se reusa (para no dejar sin llave al despertador que ya corre).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const F_ENV = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
const WORKER = path.join(__dirname, '..', 'ultron-worker');
const nombre = process.argv.includes('--firma') ? 'HUB_FIRMA' : 'HUB_TOKEN';
let env = fs.readFileSync(F_ENV, 'utf8');
const m = env.match(new RegExp('^' + nombre + '=(.+)$', 'm'));
let valor = m ? m[1].trim() : '';
if (!valor) {
  valor = crypto.randomBytes(32).toString('base64url');
  env = new RegExp('^' + nombre + '=', 'm').test(env) ? env.replace(new RegExp('^' + nombre + '=.*$', 'm'), () => nombre + '=' + valor) : env.replace(/\s*$/, '\n') + nombre + '=' + valor + '\n';
  fs.writeFileSync(F_ENV, env);
}
execFileSync(process.execPath, [path.join(WORKER, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), 'secret', 'put', nombre], { cwd: WORKER, input: valor, stdio: ['pipe', 'ignore', 'pipe'] });
console.log(nombre + ' guardada en films/.env y en Cloudflare' + (m ? ' (la que ya estaba)' : ' (nueva)') + '.');
