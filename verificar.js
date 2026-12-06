#!/usr/bin/env node
// Revisa la página que armó tablero.js ANTES de publicarla. Si algo está mal, sale con error: GitHub no publica
// (se queda la página anterior) y manda un correo. Corre igual en la compu.
//
//   node verificar.js            revisa publicar/index.html con TABLERO_CLAVE
//
// Qué revisa: que las reglas de seguridad estén y su huella sea la del código; que la contraseña abra los números;
// que cada red cuadre (la suma de sus videos = su total); que no haya vistas negativas; que haya días para las barras;
// que la medición tenga fecha creíble; y que los archivos de junto (letra, íconos) estén.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const AQUI = __dirname, SALIDA = path.join(AQUI, 'publicar');
const REDES = ['facebook', 'instagram', 'tiktok', 'youtube'];
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');

const fallas = [], bien = [];
const revisa = (ok, si, no) => (ok ? bien : fallas).push(ok ? si : no);

const html = fs.readFileSync(path.join(SALIDA, 'index.html'), 'utf8');

// 1. Reglas de seguridad y huella del código
const reglas = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1];
revisa(!!reglas, 'reglas de seguridad puestas', 'faltan las reglas de seguridad (Content-Security-Policy)');
if (reglas) {
  const huella = s => "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'";
  const js = html.match(/<script>([\s\S]*?)<\/script>/)[1], css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  revisa(reglas.includes(huella(js)), 'la huella del código coincide', 'la huella del código no coincide: la página no correría');
  revisa(reglas.includes(huella(css)), 'la huella del estilo coincide', 'la huella del estilo no coincide: la página saldría sin estilo');
  // Los únicos otros sitios permitidos: hablarle a Ultron (Worker de Cloudflare, connect-src) y ver las miniaturas de YouTube (img-src)
  const otros = reglas.match(/https?:\/\/[^\s;']+/g) || [];
  const conectar = (reglas.match(/connect-src([^;]*)/) || [, ''])[1], imagenes = (reglas.match(/img-src([^;]*)/) || [, ''])[1];
  // Las portadas de los videos: YouTube y los servidores de imágenes de Facebook, Instagram y TikTok (solo imágenes, nunca conectar)
  const PORTADAS = ['https://i.ytimg.com', 'https://*.fbcdn.net', 'https://*.cdninstagram.com', 'https://*.tiktokcdn.com', 'https://*.tiktokcdn-us.com', 'https://*.tiktokcdn-eu.com'];
  revisa(otros.every(u => (/^https:\/\/ultron\.[a-z0-9-]+\.workers\.dev$/.test(u) && conectar.includes(u)) || (PORTADAS.includes(u) && imagenes.includes(u) && !conectar.includes(u))),
    'ningún otro sitio, salvo hablarle a Ultron y las portadas de los videos', 'las reglas dejan cargar cosas de otro sitio: ' + otros.join(' '));
  // El Video Hub enseña el borrador y su tira de fotogramas desde Ultron: sin Ultron en media-src e img-src, salen en negro
  const ultron = otros.find(u => /^https:\/\/ultron\./.test(u));
  if (ultron) {
    const medios = (reglas.match(/media-src([^;]*)/) || [, ''])[1];
    revisa(medios.includes(ultron) && imagenes.includes(ultron), 'el borrador y su tira se pueden ver desde Ultron', 'las reglas no dejan ver el borrador del Video Hub (falta Ultron en media-src o img-src)');
  }
}
revisa(!/<link[^>]+https?:\/\//.test(html) && !/<script[^>]+src=/.test(html), 'no carga nada de otros sitios', 'la página carga algo de otro sitio');

// 2. Abrir los números con la contraseña
let d = null;
try {
  const c = JSON.parse(html.match(/const CAJA = (\{.*?\});/)[1]);
  const clave = llave('TABLERO_CLAVE'); if (!clave) throw new Error('falta TABLERO_CLAVE');
  const k = crypto.pbkdf2Sync(clave, Buffer.from(c.sal, 'base64'), c.it, 32, 'sha256'), b = Buffer.from(c.datos, 'base64');
  const dc = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(c.iv, 'base64')); dc.setAuthTag(b.subarray(-16));
  d = JSON.parse(zlib.gunzipSync(Buffer.concat([dc.update(b.subarray(0, -16)), dc.final()])));
  revisa(c.it >= 600000, 'llave con ' + c.it.toLocaleString('en-US') + ' vueltas', 'muy pocas vueltas para sacar la llave (' + c.it + ')');
  revisa(!html.includes(clave), 'la contraseña no aparece en la página', 'LA CONTRASEÑA APARECE EN LA PÁGINA');
  bien.push('la contraseña abre los números');
} catch (e) { fallas.push('la contraseña no abre los números: ' + e.message); }

// 3. Que los números tengan sentido
if (d) {
  const leido = Date.parse(d.leido);
  revisa(leido && leido <= Date.now() + 5 * 6e4 && Date.now() - leido < 3 * 864e5, 'medición del ' + d.leido, 'la fecha de la medición no es creíble: ' + d.leido);
  revisa(REDES.some(r => d.redes[r]), 'hay al menos una red medida', 'no se midió ninguna red');
  revisa(d.videos.length > 0, d.videos.length + ' videos', 'no hay videos');
  for (const r of REDES) {
    if (!d.redes[r]) { bien.push(r + ': sin dato (anotado en los errores: ' + (d.errores.find(e => e.toLowerCase().startsWith(r.slice(0, 4))) || 'sin motivo') + ')'); continue; }
    const suma = d.videos.reduce((a, v) => a + ((v.redes[r] && v.redes[r].vistas) || 0), 0);
    revisa(suma === d.redes[r].vistas, r + ': la suma de sus videos cuadra (' + suma.toLocaleString('en-US') + ')', r + ': la suma de sus videos (' + suma + ') no es su total (' + d.redes[r].vistas + ')');
  }
  const negativas = d.videos.flatMap(v => REDES.filter(r => v.redes[r] && v.redes[r].vistas < 0).map(r => v.nombre + ' en ' + r));
  revisa(!negativas.length, 'ninguna vista negativa', 'vistas negativas: ' + negativas.join(', '));
  revisa(d.diario && REDES.every(r => d.diario[r] && d.diario[r].dias.length), 'hay días para las barras', 'faltan los días para las barras');
  const diasNeg = d.diario ? REDES.flatMap(r => d.diario[r].dias.filter(x => x.v != null && x.v < 0).map(x => r + ' ' + x.d)) : [];
  revisa(!diasNeg.length, 'ningún día negativo', 'días negativos: ' + diasNeg.join(', '));
}

// 4. Lo que va junto a la página
for (const f of ['Nunito.ttf', 'ChakraPetch-Medium.ttf', 'ChakraPetch-SemiBold.ttf', 'ChakraPetch-Bold.ttf', 'icono-32.png', 'icono-96.png', 'icono-180.png', 'icono-192.png', 'icono-512.png', 'icono-512-mascara.png', 'manifest.json', 'sw.js', 'privacidad.html', '.nojekyll'])
  revisa(fs.existsSync(path.join(SALIDA, f)), f + ' está', 'falta ' + f);

console.log((fallas.length ? 'FALLA' : 'bien') + ' · ' + bien.length + ' revisiones bien' + (fallas.length ? ', ' + fallas.length + ' mal' : ''));
for (const f of fallas) console.log('  MAL: ' + f);
if (process.argv.includes('--todo')) for (const b of bien) console.log('  bien: ' + b);
process.exit(fallas.length ? 1 : 0);
