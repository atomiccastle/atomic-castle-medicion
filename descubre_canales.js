#!/usr/bin/env node
// Canales nuevos, solos: los canales que el radar en todo YouTube (datos/radar_global.json) encontró con un Short que le
// ganó mucho a lo normal de su canal y que todavía no vigilas. Se agregan a rivales/canales-descubiertos.txt (español) y
// rivales/canales-descubiertos-ingles.txt (inglés), y rivales.js los mide igual que a los de tu lista.
// Entran «sin revisar»: se miden y se ven, pero sus videos no se recomiendan hasta que la revisión de nicho diga que sí
// (rivales/canales-revisados.txt, nicho.js). Los que la revisión dejó fuera no vuelven a entrar.
//
//   node descubre_canales.js            agrega los que cumplan (sin llamadas a YouTube: lee lo que ya trajo el radar)
//   node descubre_canales.js --probar   enseña cuáles entrarían, sin guardar
//
// Para no llenar la lista de ruido (canales diminutos que resuben el mismo video hecho con IA), entra un canal si:
//   - tiene 2,000 suscriptores o más y un Short con 8 veces su normal, o
//   - es en español, con 1,000 suscriptores o más y 5 veces su normal.
// Tope de 50 por idioma: si se pasa, sale el que lleva más tiempo en la lista. Las listas que escribes a mano
// (canales.txt, canales-ingles.txt) no se tocan.
const fs = require('fs');
const path = require('path');
const nicho = require('./nicho.js');

const AQUI = __dirname, RIV = path.join(AQUI, 'rivales'), PROBAR = process.argv.includes('--probar');
const TOPE = 50;
const ARCH = { es: path.join(RIV, 'canales-descubiertos.txt'), en: path.join(RIV, 'canales-descubiertos-ingles.txt') };
const CABEZA = {
  es: '# Canales en español que encontró solo el radar en todo YouTube (descubre_canales.js). No los edites a mano: si uno no es de tu nicho, anótalo con «no» en canales-revisados.txt (node nicho.js revisa <ID> no "<por qué>").\n',
  en: '# Canales en inglés que encontró solo el radar en todo YouTube (descubre_canales.js). No los edites a mano: si uno no es de tu nicho, anótalo con «no» en canales-revisados.txt (node nicho.js revisa <ID> no "<por qué>").\n',
};
const leeIds = f => { try { return fs.readFileSync(f, 'utf8').split(/\r?\n/).map(l => (l.match(/^\s*#?\s*(UC[\w-]{22})/) || [])[1]).filter(Boolean); } catch { return []; } };
const leeFilas = f => { try { return fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(l => /^\s*UC[\w-]{22}/.test(l)); } catch { return []; } };

let radar; try { radar = JSON.parse(fs.readFileSync(path.join(AQUI, 'datos', 'radar_global.json'), 'utf8')); } catch { console.log('descubre canales: todavía no hay radar global'); process.exit(0); }
const fueraDelNicho = Object.entries(nicho.leeNicho(RIV).revision).filter(([, v]) => v === 'no').map(([id]) => id);
const yaVigilados = new Set([...leeIds(path.join(RIV, 'canales.txt')), ...leeIds(path.join(RIV, 'canales-ingles.txt')), ...leeIds(ARCH.es), ...leeIds(ARCH.en), ...fueraDelNicho]);
const hoy = new Date().toISOString().slice(0, 10);
const limpio = s => String(s || '').replace(/[#()\r\n]/g, ' ').replace(/\s+/g, ' ').trim();

const nuevos = { es: [], en: [] }, vistos = new Set();
for (const v of (radar.videos || []).slice().sort((a, b) => (b.veces || 0) - (a.veces || 0))) {
  if (!v.canal_id || yaVigilados.has(v.canal_id) || vistos.has(v.canal_id) || v.veces == null || v.subs == null) continue;
  const idioma = v.idioma === 'es' ? 'es' : 'en';
  const entra = (v.subs >= 2000 && v.veces >= 8) || (idioma === 'es' && v.subs >= 1000 && v.veces >= 5);
  if (!entra) continue;
  vistos.add(v.canal_id);
  const veces = v.veces >= 100 ? Math.round(v.veces) : Math.round(v.veces * 10) / 10;
  nuevos[idioma].push(`${v.canal_id}   # ${limpio(v.canal)} (${hoy} · ${veces}× su normal con «${limpio(v.titulo).slice(0, 70)}» · ${v.subs} suscr.)`);
}

for (const idioma of ['es', 'en']) {
  if (!nuevos[idioma].length) continue;
  if (PROBAR) { console.log('entrarían (' + idioma + '):\n  ' + nuevos[idioma].join('\n  ')); continue; }
  const filas = [...leeFilas(ARCH[idioma]), ...nuevos[idioma]].slice(-TOPE);   // los más viejos salen primero
  fs.writeFileSync(ARCH[idioma], CABEZA[idioma] + filas.join('\n') + '\n');
}
const n = nuevos.es.length + nuevos.en.length;
console.log('descubre canales: ' + (n ? n + ' nuevos (' + nuevos.es.length + ' en español, ' + nuevos.en.length + ' en inglés)' : 'ninguno nuevo') + (PROBAR ? ' — sin guardar' : ''));
