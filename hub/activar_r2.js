#!/usr/bin/env node
// Enciende los borradores en la nube del Video Hub. Se corre UNA vez, después de que el usuario active R2 en el panel de Cloudflare.
//   node hub/activar_r2.js
// 1) crea el bucket privado «atomic-hub» (si no existe) con la regla de borrar lo que tenga más de 30 días,
// 2) agrega el enlace HUB_R2 a ultron-worker/wrangler.toml, 3) publica Ultron y 4) comprueba que /hub/firma ya no dice «R2 no está activado».
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const WORKER = path.join(__dirname, '..', 'ultron-worker');
const wrangler = (...args) => execFileSync(process.execPath, [path.join(WORKER, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), ...args], { cwd: WORKER, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const BUCKET = 'atomic-hub';

let lista;
try { lista = wrangler('r2', 'bucket', 'list'); }
catch (e) { console.error(/enable R2|10042/.test(String(e.stderr)) ? 'R2 todavía no está activado: panel de Cloudflare → R2 Object Storage → activar el plan gratis.' : 'No se pudo leer R2: ' + String(e.stderr || e.message).slice(0, 300)); process.exit(1); }
if (!new RegExp('name:\\s+' + BUCKET + '\\b').test(lista)) { wrangler('r2', 'bucket', 'create', BUCKET); console.log('Bucket creado: ' + BUCKET); }
else console.log('El bucket ya existía: ' + BUCKET);
try { wrangler('r2', 'bucket', 'lifecycle', 'add', BUCKET, 'borrar-30-dias', '--expire-days', '30', '--force'); console.log('Regla: se borra lo que tenga más de 30 días.'); }
catch (e) { console.log('La regla de 30 días no se pudo poner (revísala a mano): ' + String(e.stderr || e.message).slice(0, 200)); }
const F_TOML = path.join(WORKER, 'wrangler.toml');
let toml = fs.readFileSync(F_TOML, 'utf8');
if (!/binding\s*=\s*"HUB_R2"/.test(toml)) {
  toml = toml.replace(/\s*$/, '\n\n# Archivos del Video Hub (borradores, audio, fotos de notas, miniaturas): privados, se leen con enlace firmado\n[[r2_buckets]]\nbinding = "HUB_R2"\nbucket_name = "' + BUCKET + '"\n');
  fs.writeFileSync(F_TOML, toml); console.log('wrangler.toml con HUB_R2.');
}
console.log(wrangler('deploy').split('\n').filter(l => /Current Version|HUB_R2/.test(l)).join('\n'));
// Comprobar: una firma de una clave inventada debe dar 200 (antes daba 503)
const env = fs.readFileSync('C:/Users/ev3re/Documents/VideoHub/films/.env', 'utf8');
const lee = n => { const m = env.match(new RegExp('^' + n + '=(.*)$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : ''; };
fetch('https://ultron.ultron-worker.workers.dev/hub/firma', { method: 'POST', headers: { authorization: 'Bearer ' + lee('ULTRON_SITIO_TOKEN'), 'content-type': 'application/json', origin: 'https://atomiccastle.github.io' },
  body: JSON.stringify({ clave: '0/borrador/1-00000000.mp4' }) }).then(r => console.log(r.status === 200 ? 'Listo: los borradores en la nube están encendidos.' : 'Ultron contestó ' + r.status + ' a /hub/firma: revisar.'));
