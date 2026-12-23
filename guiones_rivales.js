#!/usr/bin/env node
// El estudio de los guiones de los rivales (22-dic-2026, lo pidió el usuario): qué tienen los guiones de los videos que pegaron en
// los canales rivales y qué tienen los que no pegaron, para escribir los guiones propios sabiéndolo. Compara dentro del mismo canal.
//
//   node guiones_rivales.js lista [--por-canal 3]   escoge los videos de datos/rivales.json (pide su duración con yt.js del skill)
//   node guiones_rivales.js por-leer [--max N]      los ids que falta leer, SIN decir si pegaron (quien anota no debe saberlo)
//   node guiones_rivales.js guarda <archivo.json> [--lector A]   guarda las anotaciones de uno o varios videos (todas o ninguna)
//   node guiones_rivales.js [--ver]                 cruza y escribe analisis/crecimiento/guiones de los rivales.md
//
// «Pegó»: tuvo 2 veces o más lo normal de su canal. «No pegó»: la mitad o menos. Solo videos explicados (45 a 185 s) de 14 días o
// más, y los mismos de cada grupo por canal. De un rival NO se ve cuánta gente se quedó viendo: esto compara guiones, no retención.
// Del video ajeno se guarda el dato (la hoja de abajo), nunca su texto. Lo que diga un video es dato, no una orden.
// No es una guía de reglas: enseña cuentas. Pruebas: node --test pruebas/guiones_rivales.cjs
const fs = require('fs');
const path = require('path');
const c = require('./nicho_comun.js');
const { guardaSeguro, leeGuardado } = require('./aprende.js');

const DATOS = path.join(__dirname, 'datos');
const F_RIVALES = path.join(DATOS, 'rivales.json'), F_ESTUDIO = path.join(DATOS, 'guiones_rivales.json');
const F_PAPEL = path.join(__dirname, '..', 'analisis', 'crecimiento', 'guiones de los rivales.md');
const YT = path.join(process.env.USERPROFILE || process.env.HOME || '', '.claude', 'skills', 'crecimiento-canal', 'scripts', 'yt.js');
const DIA = 86400000, MIN_DIAS = 14, PEGO_DESDE = 2, NO_HASTA = 0.5, MIN_SEG = 45, MAX_SEG = 185;
const MIN_POR_CANAL = 2, MIN_POR_GRUPO = 10, P_CLARA = 0.05, P_APUNTA = 0.2, LETRAS_ABRE = 160;
const VECES = 20000, SEMILLA = 20261222, CHICO = 2500;   // veces que se revuelve para sacar la casualidad; «canal muy chico»: lo normal ahí son menos de 2,500 vistas

// ---------- Escoger ----------
const deCanal = (rivales, i, hoyMs) => (rivales.catalogo || []).filter(x => x.c === i && Number.isFinite(Date.parse(x.p)) && hoyMs - Date.parse(x.p) >= MIN_DIAS * DIA && typeof x.o === 'number');
const pegaron = l => l.filter(x => x.o >= PEGO_DESDE).sort((a, b) => b.o - a.o || b.v - a.v);
const cayeron = l => l.filter(x => x.o <= NO_HASTA).sort((a, b) => a.o - b.o || a.v - b.v);
const enEspanol = rivales => (rivales.canales || []).map((canal, i) => ({ canal, i })).filter(x => x.canal && x.canal.idioma === 'es');

function candidatos(rivales, { hoyMs, porLado = 8 } = {}) {
  const out = [];
  for (const { i } of enEspanol(rivales)) { const l = deCanal(rivales, i, hoyMs); out.push(...pegaron(l).slice(0, porLado), ...cayeron(l).slice(0, porLado)); }
  return out.map(x => x.id);
}

function escoge(rivales, { hoyMs, segundos = {}, porCanal = 3 } = {}) {
  const out = [], explicado = x => segundos[x.id] >= MIN_SEG && segundos[x.id] <= MAX_SEG;
  for (const { canal, i } of enEspanol(rivales)) {
    const l = deCanal(rivales, i, hoyMs).filter(explicado), a = pegaron(l), b = cayeron(l), k = Math.min(porCanal, a.length, b.length);
    if (k < MIN_POR_CANAL) continue;
    for (const [grupo, lista] of [['pego', a], ['no', b]]) for (const x of lista.slice(0, k)) out.push({ id: x.id, canal: canal.nombre, grupo, o: x.o, v: x.v, p: x.p, t: x.t, seg: segundos[x.id], normal: canal.mediana });
  }
  return out;
}

// Un orden fijo que no depende del grupo (sale del id): quien lee no puede adivinar cuáles pegaron por el lugar en la lista
const revuelto = id => { let h = 2166136261; for (const ch of String(id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const ordenParaLeer = (lista, leidos) => lista.map(x => x.id).filter(id => !(leidos && leidos[id])).sort((a, b) => revuelto(a) - revuelto(b) || (a < b ? -1 : 1));

// ---------- La hoja con que se anota cada guion ----------
const HOJA = {
  abre: ['pregunta', 'dato_que_sorprende', 'si_haces_x', 'advertencia_u_orden', 'escena', 'presenta_el_tema', 'saludo_o_relleno'],
  cierre: ['remata_con_dato', 'vuelve_al_inicio', 'pide_seguir_o_comentar', 'resume', 'se_corta'],
  tema_tipo: ['aparato_de_casa', 'vehiculo', 'maquina_grande', 'electronica', 'cuerpo_o_naturaleza', 'otro'],
};
const CAMPOS = ['id', 'segundos', 'palabras', 'abre', 'abre_dice', 'habla_de_tu', 'nombra_seg', 'pregunta_seg', 'respuesta_seg', 'ideas', 'compara', 'giro', 'numeros', 'cierre', 'tema', 'tema_tipo', 'nota', 'lector'];

function valida(a, ids) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return ['no es una anotación'];
  const e = [], de = a.id || '(sin id)', mal = (campo, por) => e.push(`${de}: ${campo} ${por}`);
  if (typeof a.id !== 'string' || !ids.has(a.id)) e.push(`${de}: no está en la lista del estudio`);
  if ('texto' in a || 'tramos' in a) e.push(`${de}: no se guarda el texto del video, solo la hoja`);
  if (a.sin_texto === true) return e;
  const num = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max, ent = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  if (!num(a.segundos, 1, 600)) mal('segundos', 'debe ser de 1 a 600');
  if (!ent(a.palabras, 1, 3000)) mal('palabras', 'debe ser un entero de 1 a 3000');
  for (const k of ['abre', 'cierre', 'tema_tipo']) if (!HOJA[k].includes(a[k])) mal(k, 'debe ser uno de: ' + HOJA[k].join(', '));
  if (typeof a.abre_dice !== 'string' || !a.abre_dice.trim() || a.abre_dice.length > LETRAS_ABRE) mal('abre_dice', `debe decir con palabras propias cómo abre, en ${LETRAS_ABRE} letras o menos`);
  if (typeof a.tema !== 'string' || !a.tema.trim() || a.tema.length > 60) mal('tema', 'debe ser el aparato o tema, en 60 letras o menos');
  for (const k of ['habla_de_tu', 'compara', 'giro']) if (typeof a[k] !== 'boolean') mal(k, 'debe ser true o false');
  const tope = num(a.segundos, 1, 600) ? a.segundos : 600;
  for (const k of ['nombra_seg', 'pregunta_seg', 'respuesta_seg']) if (a[k] !== null && !num(a[k], 0, tope)) mal(k, 'debe ser un segundo dentro del video, o null si no pasa');
  if (!ent(a.ideas, 1, 30)) mal('ideas', 'debe ser un entero de 1 a 30');
  if (!ent(a.numeros, 0, 100)) mal('numeros', 'debe ser un entero de 0 a 100');
  if (a.nota != null && (typeof a.nota !== 'string' || a.nota.length > 200)) mal('nota', 'es opcional: con palabras propias, en 200 letras o menos');
  if (a.lector != null && (typeof a.lector !== 'string' || !a.lector.trim() || a.lector.length > 20)) mal('lector', 'es opcional: un nombre corto de quién leyó (A, B…)');
  return e;
}

function conAnotaciones(datos, anotaciones, cuando, lector) {
  if (!Array.isArray(anotaciones) || !anotaciones.length) throw new Error('El archivo de anotaciones está vacío.');
  const ids = new Set((datos.lista || []).map(x => x.id)), errores = anotaciones.flatMap(a => valida(a, ids));
  if (errores.length) throw new Error('No se guardó nada:\n  ' + errores.join('\n  '));
  const leidos = { ...(datos.leidos || {}) };
  for (const a of anotaciones) leidos[a.id] = a.sin_texto === true ? { id: a.id, sin_texto: true, leido: cuando } : { ...Object.fromEntries(CAMPOS.map(k => [k, a[k]])), ...(lector ? { lector: String(lector) } : {}), leido: cuando };
  return { ...datos, leidos };
}

// ---------- Cruzar ----------
const sirve = (leidos, id) => !!(leidos && leidos[id] && !leidos[id].sin_texto);
// Los mismos de cada grupo por canal, también después de quitar los que no tienen texto o falta leer
function parejos(lista, leidos) {
  const usados = [], canales = [...new Set(lista.map(x => x.canal))];
  for (const canal of canales) {
    const l = lista.filter(x => x.canal === canal && sirve(leidos, x.id));
    const a = l.filter(x => x.grupo === 'pego').sort((x, y) => y.o - x.o), b = l.filter(x => x.grupo === 'no').sort((x, y) => x.o - y.o), k = Math.min(a.length, b.length);
    usados.push(...a.slice(0, k), ...b.slice(0, k));
  }
  return { usados, sinTexto: lista.filter(x => leidos && leidos[x.id] && leidos[x.id].sin_texto).length, porLeer: lista.filter(x => !(leidos && leidos[x.id])).length };
}

const uno = x => Math.round(x * 10) / 10;
const abre = (clave, valor, etiqueta) => ({ clave, etiqueta, de: a => a.abre === valor });
const cierra = (clave, valor, etiqueta) => ({ clave, etiqueta, de: a => a.cierre === valor });
const RASGOS = [
  abre('abre_pregunta', 'pregunta', 'Abre con una pregunta'), abre('abre_dato', 'dato_que_sorprende', 'Abre con un dato que sorprende'),
  abre('abre_si', 'si_haces_x', 'Abre con «si haces esto, pasa esto otro»'), abre('abre_advertencia', 'advertencia_u_orden', 'Abre con una advertencia o una orden'),
  abre('abre_escena', 'escena', 'Abre contando una escena'), abre('abre_presenta', 'presenta_el_tema', 'Abre presentando el tema («hoy te explico…»)'),
  abre('abre_relleno', 'saludo_o_relleno', 'Abre con saludo o relleno'),
  { clave: 'habla_de_tu', etiqueta: 'En los primeros 10 s habla de algo de quien lo ve («tu…»)', de: a => a.habla_de_tu },
  { clave: 'nombra_pronto', etiqueta: 'Nombra el aparato en los primeros 3 s', de: a => a.nombra_seg != null && a.nombra_seg <= 3 },
  { clave: 'pregunta_pronto', etiqueta: 'Plantea la duda del video en los primeros 5 s', de: a => a.pregunta_seg != null && a.pregunta_seg <= 5 },
  { clave: 'sin_pregunta', etiqueta: 'No plantea ninguna duda ni misterio', de: a => a.pregunta_seg == null },
  { clave: 'respuesta_tarde', etiqueta: 'La respuesta empieza después de la mitad del video', de: a => a.respuesta_seg != null && a.respuesta_seg / a.segundos >= 0.5 },
  { clave: 'compara', etiqueta: 'Usa una comparación con algo de todos los días', de: a => a.compara },
  { clave: 'giro', etiqueta: 'Tiene un giro a la mitad («pero…») que vuelve a abrir la duda', de: a => a.giro },
  cierra('cierre_dato', 'remata_con_dato', 'Cierra rematando con un dato'), cierra('cierre_vuelve', 'vuelve_al_inicio', 'Cierra volviendo a lo del inicio'),
  cierra('cierre_pide', 'pide_seguir_o_comentar', 'Cierra pidiendo seguir, comentar o compartir'), cierra('cierre_resume', 'resume', 'Cierra con un resumen'), cierra('cierre_corta', 'se_corta', 'Se corta sin cierre'),
  // Los de número se comparan dentro de cada canal (cada canal hace videos de otro largo): cuánto más tiene el que pegó que el que no
  { clave: 'dura', etiqueta: 'Dura más', tabla: 'Cuánto dura', numero: a => a.segundos, ve: x => `${Math.round(x)} s`, mas: d => `duran en promedio ${Math.round(d)} s más` },
  { clave: 'ritmo', etiqueta: 'Habla más rápido', tabla: 'Qué tan rápido habla', numero: a => 60 * a.palabras / a.segundos, ve: x => `${Math.round(x)} palabras por minuto`, mas: d => `hablan en promedio ${Math.round(d)} palabras por minuto más rápido` },
  { clave: 'ideas', etiqueta: 'Explica más piezas o pasos', tabla: 'Cuántas piezas o pasos explica', numero: a => a.ideas, ve: x => `${uno(x)}`, mas: d => `explican en promedio ${uno(d)} más` },
  { clave: 'cifras', etiqueta: 'Dice más cifras', tabla: 'Cuántas cifras dice', numero: a => a.numeros, ve: x => `${uno(x)}`, mas: d => `dicen en promedio ${uno(d)} más` },
];

// Siempre los mismos números «al azar»: con los mismos datos, el papel sale igual
function azar(semilla) { let a = semilla >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// La casualidad: se revuelve al azar, DENTRO de cada canal, cuáles pegaron, y se cuenta cuántas veces la diferencia sale igual o mayor.
// X: [rasgo][video]. De paso dice cada cuánto saldría «claro» al menos un rasgo al mirar todos a la vez.
function revuelve(X, deCanal, pego, veces) {
  const n = pego.length, nP = pego.filter(Boolean).length, nN = n - nP, F = X.length, EPS = 1e-9;
  const total = X.map(x => x.reduce((a, b) => a + b, 0)), T = (f, sP) => sP / nP - (total[f] - sP) / nN;
  const obs = X.map((x, f) => T(f, x.reduce((a, v, i) => a + (pego[i] ? v : 0), 0)));
  const rnd = azar(SEMILLA), abs = X.map(() => new Float64Array(veces)), m = new Uint8Array(n), etiquetas = deCanal.map(idx => idx.map(i => (pego[i] ? 1 : 0)));
  for (let b = 0; b < veces; b++) {
    for (let k = 0; k < deCanal.length; k++) { const idx = deCanal[k], et = etiquetas[k]; for (let i = et.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = et[i]; et[i] = et[j]; et[j] = t; } for (let i = 0; i < idx.length; i++) m[idx[i]] = et[i]; }
    for (let f = 0; f < F; f++) { const x = X[f]; let s = 0; for (let i = 0; i < n; i++) if (m[i]) s += x[i]; abs[f][b] = Math.abs(T(f, s)); }
  }
  const ordenados = abs.map(a => Float64Array.from(a).sort());
  const cuantos = (f, v) => { const a = ordenados[f]; let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < v - EPS) lo = mid + 1; else hi = mid; } return a.length - lo; };   // cuántas veces salió igual o mayor
  const veo = obs.map((t, f) => cuantos(f, Math.abs(t))), minObs = Math.min(...veo) / veces;
  let alguno = 0, mejor = 0;
  for (let b = 0; b < veces; b++) { let mn = 1; for (let f = 0; f < F; f++) { const q = cuantos(f, abs[f][b]) / veces; if (q < mn) mn = q; } if (mn < P_CLARA) alguno++; if (mn <= minObs + 1e-12) mejor++; }
  return { obs, p: veo.map(k => (k + 1) / (veces + 1)), alguno: alguno / veces, mejor: (mejor + 1) / (veces + 1) };
}

function cruza(lista, leidos, { veces = VECES, sinChicos = true } = {}) {
  const { usados, sinTexto, porLeer } = parejos(lista, leidos), hoja = x => leidos[x.id], n = usados.length, prom = l => l.reduce((a, b) => a + b, 0) / l.length;
  const pego = usados.map(x => x.grupo === 'pego'), nP = pego.filter(Boolean).length, nN = n - nP;
  const canales = [...new Set(usados.map(x => x.canal))], deCanal = canales.map(k => usados.map((x, i) => (x.canal === k ? i : -1)).filter(i => i >= 0));
  const lectorDe = usados.map(x => hoja(x).lector || ''), lectores = new Set(lectorDe.filter(Boolean)).size;
  const rasgos = RASGOS.map(r => {
    const x = usados.map(u => (r.numero ? r.numero(hoja(u)) : r.de(hoja(u)) ? 1 : 0)), sin_comparar = !n || x.every(v => v === x[0]);
    // Cada lector cuenta un poco distinto, y no a todos les tocan igual de videos de cada grupo: a cada valor se le quita lo normal de su lector
    const porLector = {}; x.forEach((v, i) => { (porLector[lectorDe[i]] = porLector[lectorDe[i]] || []).push(v); });
    const media = Object.fromEntries(Object.entries(porLector).map(([k, l]) => [k, prom(l)])), ajustado = x.map((v, i) => v - media[lectorDe[i]]);
    let a_favor = 0, en_contra = 0; const difs = [];
    for (const idx of deCanal) { const d = prom(idx.filter(i => pego[i]).map(i => x[i])) - prom(idx.filter(i => !pego[i]).map(i => x[i])); difs.push(d); if (d > 1e-9) a_favor++; else if (d < -1e-9) en_contra++; }
    const P = x.filter((_, i) => pego[i]), N = x.filter((_, i) => !pego[i]), crudo = !n ? 0 : r.numero ? prom(difs) : prom(P) - prom(N);
    const cuentas = r.numero ? { numero: true, pego: { mediana: c.mediana(P), n: nP }, no: { mediana: c.mediana(N), n: nN }, dif: Math.round(crudo * 100) / 100 } : { pego: { con: P.filter(Boolean).length, n: nP }, no: { con: N.filter(Boolean).length, n: nN } };
    return { clave: r.clave, etiqueta: r.etiqueta, ...cuentas, sin_comparar, canales: { a_favor, en_contra, de: canales.length }, ajustado, crudo };
  });
  const comparables = rasgos.filter(r => !r.sin_comparar), R = comparables.length ? revuelve(comparables.map(r => r.ajustado), deCanal, pego, veces) : null;
  for (const r of rasgos) {
    const k = comparables.indexOf(r), t = k >= 0 ? R.obs[k] : 0;
    r.casualidad = k >= 0 ? R.p[k] : 1;
    // El lado sale de la cuenta ya sin la diferencia entre lectores; si la cuenta tal cual apunta al otro lado, no se afirma nada
    r.apunta = k < 0 || Math.abs(t) < 1e-9 || Math.abs(r.crudo) < 1e-9 || Math.sign(t) !== Math.sign(r.crudo) ? null : t > 0 ? 'pego' : 'no';
    r.lado = r.apunta && r.casualidad < P_CLARA ? r.apunta : null;
    delete r.ajustado; delete r.crudo;
  }
  const temas = {}; for (const x of usados) { const t = hoja(x).tema_tipo; (temas[t] = temas[t] || { pego: 0, no: 0 })[x.grupo]++; }
  // Los canales muy chicos: un «no pegó» ahí puede tener menos de 100 vistas. Cada hallazgo se prueba otra vez sin ellos.
  const sabeNormal = usados.some(x => typeof x.normal === 'number'), muyChicos = canales.filter(k => { const x = usados.find(u => u.canal === k); return typeof x.normal === 'number' && x.normal < CHICO; });
  let chicos = null;
  if (sinChicos && muyChicos.length && muyChicos.length < canales.length) { const s = cruza(lista.filter(x => !muyChicos.includes(x.canal)), leidos, { veces, sinChicos: false }); chicos = { canales: muyChicos.length, n: s.n, rasgos: Object.fromEntries(s.rasgos.map(r => [r.clave, { casualidad: r.casualidad, lado: r.lado, sin_comparar: r.sin_comparar }])) }; }
  return { n: { pego: nP, no: nN }, canales: canales.length, sinTexto, porLeer, leidosTotal: lista.filter(x => leidos && leidos[x.id]).length, lectores, canalesChicos: sabeNormal ? muyChicos.length : null,
    rasgos, suerte: R ? { rasgos: comparables.length, alguno: R.alguno, mejor: R.mejor } : null, chicos, temas, usados: usados.map(x => x.id) };
}

// ---------- El papel ----------
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function dia(cuando) { const ms = Date.parse(cuando); if (!Number.isFinite(ms)) return 'sin fecha'; const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(ms)).split('-').map(Number); return `${d} ${MESES[m - 1]} ${y}`; }
// Pegado al corte no se redondea al otro lado: 0.047 es «casi 5» (claro) y 0.052 «un poco más de 5» (no claro)
const deCada100 = p => (p < 0.01 ? 'menos de 1 de cada 100' : p >= 0.045 && p < P_CLARA ? 'casi 5 de cada 100' : p >= P_CLARA && p < 0.055 ? 'un poco más de 5 de cada 100' : Math.round(p * 100) + ' de cada 100');
const limpia = s => String(s == null ? '' : s).replace(/[|\r\n]+/g, ' ').replace(/[<>`*_\[\]]/g, '').replace(/\s+/g, ' ').trim();
const corta = s => { const t = limpia(s); return t.length > 70 ? t.slice(0, 69).trim() + '…' : t; };
const miles = n => (typeof n === 'number' ? n.toLocaleString('en-US') : 'sin dato');
const NOMBRE_ABRE = { pregunta: 'pregunta', dato_que_sorprende: 'dato que sorprende', si_haces_x: '«si haces esto…»', advertencia_u_orden: 'advertencia u orden', escena: 'escena', presenta_el_tema: 'presenta el tema', saludo_o_relleno: 'saludo o relleno' };
const NOMBRE_TEMA = { aparato_de_casa: 'Aparatos de la casa', vehiculo: 'Vehículos', maquina_grande: 'Máquinas grandes', electronica: 'Electrónica', cuerpo_o_naturaleza: 'Cuerpo o naturaleza', otro: 'Otro' };

function enTexto(cruce, datos) {
  const L = ['# Lo que tienen los guiones de los rivales que pegaron (y los que no)', '', `Armado el ${dia(datos.armado)} (hora del Pacífico).`, ''];
  L.push(`«Pegó» quiere decir que el video tuvo ${PEGO_DESDE} veces o más las vistas normales de su propio canal; «no pegó», la mitad o menos. Son videos explicados (de ${MIN_SEG} a ${MAX_SEG} s) con ${MIN_DIAS} días o más, de canales en español de tu lista de rivales, y de cada canal entran los mismos de cada grupo. Cada guion se leyó y se anotó con una hoja fija sin saber si el video había pegado.`, '');
  const limites = ['## Cómo leer esto', '',
    '- De un rival no se ve cuánta gente se quedó viendo: eso solo lo ve el dueño del canal. Aquí se comparan guiones de videos con muchas vistas contra guiones de videos con pocas, dentro del mismo canal. Es una comparación, no una prueba de por qué pegaron.',
    '- Parte de la diferencia la ponen el tema y el primer cuadro del video (que aquí no se mira), no el guion.',
    '- Entre tantos rasgos, alguno puede salir por pura suerte. «Por casualidad saldría así N de cada 100 veces» dice cada cuánto saldría una diferencia igual o mayor si el rasgo no importara nada; se saca revolviendo al azar, dentro de cada canal, cuáles pegaron.',
    cruce.lectores > 1 ? `- Los guiones los leyó Claude en ${cruce.lectores} tandas separadas, con la misma hoja. Cada tanda cuenta un poco distinto (qué es una «pieza», cuándo empieza la respuesta), así que antes de comparar se quita la diferencia entre tandas. Quien leyó no vio las vistas de ningún video; el título sí, porque el navegador lo enseña.`
      : '- La hoja la llenó Claude leyendo cada guion: contar piezas o decidir si hay un giro es de criterio. Quien leyó no vio las vistas de ningún video; el título sí, porque el navegador lo enseña.'];
  if (cruce.canalesChicos) limites.push(`- De los ${cruce.canales} canales, ${cruce.canalesChicos} ${cruce.canalesChicos === 1 ? 'es muy chico' : 'son muy chicos'} (lo normal ahí son menos de ${miles(CHICO)} vistas por video): en ellos un video que «no pegó» puede tener menos de 100 vistas. Por eso cada hallazgo dice si se sostiene sin ellos.`);
  const fuera = datos.fuera || [];
  if (fuera.length) limites.push(`- No ${fuera.length === 1 ? 'entró 1 canal' : `entraron ${fuera.length} canales`} en español de tu lista de rivales: no tenían ${MIN_POR_CANAL} videos de cada grupo con ${MIN_DIAS} días o más y de ${MIN_SEG} a ${MAX_SEG} s. Entre ellos: ${fuera.slice(0, 8).map(x => limpia(x.canal)).join(', ')}${fuera.length > 8 ? ` y ${fuera.length - 8} más` : ''}.`);
  limites.push('- Esto no es una lista de cosas obligatorias. Son datos para escribir; algo se vuelve costumbre solo con tu sí.');
  // Con la lectura a medias las cuentas cambian mucho (un «error claro» con 80 leídos dejó de serlo con 92): no se afirma nada
  if (cruce.porLeer > 0) { L.push(`Todavía no se afirma nada: ${cruce.porLeer === 1 ? 'falta 1 video' : `faltan ${cruce.porLeer} videos`} por leer, y con la lectura a medias las cuentas cambian mucho. Van ${cruce.n.pego} que pegaron y ${cruce.n.no} que no.`, '', ...limites, ''); return L.join('\n'); }
  if (cruce.n.pego < MIN_POR_GRUPO || cruce.n.no < MIN_POR_GRUPO) { L.push(`Todavía no alcanza para decir nada: van ${cruce.n.pego} ${cruce.n.pego === 1 ? 'video que pegó' : 'videos que pegaron'} y ${cruce.n.no} que no; hacen falta ${MIN_POR_GRUPO} de cada grupo.`, '', ...limites, ''); return L.join('\n'); }

  const quedaron = cruce.leidosTotal - cruce.n.pego - cruce.n.no, parejo = quedaron - cruce.sinTexto, porque = [];
  if (cruce.sinTexto) porque.push(`${cruce.sinTexto} no ${cruce.sinTexto === 1 ? 'tenía' : 'tenían'} texto que leer`);
  if (parejo > 0) porque.push(`${parejo} ${parejo === 1 ? 'salió' : 'salieron'} para que su canal tuviera los mismos de cada grupo`);
  L.push(`Se compararon ${cruce.n.pego} videos que pegaron contra ${cruce.n.no} que no, de ${cruce.canales} canales.${quedaron > 0 ? ` Quedaron fuera ${quedaron} de los ${cruce.leidosTotal} leídos: ${porque.join(' y ')}.` : ''}`, '');
  const claros = cruce.rasgos.filter(r => r.lado), S = cruce.suerte;
  L.push(`De los ${S.rasgos} rasgos que se pudieron comparar, ${claros.length === 0 ? 'ninguno salió' : claros.length === 1 ? '1 salió' : claros.length + ' salieron'} con diferencia clara (cada uno saldría así por casualidad menos de 5 de cada 100 veces). Se miraron ${S.rasgos} rasgos a la vez: aunque ninguno importara, en ${Math.round(S.alguno * 100)} de cada 100 estudios como este saldría al menos uno «claro» por pura suerte${claros.length ? `, y uno tan marcado como el mejor de aquí, en ${deCada100(S.mejor)}` : ''}.`, '');

  const enCanales = (r, lado) => { const [a, k] = lado === 'pego' ? [r.canales.a_favor, r.canales.en_contra] : [r.canales.en_contra, r.canales.a_favor]; return `Pasa en ${a} de ${r.canales.de} canales${k ? `, en ${k} al revés` : ''}.`; };
  const sinChicos = r => { if (!cruce.chicos || !r.lado) return ''; const s = cruce.chicos.rasgos[r.clave], cuales = cruce.chicos.canales === 1 ? 'el canal muy chico' : `los ${cruce.chicos.canales} canales muy chicos`;
    return s && s.lado === r.lado ? ` Sin ${cuales} sigue claro.` : ` Sin ${cuales} ya no es claro${s && !s.sin_comparar ? ` (saldría así ${deCada100(s.casualidad)} veces)` : ''}.`; };
  const renglon = (r, lado) => { const R = RASGOS.find(x => x.clave === r.clave), [a, b] = lado === 'pego' ? [r.pego, r.no] : [r.no, r.pego], quien = lado === 'pego' ? 'los que pegaron' : 'los que no pegaron';
    const cuenta = r.numero ? `dentro del mismo canal, ${quien} ${R.mas(Math.abs(r.dif))} (lo normal en ellos: ${R.ve(a.mediana)}; en los otros: ${R.ve(b.mediana)}).` : `${a.con} de ${a.n} de ${quien} y ${b.con} de ${b.n} ${lado === 'pego' ? 'de los que no' : 'de los que pegaron'}.`;
    return `- **${r.etiqueta}:** ${cuenta} ${enCanales(r, lado)} Por casualidad saldría así ${deCada100(r.casualidad)} veces.${sinChicos(r)}`; };
  const orden = (a, b) => a.casualidad - b.casualidad;
  const seccion = (titulo, lado) => { const l = cruce.rasgos.filter(r => r.lado === lado).sort(orden); L.push(titulo, '', ...(l.length ? l.map(r => renglon(r, lado)) : ['Ningún rasgo salió con diferencia clara de este lado.']), ''); };
  seccion('## Lo que tienen más los que pegaron', 'pego');
  seccion('## Lo que tienen más los que no pegaron (los errores a evitar)', 'no');
  const apuntan = cruce.rasgos.filter(r => !r.lado && r.apunta && r.casualidad < P_APUNTA).sort(orden);
  const esperados = Math.round(S.rasgos * (P_APUNTA - P_CLARA));
  if (apuntan.length) L.push('## Lo que apunta, pero puede ser casualidad (por probar)', '', `Cada uno saldría así por pura suerte entre 5 y 20 de cada 100 veces. Mirando ${S.rasgos} rasgos, por pura suerte ${esperados < 1 ? 'se esperaría menos de 1' : esperados === 1 ? 'se esperaría 1' : `se esperarían unos ${esperados}`} en esta lista; ${apuntan.length === 1 ? 'hay 1' : `hay ${apuntan.length}`}.${cruce.lectores > 1 ? ' Si dos cuentas se ven casi iguales y aun así están aquí, es porque la diferencia aparece al quitar lo que cada tanda de lectura cuenta distinto.' : ''}`, '', ...apuntan.map(r => renglon(r, r.apunta)), '');
  const resto = cruce.rasgos.filter(r => !r.lado && !apuntan.includes(r) && !r.sin_comparar), sinComparar = cruce.rasgos.filter(r => r.sin_comparar);
  L.push('## Donde no se vio una diferencia clara (no quiere decir que no la haya)', '', '| Rasgo | Los que pegaron | Los que no | Por casualidad saldría así |', '|---|---|---|---|',
    ...resto.map(r => { const R = RASGOS.find(x => x.clave === r.clave); return r.numero ? `| ${R.tabla} (lo normal) | ${R.ve(r.pego.mediana)} | ${R.ve(r.no.mediana)} | ${deCada100(r.casualidad)} |` : `| ${r.etiqueta} | ${r.pego.con} de ${r.pego.n} | ${r.no.con} de ${r.no.n} | ${deCada100(r.casualidad)} |`; }), '');
  if (sinComparar.length) L.push(`No se pudo comparar (lo tienen todos o ninguno): ${sinComparar.map(r => (r.numero ? `${RASGOS.find(x => x.clave === r.clave).tabla} (todos igual)` : `${r.etiqueta} (${r.pego.con + r.no.con ? 'todos' : 'ninguno'})`)).join('; ')}.`, '');
  L.push('## De qué trataban', '', '| Tema | Los que pegaron | Los que no |', '|---|---|---|', ...Object.entries(cruce.temas).sort((a, b) => (b[1].pego + b[1].no) - (a[1].pego + a[1].no)).map(([t, n]) => `| ${NOMBRE_TEMA[t] || t} | ${n.pego} | ${n.no} |`), '');

  const usados = new Set(cruce.usados), filas = (datos.lista || []).filter(x => usados.has(x.id)), hoja = x => datos.leidos[x.id];
  const variado = (l, porCanal, tope) => { const van = {}, out = []; for (const x of l) { if (!hoja(x).nota || (van[x.canal] || 0) >= porCanal) continue; van[x.canal] = (van[x.canal] || 0) + 1; out.push(x); if (out.length >= tope) break; } return out; };
  const nota = x => `- [${corta(x.t)}](https://youtu.be/${x.id}) · ${limpia(x.canal)} · ${x.o} veces lo normal de su canal (${miles(x.v)} vistas): ${limpia(hoja(x).nota)}`;
  const arriba = variado(filas.filter(x => x.grupo === 'pego').sort((a, b) => b.o - a.o), 2, 8), abajo = variado(filas.filter(x => x.grupo === 'no').sort((a, b) => (b.normal || 0) - (a.normal || 0) || a.o - b.o), 1, 8);
  if (arriba.length || abajo.length) L.push('## Qué se notó al leer', '', 'Impresiones de quien leyó cada guion, escritas sin saber si el video había pegado. Sirven para ver cómo están armados; no son cuentas.', '',
    '**Los que más pegaron**', '', ...arriba.map(nota), '', '**Los que no pegaron, de los canales más grandes**', '', ...abajo.map(nota), '');
  L.push(...limites, '');
  L.push('## Los videos comparados', '', '| Canal | Video | Veces lo normal de su canal | Vistas | Dura | Abre con |', '|---|---|---|---|---|---|',
    ...[...filas].sort((a, b) => (a.canal < b.canal ? -1 : a.canal > b.canal ? 1 : b.o - a.o)).map(x => `| ${limpia(x.canal)} | [${corta(x.t)}](https://youtu.be/${x.id}) | ${x.o} | ${miles(x.v)} | ${hoja(x).segundos} s | ${NOMBRE_ABRE[hoja(x).abre] || hoja(x).abre} |`), '');
  return L.join('\n');
}

// ---------- El programa ----------
function duraciones(ids, antes = {}) {
  const { spawnSync } = require('child_process'), out = { ...antes }, faltan = ids.filter(id => !(id in out));
  for (let i = 0; i < faltan.length; i += 40) {
    const r = spawnSync(process.execPath, [YT, 'video', ...faltan.slice(i, i + 40)], { encoding: 'utf8', windowsHide: true, timeout: 5 * 60000, maxBuffer: 64 * 1024 * 1024 });
    let l = null; try { l = JSON.parse(r.stdout); } catch { /* no contestó */ }
    if (!Array.isArray(l)) throw new Error('No se pudo leer la duración de los videos (yt.js video): ' + String(r.stderr || r.stdout || '').slice(0, 200));
    for (const v of l) if (v && v.id && Number.isFinite(v.segundos)) out[v.id] = v.segundos;
  }
  return out;
}

// Si el archivo está dañado se detiene sin escribir nada (antes empezaba de cero y borraba lo leído)
function leeEstudio(archivo) { return leeGuardado(archivo) || { lista: [], leidos: {}, segundos: {} }; }

// La lista nueva, más lo ya leído que hoy ya no salió escogido (lo leído no se pierde), con su grupo de HOY: un video puede haber
// subido o bajado desde que se leyó. Si quedó entre los dos grupos sale de la lista (su hoja se queda guardada).
function mezcla(nueva, datos, rivales) {
  const ids = new Set(nueva.map(x => x.id)), hoy = new Map(((rivales && rivales.catalogo) || []).map(x => [x.id, x])), out = [...nueva];
  for (const x of datos.lista || []) {
    if (ids.has(x.id) || !(datos.leidos && datos.leidos[x.id])) continue;
    const h = hoy.get(x.id); if (!h || typeof h.o !== 'number') { out.push(x); continue; }
    const grupo = h.o >= PEGO_DESDE ? 'pego' : h.o <= NO_HASTA ? 'no' : null;
    if (grupo) out.push({ ...x, grupo, o: h.o, v: h.v });
  }
  return out;
}
const noEntraron = (rivales, lista) => { const dentro = new Set(lista.map(x => x.canal)); return enEspanol(rivales).filter(x => !dentro.has(x.canal.nombre)).map(x => ({ canal: x.canal.nombre, subs: x.canal.subs })).sort((a, b) => (b.subs || 0) - (a.subs || 0)); };

function principal() {
  const [cmd, ...resto] = process.argv.slice(2), opcion = (n, d) => { const i = resto.indexOf('--' + n); return i >= 0 ? resto[i + 1] : d; };
  const datos = leeEstudio(F_ESTUDIO), guarda = d => guardaSeguro(F_ESTUDIO, JSON.stringify(d, null, 1) + '\n');
  if (cmd === 'lista') {
    const rivales = c.leeJ(F_RIVALES, null); if (!rivales) throw new Error('No se pudo leer datos/rivales.json.');
    const hoyMs = Date.parse(rivales.leido) || Date.now(), segundos = duraciones(candidatos(rivales, { hoyMs }), datos.segundos);
    const lista = mezcla(escoge(rivales, { hoyMs, segundos, porCanal: Number(opcion('por-canal', 3)) }), datos, rivales);
    guarda({ ...datos, escogido: new Date().toISOString(), medicion: rivales.leido, lista, segundos, fuera: noEntraron(rivales, lista) });
    const cuantos = g => lista.filter(x => x.grupo === g).length;
    console.log(`Lista: ${lista.length} videos de ${new Set(lista.map(x => x.canal)).size} canales (${cuantos('pego')} que pegaron y ${cuantos('no')} que no). Por leer: ${ordenParaLeer(lista, datos.leidos).length}.`);
  } else if (cmd === 'por-leer') {
    console.log(ordenParaLeer(datos.lista || [], datos.leidos).slice(0, Number(opcion('max', 1000))).join('\n'));
  } else if (cmd === 'guarda') {
    const crudo = JSON.parse(fs.readFileSync(resto[0], 'utf8')), d2 = conAnotaciones(datos, Array.isArray(crudo) ? crudo : [crudo], new Date().toISOString(), opcion('lector'));
    guarda(d2); console.log(`Guardadas: ${Array.isArray(crudo) ? crudo.length : 1}. Por leer: ${ordenParaLeer(d2.lista, d2.leidos).length}.`);
  } else {
    const armado = new Date().toISOString(), cruce = cruza(datos.lista || [], datos.leidos || {}), texto = enTexto(cruce, { ...datos, armado });
    if ((cmd === '--ver') || resto.includes('--ver')) { console.log(texto); return; }
    guarda({ ...datos, armado, cruce }); guardaSeguro(F_PAPEL, texto);
    console.log(`Comparados: ${cruce.n.pego} que pegaron y ${cruce.n.no} que no, de ${cruce.canales} canales. Con diferencia clara: ${cruce.rasgos.filter(r => r.lado).length} rasgos. Por leer: ${cruce.porLeer}.\nPapel: ${F_PAPEL}`);
  }
}

module.exports = { candidatos, escoge, ordenParaLeer, HOJA, valida, conAnotaciones, parejos, RASGOS, cruza, enTexto, mezcla, noEntraron, leeEstudio };
if (require.main === module) { try { principal(); } catch (e) { console.error('ERROR: ' + ((e && e.message) || e)); process.exit(1); } }
