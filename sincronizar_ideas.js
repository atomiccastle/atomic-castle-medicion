#!/usr/bin/env node
// Pasa al repositorio el banco de temas y el radar más nuevo, para la sección «Ideas» del tablero.
// Corre SOLO EN LA COMPU (esos archivos viven en Atomic/analisis/crecimiento/). Después hay que subir el cambio:
//
//   node sincronizar_ideas.js && git add rivales/banco.json ideas && git commit -m "Ideas al día" && git push
//
// - rivales/banco.json: los temas del banco (propuestos, escogidos, hechos y descartados) con su número, de dónde salieron
//   y el «ojo». Las palabras que buscan los rivales se conservan; un tema nuevo saca las suyas de su nombre.
// - ideas/radar.md y ideas/radar.json: el radar más nuevo, tal cual, y de qué archivo salió.
// DESDE EL 28-NOV-2026 el banco y el radar viven en el sitio (botones del banco → banco_al_dia.js; radar → radar_semanal.js, en GitHub).
// Por eso este programa ya NO los pisa: solo copia las listas de canales rivales. Para copiar el banco o el radar de la compu
// a la fuerza (borrando lo que se cambió en el sitio): --banco y/o --radar.
const BANCO = process.argv.includes('--banco'), RADAR = process.argv.includes('--radar');
const fs = require('fs');
const path = require('path');

const AQUI = __dirname, ORIGEN = 'C:/Users/ev3re/OneDrive/Documents/Atomic/analisis/crecimiento';
const F_BANCO = path.join(AQUI, 'rivales', 'banco.json');

const md = fs.readFileSync(path.join(ORIGEN, 'banco de temas.md'), 'utf8');
const antes = JSON.parse(fs.readFileSync(F_BANCO, 'utf8'));
const palabrasDe = Object.fromEntries((antes.temas || []).map(t => [t.n, t.palabras]));
const limpia = s => (s || '').replace(/\*\*/g, '').replace(/`/g, '').trim();
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Lee las filas de la tabla que sigue a un título «## …»
const tabla = titulo => {
  const i = md.indexOf('## ' + titulo); if (i < 0) return [];
  const resto = md.slice(i).split(/\r?\n/).slice(1);
  const filas = []; let empezo = false;
  for (const l of resto) {
    if (l.startsWith('## ')) break;
    if (!l.trim().startsWith('|')) { if (empezo && filas.length) break; continue; }
    empezo = true;
    const celdas = l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    if (celdas.every(c => /^-+$/.test(c))) continue;
    filas.push(celdas);
  }
  return filas.slice(1);   // sin el encabezado
};

const temas = [];
for (const [n, tema, de, numero, ojo, estado] of tabla('Propuestos')) {
  const num = Number(n); if (!num) continue;
  const nombre = limpia(tema).split(':')[0].trim();
  const palabras = palabrasDe[num] || [norm(nombre).replace(/^(el|la|los|las|un|una) /, '')];
  temas.push({ n: num, tema: nombre, completo: limpia(tema), de_donde: limpia(de), numero: limpia(numero), ojo: limpia(ojo), estado: limpia(estado) || 'propuesto', palabras });
}
const hechos = tabla('Hechos').map(([tema, publicado]) => ({ tema: limpia(tema), publicado: limpia(publicado) }));
const descartados = tabla('Descartados').map(([tema, porque, cuando]) => ({ tema: limpia(tema), porque: limpia(porque), cuando: limpia(cuando) }));

if (BANCO) fs.writeFileSync(F_BANCO, JSON.stringify({ _nota: 'Lo escribe sincronizar_ideas.js desde «banco de temas.md». Las «palabras» son las que se buscan en los títulos de los rivales; se pueden corregir a mano y se conservan.', actualizado: new Date().toISOString(), temas, hechos, descartados }, null, 1));

// El radar más nuevo (por fecha de cambio)
const radares = fs.readdirSync(ORIGEN).filter(f => /radar.*\.md$/i.test(f)).map(f => ({ f, t: fs.statSync(path.join(ORIGEN, f)).mtimeMs })).sort((a, b) => b.t - a.t);
fs.mkdirSync(path.join(AQUI, 'ideas'), { recursive: true });
if (RADAR && radares.length) {
  fs.copyFileSync(path.join(ORIGEN, radares[0].f), path.join(AQUI, 'ideas', 'radar.md'));
  fs.writeFileSync(path.join(AQUI, 'ideas', 'radar.json'), JSON.stringify({ archivo: radares[0].f, cambiado: new Date(radares[0].t).toISOString() }, null, 1));
}
// Las listas de canales rivales: el radar de los lunes agrega canales a las del skill; aquí se copian para rivales.js
const LISTAS = 'C:/Users/ev3re/.claude/skills/crecimiento-canal/references';
let canalesCambio = false;
for (const f of ['canales.txt', 'canales-ingles.txt']) {
  const de = path.join(LISTAS, f), a = path.join(AQUI, 'rivales', f);
  if (!fs.existsSync(de)) continue;
  const nuevo = fs.readFileSync(de, 'utf8'); if (!fs.existsSync(a) || fs.readFileSync(a, 'utf8') !== nuevo) { fs.writeFileSync(a, nuevo); canalesCambio = true; }
}
if (canalesCambio) console.log('listas de canales rivales: copiadas (cambiaron)');
if (!BANCO && !RADAR) console.log('ideas: el banco y el radar ya viven en el sitio; no se copiaron (usa --banco o --radar para pisarlos)');
else console.log('ideas: ' + temas.length + ' temas en el banco (' + temas.filter(t => t.estado !== 'propuesto').length + ' no propuestos), ' + hechos.length + ' hechos, ' + descartados.length + ' descartados; radar: ' + (radares[0] ? radares[0].f : 'ninguno'));
