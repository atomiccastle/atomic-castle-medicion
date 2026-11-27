#!/usr/bin/env node
// Arma el tablero de las cuatro redes como UNA página cifrada, con los números que dejó medir.js.
// Corre en GitHub después de cada medición (sin Claude y sin la compu) y también en la compu.
//
//   node tablero.js              arma publicar/index.html (cifrado con TABLERO_CLAVE)
//   node tablero.js --abierto    además arma publicar/abierto.html SIN cifrar, solo para revisarlo en la compu
//                                (publicar/ no se sube a este repositorio; abierto.html nunca se publica)
//
// La contraseña sale de la variable TABLERO_CLAVE (en GitHub: Secrets) o del archivo de llaves de la compu.
// Los números van cifrados (AES-256-GCM, llave sacada de la contraseña con PBKDF2): quien abra la dirección
// sin la contraseña solo ve una caja para escribirla.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const AQUI = __dirname, DATOS = path.join(AQUI, 'datos'), SALIDA = path.join(AQUI, 'publicar');
const REDES = ['facebook', 'instagram', 'tiktok', 'youtube'];
const F_ENV_LOCAL = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
let ENV_LOCAL = ''; try { ENV_LOCAL = fs.readFileSync(F_ENV_LOCAL, 'utf8'); } catch {}
const llave = n => (process.env[n] || (ENV_LOCAL.match(new RegExp('^' + n + '=(.*)$', 'm')) || [, ''])[1] || '').trim().replace(/^["']|["']$/g, '');

const DIAS_POR_HORA = 7;          // cuántos días de puntos por hora se guardan por video (lo de antes, un punto por día)
const ITERACIONES = 600000;      // lo que recomienda OWASP para PBKDF2-SHA256: hace más lento adivinar la contraseña

// ───────── leer ─────────
const leeCsv = f => {
  if (!fs.existsSync(f)) return [];
  const [cab, ...filas] = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/);
  const k = cab.split(',');
  return filas.filter(Boolean).map(l => { const c = l.split(','); return Object.fromEntries(k.map((x, i) => [x, c[i] ?? ''])); });
};
const num = x => (x === '' || x == null || isNaN(Number(x))) ? null : Number(x);
const ultima = JSON.parse(fs.readFileSync(path.join(DATOS, 'ultima.json'), 'utf8'));
const nombres = JSON.parse(fs.readFileSync(path.join(AQUI, 'nombres.json'), 'utf8')).videos;

// ───────── emparejar cada video entre las cuatro redes ─────────
const PALABRAS_VACIAS = new Set('esto pasa dentro tiene porque cuando solo para esta sobre detras secreto oculto verdad realmente explicado facil nunca debes puedes engañar enganar confiar tuyo tuya este esta estos estas como sabias'.split(' '));
const palabras = t => new Set((t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zñ0-9 ]/g, ' ')
  .split(/\s+/).filter(w => w.length >= 4 && !PALABRAS_VACIAS.has(w)).map(w => w.replace(/(es|s)$/, '')));
const parecido = (a, b) => { let n = 0; for (const w of palabras(a)) if (palabras(b).has(w)) n++; return n; };
const horas = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 36e5;

const grupos = [];      // {nombre, redes: {red: video}}
const usados = new Set();
for (const n of nombres) {
  const g = { nombre: n.nombre, redes: {} };
  for (const r of REDES) {
    const v = n[r] && ultima[r] && ultima[r].videos.find(x => String(x.id) === String(n[r]));
    if (v) { g.redes[r] = v; usados.add(r + ':' + v.id); }
  }
  if (Object.keys(g.redes).length) grupos.push(g);
}
// Los videos que no están en nombres.json: se juntan por palabras del título y cercanía de hora.
const sueltos = REDES.flatMap(r => (ultima[r] ? ultima[r].videos : []).filter(v => !usados.has(r + ':' + v.id)).map(v => ({ r, v })));
for (const { r, v } of sueltos.sort((a, b) => REDES.indexOf(a.r) - REDES.indexOf(b.r))) {
  let mejor = null, puntos = 0;
  for (const g of grupos) {
    if (g.redes[r] || !g.nuevo) continue;
    const otros = Object.values(g.redes);
    const p = Math.max(...otros.map(o => parecido(o.titulo, v.titulo) * 10 - horas(o.publicado, v.publicado)));
    const cerca = Math.min(...otros.map(o => horas(o.publicado, v.publicado)));
    if ((p >= 5 || cerca < 1.5) && cerca < 48 && (!mejor || p > puntos)) { mejor = g; puntos = p; }
  }
  if (mejor) mejor.redes[r] = v;
  else grupos.push({ nombre: (v.titulo || 'Video nuevo').replace(/[#].*$/, '').trim().slice(0, 42), redes: { [r]: v }, nuevo: true });
}

// ───────── historia ─────────
const ahoraMs = Date.parse(ultima.leido);
const porVideo = leeCsv(path.join(DATOS, 'por_video.csv'));
const historia = {};    // red:id → [[ms, vistas]]
for (const f of porVideo) {
  const v = num(f.vistas); if (v == null) continue;
  (historia[f.red + ':' + f.id] ||= []).push([Date.parse(f.fecha_utc), v]);
}
// Recorta: los últimos DIAS_POR_HORA días completos; lo de antes, el último punto de cada día.
const recorta = l => {
  l.sort((a, b) => a[0] - b[0]);
  const corte = ahoraMs - DIAS_POR_HORA * 864e5, dia = {};
  const viejos = l.filter(p => p[0] < corte); for (const p of viejos) dia[new Date(p[0]).toISOString().slice(0, 10)] = p;
  return [...Object.values(dia), ...l.filter(p => p[0] >= corte)];
};
// Cuánto subió desde hace `h` horas: contra el punto más cercano a esa hora (con al menos 40 minutos de distancia).
const subio = (serie, ahora, h) => {
  if (!serie || !serie.length || ahora == null) return null;
  const meta = ahoraMs - h * 36e5;
  let mejor = null;
  for (const p of serie) if (ahoraMs - p[0] >= 40 * 6e4 && (!mejor || Math.abs(p[0] - meta) < Math.abs(mejor[0] - meta))) mejor = p;
  if (!mejor || Math.abs(mejor[0] - meta) > Math.max(0.6, h * 0.35) * 36e5) return null;
  return { cambio: ahora - mejor[1], horas: (ahoraMs - mejor[0]) / 36e5 };
};

const videos = grupos.map(g => {
  const redes = {};
  for (const r of REDES) {
    const v = g.redes[r]; if (!v) { redes[r] = null; continue; }
    const s = historia[r + ':' + v.id] || [];
    redes[r] = { id: v.id, titulo: v.titulo, publicado: v.publicado, vistas: v.vistas ?? null, me_gusta: v.me_gusta ?? null, comentarios: v.comentarios ?? null,
      compartidos: v.compartidos ?? null, guardados: v.guardados ?? null, personas: v.personas ?? null,
      hora: subio(s, v.vistas, 1), dia: subio(s, v.vistas, 24), serie: recorta(s.slice()) };
  }
  const pub = Object.values(g.redes).map(v => v.publicado).filter(Boolean).sort()[0] || null;
  return { nombre: g.nombre, publicado: pub, nuevo: !!g.nuevo, redes };
});

// Serie de cada red: lo de antes de la nube + cada hora de la nube.
const serie = [];
for (const f of leeCsv(path.join(DATOS, 'antes.csv'))) serie.push({ t: Date.parse(f.fecha_utc), antes: true, ...Object.fromEntries(REDES.map(r => [r, num(f[r + '_vistas'])])) });
for (const f of leeCsv(path.join(DATOS, 'historial.csv'))) serie.push({ t: Date.parse(f.fecha_utc), ...Object.fromEntries(REDES.map(r => [r, num(f[r + '_vistas'])])),
  seguidores: { facebook: num(f.facebook_seguidores), instagram: num(f.instagram_seguidores), tiktok: num(f.tiktok_seguidores), youtube: num(f.youtube_suscriptores) } });
serie.sort((a, b) => a.t - b.t);
// Los cambios («última hora», «24 horas») salen solo de las mediciones de la nube, todas hechas igual;
// las de antes (desde la compu) se ven en las gráficas pero no se usan para comparar.
const serieDe = (r, campo) => serie.filter(p => !p.antes).map(p => [p.t, campo ? (p.seguidores || {})[r] ?? null : p[r]]).filter(p => p[1] != null);

const redes = {};
for (const r of REDES) {
  const m = ultima[r];
  redes[r] = m ? { vistas: m.vistas, seguidores: m.seguidores, hora: subio(serieDe(r), m.vistas, 1), dia: subio(serieDe(r), m.vistas, 24),
    seg_dia: subio(serieDe(r, true), m.seguidores, 24), seg_hora: subio(serieDe(r, true), m.seguidores, 1) } : null;
}

// ───────── vistas de cada día (para «7 días» y «Todo») ─────────
// Días de la hora del Pacífico, como los cuentan Meta y YouTube. Cada red con su propia fuente, sin mezclar cosas distintas:
//   Facebook: Meta, vistas de todo lo de la página por día · Instagram: Meta, cuentas alcanzadas por día (no da vistas por día)
//   YouTube: YouTube Analytics (datos/por_dia_antes.csv) y, donde no hay, lo que subió entre dos mediciones de la nube
//   TikTok: lo que subió entre dos mediciones de la nube (su entrada oficial no da días)
const DIA0 = '2026-11-18';                                   // el primer video del canal de ahora
const fmtP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' });
const diaP = ms => fmtP.format(new Date(ms));
const sigDia = d => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
const medianoche = d => { for (const h of [8, 7]) { const t = Date.parse(d + 'T0' + h + ':00:00Z'); if (diaP(t) === d && diaP(t - 1) !== d) return t; } return Date.parse(d + 'T08:00:00Z'); };
const hoyP = diaP(ahoraMs);
const dias = []; for (let d = DIA0; d <= hoyP; d = sigDia(d)) dias.push(d);
const nube = serie.filter(p => !p.antes);
const cerca = (r, t) => { let m = null; for (const p of nube) if (p[r] != null && Math.abs(p.t - t) <= 45 * 6e4 && (!m || Math.abs(p.t - t) < Math.abs(m.t - t))) m = p; return m; };
const deNube = (r, d) => {
  const a = cerca(r, medianoche(d)); if (!a) return null;
  if (d === hoyP) return ultima[r] ? { v: ultima[r].vistas - a[r], f: 'mediciones de la nube', parcial: true } : null;
  const b = cerca(r, medianoche(sigDia(d))); return b ? { v: b[r] - a[r], f: 'mediciones de la nube' } : null;
};
const antesDia = {};
for (const f of leeCsv(path.join(DATOS, 'por_dia_antes.csv'))) (antesDia[f.red] ||= {})[f.dia_pacifico] = { v: num(f.vistas), f: f.fuente };
const deMeta = (r, campo, fuente) => { const m = {}; for (const x of ((ultima[r] || {}).diario || [])) m[x.dia] = x[campo]; return d => m[d] == null ? null : { v: m[d], f: fuente, parcial: d === hoyP }; };
const fb = deMeta('facebook', 'vistas', 'Meta: vistas de la página'), ig = deMeta('instagram', 'alcance', 'Meta: cuentas alcanzadas');
const diario = {
  facebook: { tipo: 'vistas', nota: 'Vistas de toda la página por día (Meta)', dias: dias.map(d => ({ d, ...(fb(d) || { v: null }) })) },
  instagram: { tipo: 'alcance', nota: 'Cuentas alcanzadas por día: Instagram no da vistas por día', dias: dias.map(d => ({ d, ...(ig(d) || { v: null }) })) },
  youtube: { tipo: 'vistas', nota: 'Vistas por día (YouTube Analytics, y la nube donde aún no llega)', dias: dias.map(d => ({ d, ...((antesDia.youtube || {})[d] || deNube('youtube', d) || { v: null }) })) },
  tiktok: { tipo: 'vistas', nota: 'Vistas por día, desde que mide la nube (TikTok no da días)', dias: dias.map(d => ({ d, ...((antesDia.tiktok || {})[d] || deNube('tiktok', d) || { v: null }) })) },
};
for (const r of REDES) for (const x of diario[r].dias) if (x.v != null && x.v < 0) x.v = null;   // un video borrado podría dar negativo: mejor «sin dato»

const datos = { leido: ultima.leido, armado: new Date().toISOString(), errores: ultima.errores || [], redes, videos, diario,
  serie: serie.map(p => ({ t: p.t, antes: !!p.antes, ...Object.fromEntries(REDES.map(r => [r, p[r]])) })) };

// ───────── cifrar y escribir ─────────
// La huella del diseño: la página abierta la compara con la nueva y, si cambió, se recarga completa.
const plantillaCruda = fs.readFileSync(path.join(AQUI, 'plantilla.html'), 'utf8');
const plantilla = plantillaCruda.replace('/*VERSION*/', crypto.createHash('sha256').update(plantillaCruda).digest('hex').slice(0, 12));
const crudo = zlib.gzipSync(Buffer.from(JSON.stringify(datos)));
fs.mkdirSync(SALIDA, { recursive: true });

const clave = llave('TABLERO_CLAVE');
if (!clave || clave.length < 8) { console.error('ERROR: falta TABLERO_CLAVE (de 8 letras o más)'); process.exit(1); }
// La sal es fija (no es secreta: solo hace que esta llave no sirva en otro lado). Así la llave que sale de la contraseña
// es la misma en cada corrida y el navegador puede guardar esa llave, sin poder leerla, en lugar de guardar la contraseña.
// El iv sí cambia en cada corrida, como debe ser con AES-GCM.
const sal = crypto.createHash('sha256').update('atomic-master-studio/tablero/v1').digest().subarray(0, 16), iv = crypto.randomBytes(12);
const k = crypto.pbkdf2Sync(clave, sal, ITERACIONES, 32, 'sha256');
const c = crypto.createCipheriv('aes-256-gcm', k, iv);
const cifrado = Buffer.concat([c.update(crudo), c.final(), c.getAuthTag()]);
const caja = { v: 1, it: ITERACIONES, sal: sal.toString('base64'), iv: iv.toString('base64'), datos: cifrado.toString('base64') };
// Reglas de seguridad de la página (Content-Security-Policy): solo corre SU código (por su huella), solo carga lo que está
// junto a ella y no manda nada a otro sitio. Las huellas se sacan aquí porque el código lleva dentro los números cifrados.
const conReglas = html => {
  const huella = s => "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'";
  const js = html.match(/<script>([\s\S]*?)<\/script>/)[1], css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const reglas = `default-src 'none'; script-src ${huella(js)}; style-src ${huella(css)}; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'`;
  return html.replace('<!--REGLAS-->', `<meta http-equiv="Content-Security-Policy" content="${reglas}">`);
};
fs.writeFileSync(path.join(SALIDA, 'index.html'), conReglas(plantilla.replace('/*CAJA*/null', JSON.stringify(caja))));
fs.writeFileSync(path.join(SALIDA, '.nojekyll'), '');
// El logo, los íconos y la letra Nunito (licencia OFL, con su texto) van junto a la página, sin cifrar: son la marca, no números.
for (const f of fs.readdirSync(path.join(AQUI, 'estaticos'))) fs.copyFileSync(path.join(AQUI, 'estaticos', f), path.join(SALIDA, f));

if (process.argv.includes('--abierto'))
  fs.writeFileSync(path.join(SALIDA, 'abierto.html'), conReglas(plantilla.replace('/*CAJA*/null', JSON.stringify({ abierto: crudo.toString('base64') }))));

console.log('tablero listo: ' + videos.length + ' videos, ' + serie.length + ' puntos por red, ' + Math.round(cifrado.length / 1024) + ' KB cifrados'
  + (videos.some(v => v.nuevo) ? '\nvideos sin nombre corto (agregarlos a nombres.json): ' + videos.filter(v => v.nuevo).map(v => v.nombre).join(' · ') : ''));
