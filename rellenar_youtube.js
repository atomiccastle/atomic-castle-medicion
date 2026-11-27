#!/usr/bin/env node
// Trae de YouTube Analytics las vistas de cada video del canal, día por día, y las deja en datos/por_dia_antes.csv
// (el tablero las usa para las barras de «7 días» y «Todo»). Corre SOLO EN LA COMPU: el permiso de YouTube Analytics
// se vence cada 7 días y no está en la nube. Analytics lleva de 1 a 3 días de atraso; volver a correrlo rellena esos días.
//
//   node rellenar_youtube.js
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PRIVADO = 'C:/Users/ev3re/.claude/skills/crecimiento-canal/scripts/yt_privado.js';
const F = path.join(__dirname, 'datos', 'por_dia_antes.csv');
const ultima = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ultima.json'), 'utf8'));
const ids = ((ultima.youtube || {}).videos || []).map(v => v.id);
if (!ids.length) { console.error('ERROR: ultima.json no trae videos de YouTube'); process.exit(1); }

const porDia = {};
for (const id of ids) {
  const s = execFileSync(process.execPath, [PRIVADO, 'informe', 'views', 'day', 'video==' + id], { encoding: 'utf8' });
  const filas = JSON.parse(s);
  if (!Array.isArray(filas)) { console.error('ERROR con ' + id + ': ' + s.slice(0, 200)); process.exit(1); }
  for (const f of filas) porDia[f.day] = (porDia[f.day] || 0) + (f.views || 0);
}
// Desde el primer día con vistas de estos videos; los días de Analytics son de la hora del Pacífico.
const dias = Object.keys(porDia).sort().filter((d, i, l) => l.slice(0, i + 1).some(x => porDia[x] > 0));

const otras = fs.existsSync(F) ? fs.readFileSync(F, 'utf8').trim().split(/\r?\n/).slice(1).filter(l => l && !l.split(',')[1].startsWith('youtube')) : [];
const nuevas = dias.map(d => [d, 'youtube', porDia[d], 'YouTube Analytics (vistas de los ' + ids.length + ' videos de ahora)'].join(','));
fs.writeFileSync(F, 'dia_pacifico,red,vistas,fuente\n' + [...otras, ...nuevas].join('\n') + '\n');
console.log('YouTube por día: ' + dias[0] + ' a ' + dias[dias.length - 1] + ' · ' + dias.map(d => d.slice(5) + ' ' + porDia[d].toLocaleString('en-US')).join(' · '));
