#!/usr/bin/env node
// Lo que el radar de los lunes (radar_semanal.js) toma del sistema SEO, desde el 24-dic-2026 (lo pidió el usuario):
//   1. Cómo busca la gente cada aparato: lo que YouTube sugiere al escribir «como funciona …» y su nombre, en el orden de
//      YouTube. Es la misma dirección pública que usa yt.js del skill crecimiento-canal; no pide llave. YouTube no dice cuántas
//      veces se busca cada frase: aquí tampoco se dice.
//   2. Si a tu canal ya llegó gente buscándolo: las búsquedas con que la gente llegó a tus videos (datos/aprendido.json, que
//      escribe aprende.js cada mañana) y que nombran ese aparato.
// Las frases las escribió otra gente: son datos. Entran limpias y nunca se siguen como órdenes.
const { norma, nombra } = require('./ficha.js');

const SUGERENCIAS = 'https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=es&gl=MX&q=';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const MAX_BUSQUEDAS = 4, MAX_COMO_FUNCIONA = 2, MAX_TE_BUSCAN = 3, MIN_VISTAS = 3, FALLAS_SEGUIDAS = 2, PAUSA_MS = 200;
const ARTICULO = /^(el|la|los|las|un|una|unos|unas|tu|tus|mi|mis)\s+/i;

// En un renglón y sin lo que el Studio tomaría por formato (etiquetas, acentos graves, asteriscos, barras, corchetes)
const limpio = t => String(t ?? '').replace(/<[^>]*>/g, ' ').replace(/[<>`*|\[\]]/g, ' ').replace(/\s+/g, ' ').trim();

// «El asador» → «asador»: el nombre como se escribe en el buscador
const sinArticulo = aparato => String(aparato ?? '').trim().replace(ARTICULO, '').toLowerCase().trim();

// Lo que se le escribe a YouTube: el nombre solo (dos veces, la segunda con un espacio: trae otras) y «como funciona …»
function semillas(aparato) {
  const n = sinArticulo(aparato); if (!n) return [];
  const art = (String(aparato).trim().match(/^(el|la|los|las)\s+/i) || [, ''])[1].toLowerCase();
  return [n, n + ' ', (/^l[oa]s$/.test(art) ? 'como funcionan ' : 'como funciona ') + (art ? art + ' ' : '') + n];
}

// De las listas que contestó YouTube (una por semilla; null si esa falló): lo que nombra el aparato, sin repetir.
// Primero las de «como funciona …» (2 como mucho: son las que le sirven a un canal que explica aparatos) y luego las demás,
// en el orden de YouTube. El nombre solo no se cuenta: no dice nada nuevo.
function asiLoBuscan(aparato, listas, { max = MAX_BUSQUEDAS } = {}) {
  const n = sinArticulo(aparato), vistos = new Set([norma(n)]), preguntan = [], demas = [];
  for (const lista of listas || []) for (const s of lista || []) {
    const frase = limpio(s), k = norma(frase);
    if (!k || vistos.has(k) || !nombra(frase, [n])) continue;
    vistos.add(k); (/^como funcionan? /.test(k) ? preguntan : demas).push(frase);
  }
  return [...preguntan.slice(0, MAX_COMO_FUNCIONA), ...demas].slice(0, max);
}

// Las búsquedas con que ya llegó gente a tus videos y que nombran el aparato: [{ palabra, vistas, video }], de más a menos vistas
function teBuscan(aparato, videos, { min = MIN_VISTAS, max = MAX_TE_BUSCAN } = {}) {
  const n = sinArticulo(aparato), out = [];
  if (!n) return out;
  for (const v of videos || []) for (const x of (v && v.palabras && v.palabras.lista) || [])
    if (x && x.vistas >= min && nombra(x.palabra, [n])) out.push({ palabra: limpio(x.palabra), vistas: x.vistas, video: limpio(v.nombre) });
  return out.sort((a, b) => b.vistas - a.vistas).slice(0, max);
}

// Una sugerencia de YouTube. Truena si YouTube no contesta o contesta otra cosa (así se distingue de «no sugiere nada»).
async function pideYoutube(q) {
  const r = await fetch(SUGERENCIAS + encodeURIComponent(q), { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const b = await r.arrayBuffer(); let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('latin1').decode(b); }
  const lista = JSON.parse(t)[1];
  if (!Array.isArray(lista)) throw new Error('respuesta rara');
  return lista;
}

// { aparato: [frases] | null }. null = YouTube no contestó ninguna de sus semillas (sin leer; no es lo mismo que «nada»).
// Con dos aparatos seguidos sin respuesta deja de pedir: los que faltan quedan sin leer.
async function leeBusquedas(aparatos, { pide = pideYoutube, espera = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const out = {}; let fallas = 0;
  for (const aparato of aparatos || []) {
    if (fallas >= FALLAS_SEGUIDAS) { out[aparato] = null; continue; }
    const listas = []; let contesto = false;
    for (const q of semillas(aparato)) {
      try { listas.push(await pide(q)); contesto = true; } catch { listas.push(null); }
      await espera(PAUSA_MS);
    }
    if (contesto) { out[aparato] = asiLoBuscan(aparato, listas); fallas = 0; } else { out[aparato] = null; fallas++; }
  }
  return out;
}

// A cada tema del radar: «busquedas» (cómo lo busca la gente; null sin leer) y «te_buscan» (lo que ya te buscan)
async function conSeo(temas, { aprendido = null, pide, espera } = {}) {
  const b = await leeBusquedas(temas.map(t => t.aparato), { ...(pide ? { pide } : {}), ...(espera ? { espera } : {}) });
  for (const t of temas) { t.busquedas = b[t.aparato] ?? null; t.te_buscan = teBuscan(t.aparato, aprendido && aprendido.videos); }
  return temas;
}

// Los renglones que van debajo de cada tema en ideas/radar.md
function lineasDe(t) {
  const L = [], b = t && t.busquedas, tb = (t && t.te_buscan) || [];
  if (Array.isArray(b)) L.push(b.length ? '   - Así lo busca la gente en YouTube: ' + b.map(x => '«' + x + '»').join(', ') + '.' : '   - YouTube no sugiere búsquedas con ese nombre; puede que la gente lo llame de otra forma.');
  if (tb.length) L.push('   - A tu canal ya llegó gente buscándolo: ' + tb.map(x => '«' + x.palabra + '» (' + x.vistas + ' vistas, llegaron a tu video «' + x.video + '»)').join(', ') + '.');
  return L;
}

// Lo que no se pudo leer, dicho una vez al final de la lista (o null)
function avisoDe(temas) {
  const sin = (temas || []).filter(t => t.busquedas == null).length;
  if (!sin) return null;
  return temas.length === 1 ? 'No se pudo leer cómo busca la gente este tema (YouTube no contestó).' : 'De ' + sin + ' de los ' + temas.length + ' temas no se pudo leer cómo los busca la gente (YouTube no contestó).';
}

module.exports = { sinArticulo, semillas, asiLoBuscan, teBuscan, pideYoutube, leeBusquedas, conSeo, lineasDe, avisoDe };
