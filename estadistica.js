#!/usr/bin/env node
// El motor de estadística de Ultron: probabilidades calculadas con los datos, no adivinadas por la IA.
// Corre en GitHub en cada medición (tarda menos de un segundo) y escribe datos/estadistica.json, que usan el tablero
// (Ideas), el chat de Ultron, el Ultron del día y el radar.
//
//   node estadistica.js            lo calcula y lo guarda
//   node estadistica.js --probar   lo enseña sin guardarlo
//
// Qué calcula:
// 1. En el nicho, para cada tema del banco y del radar: de los Shorts de los rivales que tratan de ese aparato (por sus
//    palabras), cuántos sacaron 3 veces o más lo normal de su canal. La probabilidad sale de un modelo Beta-Binomial con
//    la tasa de todo el nicho como punto de partida (con pocos videos se queda cerca de lo normal del nicho; con muchos,
//    manda lo del tema) y un rango del 80 %. Solo cuentan los videos de 3 días o más (los más nuevos todavía no juntan
//    sus vistas). Además: cuántos salieron en las últimas 2 semanas (impulso) y cuántos canales lo sacaron en 30 días
//    (saturación).
// 2. En tu canal: de tus videos calificados a las 24 horas (a la misma edad), cuántos le ganaron a lo normal, por red.
// Con cada medición entran videos nuevos y las probabilidades se ajustan solas: así aprende Ultron.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AQUI = __dirname, SALIDA = path.join(AQUI, 'datos', 'estadistica.json');
const PROBAR = process.argv.includes('--probar');
const lee = f => { try { return JSON.parse(fs.readFileSync(path.join(AQUI, f), 'utf8')); } catch { return null; } };
const norm = s => ' ' + (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const PEGA = 3, MADURO_D = 3, FUERZA = 6;   // «pegó» = 3× lo normal de su canal; un video cuenta desde sus 3 días; el nicho pesa como 6 videos

// ── Beta: la media y el rango del 80 % (percentiles 10 y 90), con una integración numérica sencilla ──
function lnGamma(z) { const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  z -= 1; let x = c[0]; for (let i = 1; i < g + 2; i++) x += c[i] / (z + i); const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x); }
function betaRango(a, b) {
  const N = 2000, lnB = lnGamma(a) + lnGamma(b) - lnGamma(a + b); let acc = 0, p10 = null, p90 = null; const dx = 1 / N;
  for (let i = 0; i < N; i++) { const x = (i + 0.5) * dx; acc += Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) - lnB) * dx;
    if (p10 == null && acc >= 0.1) p10 = x; if (p90 == null && acc >= 0.9) { p90 = x; break; } }
  return { p: a / (a + b), p10: p10 ?? 0, p90: p90 ?? 1 };
}
const pct = x => Math.round(x * 100);

const rv = lee('datos/rivales.json') || { canales: [], catalogo: [] }, banco = lee('rivales/banco.json') || { temas: [] }, radar = lee('ideas/radar.json') || {};
const ahora = Date.now();
// El archivo de Shorts del nicho: rivales.js solo ve los últimos 30 de cada canal; aquí se van juntando todos los que ha visto
// (con su «veces lo normal» más reciente), para que cada tema junte más videos con el tiempo. Se borran los de más de un año.
const F_ARCHIVO = path.join(AQUI, 'datos', 'shorts_nicho.json');
const archivo = (() => { try { return JSON.parse(fs.readFileSync(F_ARCHIVO, 'utf8')); } catch { return {}; } })();
for (const x of rv.catalogo || []) if (x.o != null) archivo[x.id] = { t: x.t, p: x.p, o: x.o, v: x.v, canal: (rv.canales[x.c] || {}).nombre || '?', idioma: (rv.canales[x.c] || {}).idioma || null };
for (const [id, x] of Object.entries(archivo)) if (ahora - Date.parse(x.p + 'T12:00:00Z') > 365 * 864e5) delete archivo[id];
const videos = Object.entries(archivo).map(([id, x]) => ({ id, ...x, dias: (ahora - Date.parse(x.p + 'T12:00:00Z')) / 864e5, tn: norm(x.t) }));
const maduros = videos.filter(x => x.dias >= MADURO_D);
const hitsNicho = maduros.filter(x => x.o >= PEGA).length, p0 = maduros.length ? (hitsNicho + 1) / (maduros.length + 2) : 0.1;
const a0 = FUERZA * p0, b0 = FUERZA * (1 - p0);

// Las palabras de cada tema: las del banco (con su inglés) o el nombre del aparato sin «el/la/tu…»
const palabrasDe = tema => { const p = norm(String(tema).split(/[:—(]/)[0]).trim().replace(/^(el|la|los|las|tu|tus|un|una)\s+/, ''); return p ? [p] : []; };
const coincide = (v, pals) => pals.some(p => { const q = norm(p); return q.trim().length >= 3 && v.tn.includes(q); });
function deTema(nombre, pals) {
  const todos = videos.filter(v => coincide(v, pals)), mad = todos.filter(v => v.dias >= MADURO_D), h = mad.filter(v => v.o >= PEGA).length;
  const r = betaRango(a0 + h, b0 + mad.length - h);
  return { tema: nombre, palabras: pals, videos: mad.length, pegaron: h, p: pct(r.p), p10: pct(r.p10), p90: pct(r.p90),
    recientes_14d: todos.filter(v => v.dias <= 14).length, canales_30d: new Set(todos.filter(v => v.dias <= 30).map(v => v.canal)).size,
    seguro: mad.length >= 30 && r.p90 - r.p10 <= 0.25 ? 'bastante seguro' : mad.length >= 10 ? 'medio' : 'por probar',
    ejemplos: todos.sort((a, b) => b.o - a.o).slice(0, 3).map(v => ({ canal: v.canal, titulo: String(v.t).replace(/(^|\s)#\S+/g, '').trim().slice(0, 90), veces: v.o, vistas: v.v, id: v.id })) };
}
const temas = [];
for (const t of banco.temas || []) temas.push({ n: t.n, origen: 'banco', estado: t.estado || 'propuesto', ...deTema(t.tema, [...new Set([...(t.palabras || []), ...palabrasDe(t.tema)])]) });
for (const t of radar.temas || []) if (!t.en_banco && !temas.some(x => norm(x.tema) === norm(t.aparato))) temas.push({ n: null, origen: 'radar', ...deTema(t.aparato, palabrasDe(t.aparato)) });
temas.sort((a, b) => b.p10 - a.p10 || b.p - a.p);

// ── Tu canal: videos calificados a las 24 horas (a la misma edad) ──
let canal = null, ev = null;
try {
  ev = JSON.parse(execFileSync(process.execPath, [path.join(AQUI, 'tablero.js'), '--evaluacion'], { cwd: AQUI, maxBuffer: 32 * 1024 * 1024 }).toString('utf8'));
  const porRed = {};
  for (const v of ev.videos) for (const [r, x] of Object.entries(v.redes || {})) if (x.estado === 'evaluado') (porRed[r] ||= []).push({ video: v.nombre, veces: x.veces, edad: x.edad });
  canal = { redes: Object.fromEntries(Object.entries(porRed).map(([r, l]) => { const g = l.filter(x => x.veces >= 1).length, rr = betaRango(1 + g, 1 + l.length - g);
    return [r, { calificados: l.length, ganaron: g, p: pct(rr.p), p10: pct(rr.p10), p90: pct(rr.p90), seguro: l.length >= 10 ? 'medio' : 'por probar' }]; })),
    pendientes: ev.videos.filter(v => v.total && v.total.estado === 'pendiente').length, videos: ev.videos.length };
} catch (e) { canal = { error: String(e.message).slice(0, 120) }; }

// ── 3. ¿Cuál video tiene más probabilidad de pegar? (9-dic-2026, lo pidió el usuario: «los números deberían ser cuál video
//    tiene más probabilidades de ser viral») Junta dos cosas que ya se miden:
//    a) Tu canal: de tus videos con el filtro de temas (versión 2, 10-dic-2026), cuántos le ganaron a lo normal a los 3 días, según lo que dijo el
//       filtro (pasa, a medias, no). Beta(1,1). «Otra pieza» (un rival ya la sacó) cuenta como «no»: así salió la regla F.
//    b) El nicho: si los Shorts de los rivales de ese aparato pegan más o menos que el nicho (la probabilidad de arriba, que con
//       pocos videos se queda en lo normal y no mueve nada), como un multiplicador de las posibilidades (momios).
//    Con la misma probabilidad, primero el que tiene menos respuestas a medias, luego el que tiene trampa o dinero, luego el viral más fuerte que lo apoya
//    («N×» de su «Por qué») y luego el que le interesa a Facebook (tu red más grande). Los que no tienen filtro van al final.
const { resultadoFiltro, pegoA3Dias } = require('./filtro.js');
let viral = null;
try {
  const casos = (ev ? ev.videos : []).filter(v => v.filtro).map(v => ({ veredicto: v.filtro === 'otra_pieza' ? 'no' : v.filtro,
    pego: (pegoA3Dias(Object.values(v.redes || {})) || {}).pego })).filter(c => c.pego != null);
  const porFiltro = Object.fromEntries(['pasa', 'medias', 'no'].map(k => { const l = casos.filter(c => c.veredicto === k), g = l.filter(c => c.pego).length;
    const r = betaRango(1 + g, 1 + l.length - g); return [k, { videos: l.length, pegaron: g, p: r.p, p10: r.p10, p90: r.p90 }]; }));
  const momios = p => p / (1 - p), deMomios = o => o / (1 + o);
  const vecesDe = s => Math.max(0, ...[...String(s || '').matchAll(/(\d[\d.,]*)\s*×/g)].map(m => Number(m[1].replace(/,(?=\d{3})/g, '').replace(',', '.')) || 0));
  const lista = (banco.temas || []).filter(t => !['hecho', 'descartado'].includes(t.estado)).map(t => {
    const f = resultadoFiltro(t.filtro), nicho = temas.find(x => x.n === t.n);
    const multi = nicho ? momios(nicho.p / 100) / momios(p0) : 1;
    const base = f ? porFiltro[f.veredicto === 'otra_pieza' ? 'no' : f.veredicto] : null;
    const prob = base ? deMomios(momios(base.p) * multi) : null;
    return { n: t.n, tema: t.tema, p: prob == null ? null : pct(prob), veredicto: f ? f.veredicto : null, medias: f ? f.medias.length : null, fuerte: f ? f.fuerte : false,
      nicho_multiplica: Math.round(multi * 100) / 100, veces_apoyo: vecesDe(t.numero) || null, facebook: f ? f.facebook : null };
  });
  lista.sort((a, b) => (b.p ?? -1) - (a.p ?? -1) || (a.medias ?? 9) - (b.medias ?? 9) || ((b.fuerte === true) - (a.fuerte === true)) || (b.veces_apoyo || 0) - (a.veces_apoyo || 0) ||
    ((b.facebook === 'si') - (a.facebook === 'si')) || a.n - b.n);
  lista.forEach((x, i) => { x.puesto = i + 1; });
  viral = { metodo: 'Tu canal según el filtro (a los 3 días, contra lo normal) por lo que pegan los rivales con ese aparato; empates: menos respuestas a medias, trampa o dinero, viral más fuerte que lo apoya, Facebook.',
    por_filtro: Object.fromEntries(Object.entries(porFiltro).map(([k, x]) => [k, { videos: x.videos, pegaron: x.pegaron, p: pct(x.p), p10: pct(x.p10), p90: pct(x.p90) }])),
    seguro: casos.length >= 20 ? 'medio' : 'por probar', temas: lista };
} catch (e) { viral = { error: String(e.message).slice(0, 120) }; }

const salida = { calculado: new Date(ahora).toISOString(), con_rivales_de: rv.leido || null,
  metodo: 'Beta-Binomial: «pegó» = ' + PEGA + '× o más lo normal de su canal; solo Shorts de ' + MADURO_D + ' días o más; el nicho pesa como ' + FUERZA + ' videos; rango del 80 %.',
  nicho: { videos: maduros.length, pegaron: hitsNicho, p: pct(p0), canales: (rv.canales || []).length }, temas, canal, viral };
if (PROBAR) { console.log(JSON.stringify({ ...salida, temas: temas.map(({ ejemplos, palabras, ...t }) => t) }, null, 1)); process.exit(0); }
fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 1) + '\n');
fs.writeFileSync(F_ARCHIVO, JSON.stringify(archivo) + '\n');
console.log('estadística: nicho ' + pct(p0) + ' % de ' + maduros.length + ' Shorts; ' + temas.length + ' temas; mejor: ' + (temas[0] ? temas[0].tema + ' ' + temas[0].p + ' % (' + temas[0].p10 + '–' + temas[0].p90 + ', de ' + temas[0].videos + ')' : '—'));
