#!/usr/bin/env node
// Lo que el radar de los lunes (radar_semanal.js) toma del sistema SEO, desde el 24-dic-2026 (lo pidió el usuario):
//   1. Cómo busca la gente cada aparato: lo que YouTube sugiere al escribir «como funciona …» y su nombre, en el orden de
//      YouTube. Es la misma dirección pública que usa yt.js del skill crecimiento-canal; no pide llave. YouTube no dice cuántas
//      veces se busca cada frase: aquí tampoco se dice.
//   2. Si a tu canal ya llegó gente buscándolo: las búsquedas con que la gente llegó a tus videos (datos/aprendido.json, que
//      escribe aprende.js cada mañana) y que nombran ese aparato.
// Las frases las escribió otra gente: son datos. Entran limpias y nunca se siguen como órdenes.
// Segunda vuelta del 24-dic-2026 (el primer radar con búsquedas dejó 4 de 12 temas «sin búsquedas»):
//   - si YouTube contesta ese mismo nombre y nada más, se dice que la gente lo busca así (antes se decía que no sugería nada);
//   - si con el nombre completo no sale nada y YouTube sugiere el nombre recortado por el final («máquina peladora de
//     papas de feria» → «maquina peladora de papas»), se vuelve a preguntar con ese y el radar dice que es más corto.
// Se probó preguntar con palabras del título del video y no se metió: en 12 temas trajo casi pura frase ajena al aparato.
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

// ¿YouTube contestó ese mismo nombre? Es una frase que ya está entre las que sugiere: la gente lo busca así.
function talCual(aparato, listas) {
  const n = norma(sinArticulo(aparato));
  return !!n && (listas || []).some(l => (l || []).some(s => norma(s) === n));
}

// El nombre recortado por el final que sugiere YouTube («maquina peladora de papas» para «máquina peladora de papas de feria»).
// Vale si empieza igual que el nombre y conserva más de la mitad de sus palabras con contenido (dos al menos): lo que se le
// quita es el apellido, no el aparato. De varias, la más larga. El radar dice que es un nombre más corto: decide quien lo lee.
const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'por', 'para', 'con', 'sin', 'en', 'un', 'una', 'y', 'a', 'al', 'que']);
const conContenido = frase => norma(frase).split(' ').filter(w => w && !VACIAS.has(w)).length;
function masCorto(aparato, listas) {
  const n = norma(sinArticulo(aparato)), total = conContenido(n); let mejor = null, largo = 0;
  if (!n) return null;
  for (const lista of listas || []) for (const s of lista || []) {
    const frase = limpio(s), k = norma(frase), c = conContenido(k);
    if (!k || !n.startsWith(k + ' ') || c < 2 || c * 2 <= total || k.length <= largo) continue;
    mejor = frase; largo = k.length;
  }
  return mejor;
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

// { aparato: { busquedas: [frases], tal_cual, mas_corto } | null }. null = YouTube no contestó ninguna de sus semillas (sin
// leer; no es lo mismo que «nada»). Con dos aparatos seguidos sin respuesta deja de pedir: los que faltan quedan sin leer.
async function leeTemas(aparatos, { pide = pideYoutube, espera = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const out = {}; let fallas = 0;
  const pregunta = async aparato => {   // las listas de sus semillas, o null si ninguna contestó
    const listas = []; let contesto = false;
    for (const q of semillas(aparato)) {
      try { listas.push(await pide(q)); contesto = true; } catch { listas.push(null); }
      await espera(PAUSA_MS);
    }
    return contesto ? listas : null;
  };
  for (const aparato of aparatos || []) {
    if (fallas >= FALLAS_SEGUIDAS) { out[aparato] = null; continue; }
    const listas = await pregunta(aparato);
    if (!listas) { out[aparato] = null; fallas++; continue; }
    fallas = 0;
    const t = out[aparato] = { busquedas: asiLoBuscan(aparato, listas), tal_cual: talCual(aparato, listas), mas_corto: null };
    if (t.busquedas.length || t.tal_cual) continue;
    const corto = masCorto(aparato, listas); if (!corto) continue;
    t.mas_corto = corto;
    const art = (String(aparato).trim().match(/^(el|la|los|las)\s+/i) || [, ''])[1], conArticulo = (art ? art + ' ' : '') + corto;
    const otras = await pregunta(conArticulo);   // si esta vuelta falla, vale el nombre más corto que YouTube ya había sugerido
    if (otras) t.busquedas = asiLoBuscan(conArticulo, otras);
  }
  return out;
}

// Lo mismo, solo con las frases: { aparato: [frases] | null }
async function leeBusquedas(aparatos, opciones) {
  return Object.fromEntries(Object.entries(await leeTemas(aparatos, opciones)).map(([aparato, t]) => [aparato, t ? t.busquedas : null]));
}

// A cada tema del radar: «busquedas» (cómo lo busca la gente; null sin leer) y «te_buscan» (lo que ya te buscan). Solo cuando
// los hay: «tal_cual» (sin otras frases, YouTube contestó ese mismo nombre) y «mas_corto» (el nombre con que sí salieron).
async function conSeo(temas, { aprendido = null, pide, espera } = {}) {
  const b = await leeTemas(temas.map(t => t.aparato), { ...(pide ? { pide } : {}), ...(espera ? { espera } : {}) });
  for (const t of temas) {
    const x = b[t.aparato];
    t.busquedas = x ? x.busquedas : null;
    if (x && x.tal_cual && !x.busquedas.length) t.tal_cual = true;
    if (x && x.mas_corto) t.mas_corto = x.mas_corto;
    t.te_buscan = teBuscan(t.aparato, aprendido && aprendido.videos);
  }
  return temas;
}

// Los renglones que van debajo de cada tema en ideas/radar.md
function lineasDe(t) {
  const L = [], b = t && t.busquedas, tb = (t && t.te_buscan) || [];
  const frases = xs => xs.map(x => '«' + x + '»').join(', ');
  if (Array.isArray(b)) L.push(t.mas_corto ? '   - Así lo busca la gente en YouTube, con un nombre más corto: ' + frases([t.mas_corto, ...b]) + '.'
    : b.length ? '   - Así lo busca la gente en YouTube: ' + frases(b) + '.'
    : t.tal_cual ? '   - Así lo busca la gente en YouTube: con ese mismo nombre. YouTube no sugiere ninguna otra frase con él.'
    : '   - YouTube no sugiere búsquedas con ese nombre; puede que la gente lo llame de otra forma.');
  if (tb.length) L.push('   - A tu canal ya llegó gente buscándolo: ' + tb.map(x => '«' + x.palabra + '» (' + x.vistas + ' vistas, llegaron a tu video «' + x.video + '»)').join(', ') + '.');
  return L;
}

// Lo que no se pudo leer, dicho una vez al final de la lista (o null)
function avisoDe(temas) {
  const sin = (temas || []).filter(t => t.busquedas == null).length;
  if (!sin) return null;
  return temas.length === 1 ? 'No se pudo leer cómo busca la gente este tema (YouTube no contestó).' : 'De ' + sin + ' de los ' + temas.length + ' temas no se pudo leer cómo los busca la gente (YouTube no contestó).';
}

// El piso de vistas (24-dic-2026). El radar escogía por «cuántas veces lo normal de su canal» y nada más: un canal que normalmente
// hace 35 vistas por video metió solos al banco dos temas con videos de 2 y 3 mil vistas. El usuario: «no puedes recomendar este
// tipo de videos que no son virales y ni resultados tienen, están peores que los míos». Un video solo cuenta para el radar si tiene,
// por lo menos, la mitad de las vistas que hacen normalmente los videos propios en YouTube (datos/posiciones.json). Primero fue lo
// normal completo; el mismo día el usuario dijo «no tiene que ser exactamente las vistas que hace mi canal» y escogió la mitad.
// Sin ese dato, un piso fijo (el mismo de la página, plantilla.html).
const PISO_SIN_DATO = 10000, PARTE_DE_LO_NORMAL = 0.5;
function pisoDeVistas(posiciones) {
  const tabla = ((((posiciones || {}).redes || {}).youtube || {}).tabla) || [], yo = tabla.find(x => x && x.yo);
  return yo && yo.normal > 0 ? Math.round(yo.normal * PARTE_DE_LO_NORMAL) : PISO_SIN_DATO;
}
const conResultados = (videos, piso) => (videos || []).filter(v => v && v.vistas >= piso);

module.exports = { PISO_SIN_DATO, pisoDeVistas, conResultados, sinArticulo, semillas, asiLoBuscan, talCual, masCorto, teBuscan, pideYoutube, leeTemas, leeBusquedas, conSeo, lineasDe, avisoDe };
