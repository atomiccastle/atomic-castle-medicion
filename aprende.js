#!/usr/bin/env node
// Aprender de lo publicado (pieza 3 del sistema SEO, 22-dic-2026). A los 3 días de cada video dice qué lugar tomó y con qué
// palabras llegó la gente, y propone como costumbre, con su prueba, solo lo que se repite en 10 videos o más.
// No inventa reglas: enseña datos; una propuesta se vuelve costumbre solo con el sí del usuario (datos/costumbres.json).
//
//   node aprende.js                 arma todo con lo ya medido y lee de YouTube lo que falte (12 videos por corrida como mucho)
//   node aprende.js --sin-red       no lee nada de internet: solo lo ya medido y lo ya guardado
//   node aprende.js --otra-vez <id> vuelve a leer las palabras y el lugar en la búsqueda de ese video (id de YouTube)
//   node aprende.js --max 20        cuántos videos lee de YouTube en esta corrida
//   --ver                           enseña el resumen en la consola sin guardar nada
//
// De dónde sale cada cosa:
//   - Las vistas a los 3 días: datos/por_video.csv (la medición de cada hora), la lectura más cercana a las 72 horas de publicado.
//     Cada red por separado. «Veces lo normal» = esas vistas entre la mediana de los videos del canal a los 3 días en esa red.
//   - A cuántas cuentas del nicho les gana: datos/posiciones.json (node posiciones.js). En Instagram no se compara (ver SIN_COMPARAR).
//   - Cada red solo mide sus videos más nuevos: el que ya no viene se conserva con lo guardado y con su historia.
//   - Con qué palabras llegó la gente: solo YouTube lo da (yt_privado.js busquedas <id> --desde <día>, las estadísticas oficiales del canal), desde que se publicó.
//   - En qué lugar sale al buscar: yt.js buscar "<frase>" (la página pública de resultados), con la frase principal de su ficha
//     y con la frase con que más llegó la gente.
//   - La ficha de un video (node ficha.js): se liga sola si el título escogido es el publicado, o con "video": "<id>" en su decisiones.json.
//   - La primera frase de la voz y la miniatura: la carpeta de entrega del video (Atomic/videos/<nombre>/): sus subtítulos (.srt) o su
//     guion, y el nombre del archivo de su miniatura. La carpeta se liga sola si su título es el publicado, o con "carpeta" en nombres.json.
//   - Las palabras se leen al cumplir 3 días, otra vez al cumplir 7 (YouTube tarda de 1 a 3 días en darlas completas) y luego cada 14.
// Guarda datos/aprendido.json y escribe analisis/crecimiento/aprendido.md. Pruebas: node --test pruebas/aprende.cjs
const fs = require('fs');
const path = require('path');
const c = require('./nicho_comun.js');
const ficha = require('./ficha.js');

const AQUI = __dirname, DATOS = path.join(AQUI, 'datos'), CRECIMIENTO = path.join(AQUI, '..', 'analisis', 'crecimiento');
const F_APRENDIDO = path.join(DATOS, 'aprendido.json'), F_COSTUMBRES = path.join(DATOS, 'costumbres.json'), F_RESUMEN = path.join(CRECIMIENTO, 'aprendido.md'), DIR_FICHAS = path.join(CRECIMIENTO, 'fichas'), DIR_VIDEOS = path.join(AQUI, '..', 'videos');
const SKILL = 'C:/Users/ev3re/.claude/skills/crecimiento-canal/scripts', YT = SKILL + '/yt.js', YT_PRIVADO = SKILL + '/yt_privado.js';
const REDES = ['youtube', 'facebook', 'instagram', 'tiktok'], NOMBRE_RED = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok' };
const H = 36e5, HORAS_3_DIAS = 72, MARGEN_H = 3, MIN_PARA_NORMAL = 5, MIN_COSTUMBRE = 10, MIN_DEL_OTRO_LADO = 5, P_CASUALIDAD = 0.05;
const DIAS_PALABRAS = 90, MAX_PALABRAS = 25, MIN_VISTAS_PALABRA = 3, MIN_VISTAS_FRASE = 5, MAX_RESULTADOS = 20, MAX_POR_CORRIDA = 12, DIAS_RELEER = 14, DIAS_SEGUNDA_LECTURA = 7, FALLAS_SEGUIDAS = 2, LETRAS_TEXTO = 110;
// Dos títulos son el mismo si uno empieza con el otro y el más corto tiene estas letras o más
const LETRAS_MISMO_TITULO = 20;
// En Instagram no se dice «le gana a»: de las cuentas ajenas solo se leen por fuera las vistas con las de Facebook sumadas, y las propias
// aquí son solo de Instagram (la nota de la tabla de posiciones lo dice). Comparar las dos sería mezclar dos redes.
const SIN_COMPARAR = new Set(['instagram']);

const { norma } = ficha;
const redondea = x => (x >= 1 ? Math.round(x * 10) / 10 : Math.round(x * 100) / 100);
const sinHashtags = t => String(t ?? '').replace(/#[^\s#]+/g, ' ');
const contiene = (texto, frase) => { const f = norma(frase); return !!f && (' ' + norma(texto) + ' ').includes(' ' + f + ' '); };

// ---------- las vistas a los 3 días y el lugar de cada video ----------
// datos/por_video.csv → Map('red:id' → [[ms, vistas], …] por fecha). Un renglón sin vistas no cuenta (no es 0).
function historiaDe(csv) {
  const h = new Map(), renglones = String(csv || '').split(/\r?\n/), cab = (renglones.shift() || '').split(',');
  const iF = cab.indexOf('fecha_utc'), iR = cab.indexOf('red'), iI = cab.indexOf('id'), iV = cab.indexOf('vistas');
  if (iF < 0 || iR < 0 || iI < 0 || iV < 0) return h;
  for (const l of renglones) {
    if (!l) continue;
    const p = l.split(','), ms = Date.parse(p[iF]), n = p[iV] == null || p[iV] === '' ? NaN : Number(p[iV]);
    if (!Number.isFinite(ms) || !Number.isFinite(n)) continue;
    const k = p[iR] + ':' + p[iI];
    if (!h.has(k)) h.set(k, []);
    h.get(k).push([ms, n]);
  }
  for (const l of h.values()) l.sort((x, y) => x[0] - y[0]);
  return h;
}

// La lectura más cercana a «publicado + horas», si quedó a `tolerancia` horas o menos; si no, null (sin dato)
function aLasHoras(lecturas, publicadoIso, horas = HORAS_3_DIAS, tolerancia = MARGEN_H) {
  const pub = Date.parse(publicadoIso);
  if (!Number.isFinite(pub) || !lecturas || !lecturas.length) return null;
  const meta = pub + horas * H; let mejor = null, dif = Infinity;
  for (const [ms, n] of lecturas) { const d = Math.abs(ms - meta); if (d < dif) { dif = d; mejor = n; } }
  return dif <= tolerancia * H ? mejor : null;
}

// Los videos de las cuatro redes, juntos: primero por nombres.json y, los nuevos, por palabras del título y cercanía de hora
// (lo mismo que hace el tablero, tablero.js).
const PALABRAS_VACIAS = new Set('esto pasa dentro tiene porque cuando solo para esta sobre detras secreto oculto verdad realmente explicado facil nunca debes puedes engañar enganar confiar tuyo tuya este esta estos estas como sabias'.split(' '));
const palabrasDeTitulo = t => new Set(String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zñ0-9 ]/g, ' ')
  .split(/\s+/).filter(w => w.length >= 4 && !PALABRAS_VACIAS.has(w)).map(w => w.replace(/(es|s)$/, '')));
const parecidoTitulo = (a, b) => { const pb = palabrasDeTitulo(b); let n = 0; for (const w of palabrasDeTitulo(a)) if (pb.has(w)) n++; return n; };
const horasEntre = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / H;
const corto = t => (t.length <= 60 ? t : t.slice(0, 60).replace(/\s+\S*$/, '') + '…');
function empareja(ultima, nombres) {
  const grupos = [], usados = new Set(), de = r => (ultima && ultima[r] && Array.isArray(ultima[r].videos) ? ultima[r].videos : []);
  for (const n of nombres || []) {
    // ids: el número del video en cada red según nombres.json, venga o no en la medición de ahora (cada red solo trae sus más nuevos)
    const g = { nombre: n.nombre, redes: {}, ids: {} };
    for (const r of REDES) {
      if (n[r] == null || n[r] === '') continue;
      g.ids[r] = String(n[r]);
      const v = de(r).find(x => String(x.id) === g.ids[r]); if (v) { g.redes[r] = v; usados.add(r + ':' + v.id); }
    }
    if (Object.keys(g.ids).length) grupos.push(g);
  }
  for (const r of REDES) for (const v of de(r)) {
    if (usados.has(r + ':' + v.id)) continue;
    let mejor = null, puntos = 0;
    for (const g of grupos) {
      if (g.redes[r] || !g.nuevo) continue;
      const otros = Object.values(g.redes);
      const p = Math.max(...otros.map(o => parecidoTitulo(o.titulo, v.titulo) * 10 - horasEntre(o.publicado, v.publicado)));
      const cerca = Math.min(...otros.map(o => horasEntre(o.publicado, v.publicado)));
      if ((p >= 5 || cerca < 1.5) && cerca < 48 && (!mejor || p > puntos)) { mejor = g; puntos = p; }
    }
    if (mejor) mejor.redes[r] = v;
    else grupos.push({ nombre: corto(c.unRenglon(String(v.titulo || '').replace(/#[\s\S]*$/, ''))) || 'Video nuevo', redes: { [r]: v }, nuevo: true });
  }
  return grupos;
}

// La fecha de un video de TikTok va dentro de su número (sus primeros 32 bits son los segundos): sirve cuando la medición ya no lo trae
function fechaDeTikTok(id, ahoraMs) {
  if (!/^\d{15,20}$/.test(String(id ?? ''))) return null;
  const ms = Number(BigInt(String(id)) >> 32n) * 1000;
  return ms > Date.UTC(2016, 0, 1) && ms < ahoraMs + 24 * H ? new Date(ms).toISOString() : null;
}

// Las redes cuya medición no vino esta vez (medir.js deja la red en null cuando falla): de esas se enseña lo guardado
const redesSinMedir = ultima => REDES.filter(r => !(ultima && ultima[r] && Array.isArray(ultima[r].videos)));

// Cada video con sus vistas a los 3 días, red por red. `guardado` es lo ya aprendido ({ clave: video }): de ahí sale el dato de los
// 3 días cuando la historia ya no lo tiene. Cada red solo mide sus videos más nuevos (TikTok 20, las demás 50) y a veces una red no
// viene: la red que ya no trae un video se conserva con lo guardado y con su historia (ya_no_se_mide), y la clave del video no cambia.
function aLos3(grupos, historia, ahoraMs, guardado = {}) {
  const videos = [], vistos = new Set(), previo = new Map();
  const guardados = Object.entries(guardado || {}).filter(([, v]) => v && v.redes).map(([k, v]) => ({ k, v }));
  const ultimaLectura = (r, id) => { const l = historia && historia.get(r + ':' + id); return l && l.length ? l[l.length - 1] : null; };
  const sinMedir = (r, id, antes) => {
    const u = ultimaLectura(r, id);
    return { id: String(id), titulo: (antes && antes.titulo) ?? null, publicado: (antes && antes.publicado) || (r === 'tiktok' ? fechaDeTikTok(id, ahoraMs) : null),
      hoy: u ? u[1] : (antes && antes.hoy) ?? null, hoy_leido: u ? new Date(u[0]).toISOString() : (antes && antes.hoy_leido) ?? null, ya_no_se_mide: true };
  };
  for (const g of grupos || []) {
    const ids = {};
    for (const r of REDES) { const id = g.redes && g.redes[r] ? g.redes[r].id : g.ids && g.ids[r]; if (id != null && id !== '') ids[r] = String(id); }
    const primera = REDES.find(r => ids[r]); if (!primera) continue;
    const viejo = guardados.find(x => REDES.some(r => ids[r] && x.v.redes[r] && x.v.redes[r].id != null && String(x.v.redes[r].id) === ids[r]));
    const clave = ids.youtube || (viejo && (viejo.v.clave || viejo.k)) || primera + ':' + ids[primera];
    const antes = (guardado && guardado[clave]) || (viejo && viejo.v) || null, redes = {};
    for (const r of REDES) {
      const v = g.redes && g.redes[r], a = antes && antes.redes && antes.redes[r];
      if (v) { const pub = Date.parse(v.publicado); redes[r] = { id: String(v.id), titulo: v.titulo ?? null, publicado: Number.isFinite(pub) ? new Date(pub).toISOString() : null, hoy: v.vistas ?? null }; }
      else { const id = ids[r] ?? (a && a.id != null ? String(a.id) : null); if (id != null) redes[r] = sinMedir(r, id, a && a.id != null && String(a.id) === id ? a : null); }
      if (redes[r]) vistos.add(r + ':' + redes[r].id);
    }
    const conFecha = REDES.find(r => redes[r] && redes[r].publicado);
    const video = { clave, nombre: g.nuevo && antes && antes.nombre ? antes.nombre : g.nombre, nuevo: !!g.nuevo, publicado: conFecha ? redes[conFecha].publicado : (antes && antes.publicado) ?? null, redes };
    if (!REDES.some(r => redes[r] && !redes[r].ya_no_se_mide)) video.ya_no_se_mide = true;
    previo.set(video, antes); videos.push(video);
  }
  const claves = new Set(videos.map(v => v.clave));
  for (const { k, v } of guardados) {
    const suyas = REDES.filter(r => v.redes[r] && v.redes[r].id != null);
    if (!suyas.length || claves.has(v.clave || k) || suyas.some(r => vistos.has(r + ':' + v.redes[r].id))) continue;
    const redes = Object.fromEntries(suyas.map(r => [r, sinMedir(r, v.redes[r].id, v.redes[r])]));
    const video = { clave: v.clave || k, nombre: v.nombre, nuevo: !!v.nuevo, publicado: v.publicado ?? redes[suyas[0]].publicado, redes, ya_no_se_mide: true };
    previo.set(video, v); videos.push(video);
  }
  for (const v of videos) for (const r of REDES) {
    const x = v.redes[r]; if (!x) continue;
    const pub = Date.parse(x.publicado), a = previo.get(v) && previo.get(v).redes && previo.get(v).redes[r], antes = a && (a.id == null || String(a.id) === x.id) ? a : null;
    // Con fecha: a los 3 días cumplidos. Sin fecha solo queda una red que ya no trae el video, y ese ya es viejo.
    x.madura = Number.isFinite(pub) ? ahoraMs - pub >= HORAS_3_DIAS * H : !!x.ya_no_se_mide;
    x.a3 = (x.madura ? aLasHoras(historia && historia.get(r + ':' + x.id), x.publicado) : null) ?? (x.madura && antes && antes.a3 != null ? antes.a3 : null);
    x.veces = null; x.gano = null; x.lugar = null; x.de = 0;
  }
  for (const r of REDES) {
    const con = videos.map(v => v.redes[r]).filter(x => x && x.a3 != null), normal = con.length >= MIN_PARA_NORMAL ? c.mediana(con.map(x => x.a3)) : null;
    for (const v of videos) {
      const x = v.redes[r]; if (!x) continue;
      x.de = con.length;
      if (x.a3 == null) continue;
      x.lugar = 1 + con.filter(o => o.a3 > x.a3).length;
      x.veces = normal ? redondea(x.a3 / normal) : null;
      x.gano = normal ? x.a3 > normal : null;   // con las vistas tal cual: «veces» ya va redondeado y un 1.004 se vería como 1
    }
  }
  return videos.sort((x, y) => (Date.parse(y.publicado) || 0) - (Date.parse(x.publicado) || 0));
}

// A cuántas cuentas medidas del nicho les gana un video con esas vistas (tabla de posiciones de esa red, sin la fila propia)
function contraRivales(vistas, tabla) {
  const otras = (tabla || []).filter(f => f && !f.yo && f.normal != null);
  return vistas == null || !otras.length ? null : { le_gana_a: otras.filter(f => vistas > f.normal).length, de: otras.length };
}

// ---------- el lugar en la búsqueda y las palabras con que llegó la gente ----------
function lugarEnBusqueda(resultados, id) {
  const l = (resultados || []).filter(x => x && x.id), i = l.findIndex(x => x.id === id);
  return { lugar: i < 0 ? null : i + 1, de: l.length };
}

// Las filas de yt_privado.js busquedas → la suma de sus vistas y las n primeras. YouTube da solo las 25 búsquedas que más
// vistas trajeron, así que «total» no es todo lo que llegó por búsqueda: no se le enseña a nadie y solo sirve para comparar
// dos lecturas del mismo video (conLoLeido). El porcentaje que llegó por búsqueda sale aparte (busqueda_pct).
// Las palabras las escribió otra gente: se guardan en un solo renglón y nunca se toman como órdenes.
function palabrasDe(filas, n = 10) {
  const l = (filas || []).map(f => ({ palabra: c.unRenglon(f && f.palabra), vistas: f && Number.isFinite(f.vistas) ? f.vistas : null })).filter(f => f.palabra && f.vistas != null).sort((x, y) => y.vistas - x.vistas);
  return { total: l.reduce((s, f) => s + f.vistas, 0), lista: l.slice(0, n) };
}

// Cuántas vistas trajo cada frase de la ficha y con qué palabras llegó la gente que la ficha no tenía
function contraLaFicha(lista, frases) {
  const l = lista || [], fr = frases || [];
  return { de_la_ficha: fr.map(frase => { const suyas = l.filter(p => ficha.nombra(p.palabra, [frase])); return { frase, vistas: suyas.reduce((s, p) => s + p.vistas, 0), busquedas: suyas.length }; }),
    fuera: l.filter(p => !ficha.nombra(p.palabra, fr)) };
}

// La ficha con que se hizo un video: la que lo nombra ("video": "<id>" en su decisiones.json) o la que tiene escogido el título publicado
function fichaDe(video, fichas) {
  if (!video) return null;
  const titulo = norma(sinHashtags(video.redes && video.redes.youtube && video.redes.youtube.titulo));
  for (const f of fichas || []) {
    const d = (f && f.decisiones) || {}, escogido = Number.isInteger(d.titulo_escogido) ? (d.titulos || [])[d.titulo_escogido - 1] : null;
    if (!((d.video && String(d.video) === String(video.clave)) || (titulo && escogido && norma(escogido.titulo) === titulo))) continue;
    const frases = [], ya = new Set();
    for (const x of [d.frase_principal, ...(d.secundarias || []), ...((f.datos && f.datos.palabras) || [])]) { const k = norma(x); if (k && !ya.has(k)) { ya.add(k); frases.push(x); } }
    return { carpeta: f.carpeta, principal: d.frase_principal || null, primera_frase: d.primera_frase || null, frases, sugerencias: ficha.planas((f.datos && f.datos.sugerencias) || []) };
  }
  return null;
}

// Con qué frases se busca el lugar del video: la principal de su ficha y la frase con que más llegó la gente (si juntó 5 vistas o más)
function frasesABuscar(f, palabras, minimo = MIN_VISTAS_FRASE) {
  // Sin guiones al principio: el buscador (yt.js) tomaría «--algo» como una opción suya y no como la frase
  const out = [], frase = t => c.unRenglon(String(t ?? '').replace(/^[\s-]+/, '')), suya = frase(f && f.principal);
  if (suya) out.push({ frase: suya, de_donde: 'ficha' });
  const mas = palabras && (palabras.lista || [])[0], llegada = mas ? frase(mas.palabra) : '';
  if (llegada && mas.vistas >= minimo && !out.some(x => norma(x.frase) === norma(llegada))) out.push({ frase: llegada, de_donde: 'llegada' });
  return out;
}

// Lee de YouTube lo de un video. dep.privado(args) y dep.yt(args) contestan { ok } o { error } (ficha.corre). Lo que falla se anota y no tumba lo demás.
// Las palabras se piden desde un día antes de publicado (YouTube cuenta los días en hora del Pacífico): con «los últimos N días» un video
// viejo iría perdiendo sus primeras palabras. Una página de resultados vacía cuenta como falla: no borra el lugar guardado y se reintenta.
// Con sinBuscar no se pide la página de búsqueda (leeVarios lo usa cuando esa página viene fallando): si había frase que buscar,
// el lugar queda pendiente igual que si hubiera fallado.
const FALTA_PALABRAS = 'Las palabras con que llegó la gente: ', FALTA_LUGAR = 'El lugar al buscar «';
async function leeVideo(v, f, dep, { sinBuscar = false } = {}) {
  const yt = v && v.redes && v.redes.youtube, id = yt && yt.id, falto = [];
  if (!id) return { palabras: null, busqueda: null, falto, busqueda_falta: false };
  const ahora = dep.ahora || (() => new Date().toISOString()), avisos = r => { for (const x of (r && r.avisos) || []) falto.push('Aviso del lector: ' + x); };
  const pub = Date.parse(yt.publicado), desde = Number.isFinite(pub) ? new Date(pub - 24 * H).toISOString().slice(0, 10) : null;
  let palabras = null, faltaBusqueda = false;
  const r = await dep.privado(['busquedas', id, ...(desde ? ['--desde', desde] : ['--dias', String(DIAS_PALABRAS)])]);
  if (r && Array.isArray(r.ok)) palabras = { leido: ahora(), ...(desde ? { desde } : { dias: DIAS_PALABRAS }), ...palabrasDe(r.ok, MAX_PALABRAS) };
  else falto.push(FALTA_PALABRAS + ((r && r.error) || 'no vino una lista'));
  avisos(r);
  const frases = frasesABuscar(f, palabras), busqueda = frases.length && !sinBuscar ? [] : null;
  if (sinBuscar) faltaBusqueda = frases.length > 0;
  else for (const fr of frases) {
    if (dep.pausa) await dep.pausa();
    const b = await dep.yt(['buscar', fr.frase, '--max', String(MAX_RESULTADOS)]), lugar = b && Array.isArray(b.ok) ? lugarEnBusqueda(b.ok, id) : null;
    if (lugar && lugar.de) busqueda.push({ ...fr, ...lugar, leido: ahora() });
    else { faltaBusqueda = true; falto.push(FALTA_LUGAR + fr.frase + '»: ' + (lugar ? 'la página de resultados vino vacía' : (b && b.error) || 'no vino una lista')); }
    avisos(b);
  }
  return { palabras, busqueda, falto, busqueda_falta: faltaBusqueda };
}

// Lee varios videos, uno por uno. Las dos lecturas se cuentan aparte (desde el 24-dic-2026; antes cualquier falla contaba y con
// la página de búsqueda caída se leían 2 videos y se dejaban los demás):
//   - si las palabras fallan en dos videos seguidos (YouTube frenó, el permiso ya no sirve), deja de leer y lo dice;
//   - si lo que falla dos veces seguidas es la página de búsqueda, deja de pedir esa página y sigue leyendo las palabras de
//     los demás; su lugar al buscar queda pendiente y se intenta en la siguiente corrida. Un video sin frase que buscar no
//     cuenta ni como falla ni como acierto.
async function leeVarios(lista, fichaDeVideo, dep, { fallasSeguidas = FALLAS_SEGUIDAS } = {}) {
  const leidos = new Map(), falto = [], cola = (lista || []).filter((v, i, l) => l.findIndex(x => x.clave === v.clave) === i);
  let sinPalabras = 0, sinLugar = 0, sinPedir = 0;
  for (const [i, v] of cola.entries()) {
    const sinBuscar = sinLugar >= fallasSeguidas, r = await leeVideo(v, fichaDeVideo(v), dep, { sinBuscar });
    leidos.set(v.clave, r);
    for (const x of r.falto) { const linea = x.startsWith('Aviso del lector') ? x : (v.nombre || v.clave) + ': ' + x; if (!falto.includes(linea)) falto.push(linea); }
    if (sinBuscar) { if (r.busqueda_falta) sinPedir++; }
    else if (r.falto.some(x => x.startsWith(FALTA_LUGAR))) sinLugar++;
    else if (r.busqueda && r.busqueda.length) sinLugar = 0;
    sinPalabras = r.falto.some(x => x.startsWith(FALTA_PALABRAS)) ? sinPalabras + 1 : 0;
    if (sinPalabras >= fallasSeguidas && i < cola.length - 1) { falto.push(`Se dejó de leer después de ${fallasSeguidas} videos seguidos con fallas: faltaron ${cola.length - 1 - i} (se leen en la siguiente corrida).`); break; }
  }
  if (sinPedir) falto.push(`La página de búsqueda falló en ${fallasSeguidas} videos seguidos: ${sinPedir === 1 ? 'al que faltaba se le leyeron' : `a los ${sinPedir} que faltaban se les leyeron`} las palabras, pero no su lugar al buscar (se intenta en la siguiente corrida).`);
  return { leidos, falto };
}

// ---------- lo que se repite ----------
const RASGOS_DEL_VIDEO = ['gancho_pregunta', 'gancho_te_habla', 'gancho_niega', 'gancho_corto', 'mini_por_dentro'];
const RASGOS = ['pregunta', 'te_habla', 'niega', 'numero', 'secreto', 'emoji', 'nombra', 'con_busqueda', ...RASGOS_DEL_VIDEO];
const TE_HABLA = / (tu|tus|te|ti|tuy[oa]s?|contigo) /, NIEGA = / (no|nunca|jamas) /;
// Lo que se puede leer del título (YouTube) o del texto (las otras redes) de un video. Los dos últimos solo existen con ficha.
function rasgosDe(texto, { principal = null, sugerencias = null } = {}) {
  const crudo = c.unRenglon(texto);
  if (!crudo) return null;
  const limpio = sinHashtags(crudo), t = ' ' + norma(limpio) + ' ';
  return {
    pregunta: /[?¿]/.test(crudo),
    te_habla: TE_HABLA.test(t),
    niega: NIEGA.test(t),
    numero: /\d/.test(limpio),
    secreto: / (secret[oa]s?|ocult[oa]s?|escondid[oa]s?|verdad|trucos?|misterios?) /.test(t),
    emoji: /\p{Extended_Pictographic}/u.test(crudo),
    nombra: principal ? ficha.nombra(crudo, [principal]) : null,
    con_busqueda: Array.isArray(sugerencias) ? sugerencias.some(s => contiene(crudo, s && s.frase)) : null,
  };
}

// ---------- la primera frase de la voz y la miniatura (de la carpeta de entrega del video) ----------
// La primera frase de un texto, en un renglón. El punto de una cifra («3.5») no corta: solo el que va seguido de un espacio o del final.
function primeraFrase(texto) {
  const t = c.unRenglon(texto);
  if (!t) return null;
  const m = t.match(/^.*?[.?!…]+["»”)]*(?=\s|$)/);
  return m ? m[0] : t;
}
const textoDeSrt = srt => String(srt || '').replace(/\r/g, '').split(/\n{2,}/).map(b => b.split('\n').filter(l => l.trim() && !/^\s*\d+\s*$/.test(l) && !l.includes('-->')).join(' ')).filter(Boolean).join(' ');
const sinMarcas = t => String(t || '').replace(/^[\s>*_\-]+/, '').replace(/\*\*/g, '');
// Del guion: el renglón «**Gancho:** «…»»; si no lo trae, la fila «Gancho» de su tabla; y si no, lo primero de la «Narración seguida»
// (va al final porque a veces empieza con una nota que no es de la voz).
function fraseDelGuion(md) {
  const t = String(md || '').replace(/\r/g, '');
  const renglon = t.match(/^\*\*Gancho:\*\*\s*«([^»\n]+)»/m);
  if (renglon) return primeraFrase(renglon[1]);
  const fila = t.match(/^\|(?:[^|\n]*\|)?\s*\*\*Gancho[^*|\n]*\*\*\s*\|\s*([^|\n]+)\|/m);
  if (fila) return primeraFrase(sinMarcas(fila[1]));
  const narr = t.match(/^##+[ \t]*Narraci[oó]n seguida[^\n]*\n([\s\S]*?)(?=\n##+[ \t]|(?![\s\S]))/mi);
  const dicho = narr && narr[1].split('\n').map(sinMarcas).find(l => l.trim());
  return dicho ? primeraFrase(dicho) : null;
}
// La primera frase de la voz: de los subtítulos (lo que de verdad se dijo); si no hay, del guion; si no, de la ficha (lo que se planeó)
function ganchoDe({ srt = null, guion = null, ficha: deLaFicha = null } = {}) {
  for (const [de, frase] of [['subtitulos', primeraFrase(textoDeSrt(srt))], ['guion', fraseDelGuion(guion)], ['ficha', primeraFrase(deLaFicha)]]) if (frase) return { frase, de };
  return null;
}
// La idea de la miniatura es el nombre de su archivo («miniatura A - por dentro.jpg»). Con dos opciones en español guardadas no quedó
// anotado cuál se subió: no hay dato. Las copias en inglés no cuentan.
function miniaturaDe(archivos) {
  const suyas = (archivos || []).filter(n => /^miniatura\b.*\.(jpe?g|png|webp)$/i.test(String(n)) && !/\(ingl[eé]s\)/i.test(String(n)));
  if (suyas.length !== 1) return null;
  const idea = c.unRenglon(String(suyas[0]).replace(/\.[a-z]+$/i, '').replace(/^miniatura\s*[A-Z]?\s*-?\s*/i, ''));
  return idea ? { idea } : null;
}
// La carpeta de entrega de un video: la que dice nombres.json ("carpeta") o la que tiene de título el publicado en YouTube (igual, o uno
// empieza con el otro). Un título distinto no se adivina por parecido: ligar mal un video sería comparar con el guion de otro.
function carpetaDe(video, carpetas, nombres) {
  const yt = video && video.redes && video.redes.youtube;
  if (!yt || !Array.isArray(carpetas)) return null;
  const n = (nombres || []).find(x => x && x.carpeta && x.youtube != null && String(x.youtube) === String(yt.id));
  const dicha = n && carpetas.find(k => k && k.carpeta === n.carpeta);
  if (dicha) return dicha;
  const t = norma(sinHashtags(yt.titulo));
  if (!t) return null;
  const con = carpetas.map(k => [k, norma(sinHashtags(k && k.titulo))]).filter(x => x[1]);
  const igual = con.filter(x => x[1] === t);
  if (igual.length) return igual.length === 1 ? igual[0][0] : null;
  const empieza = con.filter(([, kt]) => Math.min(kt.length, t.length) >= LETRAS_MISMO_TITULO && (t.startsWith(kt + ' ') || kt.startsWith(t + ' ')));
  return empieza.length === 1 ? empieza[0][0] : null;
}
// Lo normal del canal en palabras de la primera frase: la mediana de los videos que la tienen (con menos de 5 no hay normal).
// «Corta» se mide contra eso y no contra un número fijo: con un corte escogido a ojo, moverlo una palabra cambiaba el resultado.
const cuantasPalabras = frase => norma(frase).split(' ').filter(Boolean).length;
function corteDeGancho(videos) {
  const n = (videos || []).filter(v => v && v.gancho && c.unRenglon(v.gancho.frase)).map(v => cuantasPalabras(v.gancho.frase));
  return n.length >= MIN_PARA_NORMAL ? c.mediana(n) : null;
}
// Lo que se lee de la primera frase de la voz y de la miniatura. Son del video: valen igual en las cuatro redes. Sin dato, null.
function rasgosDelVideo({ gancho = null, miniatura = null } = {}, { corte = null } = {}) {
  const f = c.unRenglon(gancho && gancho.frase), t = f ? ' ' + norma(f) + ' ' : null, idea = norma(miniatura && miniatura.idea);
  return { gancho_pregunta: f ? /[?¿]/.test(f) : null, gancho_te_habla: t ? TE_HABLA.test(t) : null, gancho_niega: t ? NIEGA.test(t) : null,
    gancho_corto: f && corte != null ? cuantasPalabras(f) < corte : null, mini_por_dentro: idea ? contiene(idea, 'por dentro') : null };
}

// La prueba exacta de Fisher, a dos lados: qué tan fácil sale por pura casualidad una tabla así de dispareja o más
const lnFact = (() => { const m = [0]; return n => { for (let i = m.length; i <= n; i++) m[i] = m[i - 1] + Math.log(i); return m[n]; }; })();
function fisher(a, b, c2, d) {
  const n = a + b + c2 + d;
  if (!n) return 1;
  const r1 = a + b, r2 = c2 + d, c1 = a + c2;
  const lnP = x => lnFact(r1) + lnFact(r2) + lnFact(c1) + lnFact(n - c1) - lnFact(n) - lnFact(x) - lnFact(r1 - x) - lnFact(c1 - x) - lnFact(r2 - c1 + x);
  const obs = lnP(a); let p = 0;
  for (let x = Math.max(0, c1 - r2); x <= Math.min(r1, c1); x++) if (lnP(x) <= obs + 1e-9) p += Math.exp(lnP(x));
  return Math.min(1, p);
}

// Rasgo por rasgo y red por red: de los videos que lo tienen y de los que no, cuántos le ganaron a lo normal del canal a los 3 días.
// Se propone solo con `min` videos o más del lado que conviene, `minSin` o más del otro, y una diferencia que no pueda ser casualidad.
function seRepite(videos, { min = MIN_COSTUMBRE, minSin = MIN_DEL_OTRO_LADO, p = P_CASUALIDAD } = {}) {
  const out = [], lado = l => ({ n: l.length, ganaron: l.filter(x => x.gano).length, mediana: l.length ? redondea(c.mediana(l.map(x => x.veces))) : null });
  for (const red of REDES) for (const rasgo of RASGOS) {
    const con = [], sin = [];
    for (const v of videos || []) {
      const x = v && v.redes && v.redes[red];
      if (!x || x.veces == null || !x.rasgos || typeof x.rasgos[rasgo] !== 'boolean') continue;
      (x.rasgos[rasgo] ? con : sin).push({ veces: x.veces, gano: typeof x.gano === 'boolean' ? x.gano : x.veces > 1 });   // aLos3 da «gano»; sin él, lo redondeado
    }
    if (!con.length && !sin.length) continue;
    const a = lado(con), b = lado(sin), casualidad = fisher(a.ganaron, a.n - a.ganaron, b.ganaron, b.n - b.ganaron);
    let sentido = null;
    if (casualidad < p && a.n && b.n) {
      const ta = a.ganaron / a.n, tb = b.ganaron / b.n;
      if (ta > tb && a.n >= min && b.n >= minSin) sentido = 'hacer';
      else if (tb > ta && b.n >= min && a.n >= minSin) sentido = 'evitar';
    }
    out.push({ rasgo, red, con: a, sin: b, casualidad, propuesta: !!sentido, sentido });
  }
  return out.sort((x, y) => (y.propuesta - x.propuesta) || (x.casualidad - y.casualidad));
}

// Una propuesta es costumbre solo si el usuario dijo que sí (datos/costumbres.json: { aprobadas: [{ rasgo, red, sentido, desde, dijo }], rechazadas: [...] })
function estadoDe(propuesta, costumbres) {
  const igual = k => k && k.rasgo === propuesta.rasgo && k.red === propuesta.red && k.sentido === propuesta.sentido;
  if (((costumbres && costumbres.aprobadas) || []).some(igual)) return 'costumbre';
  return ((costumbres && costumbres.rechazadas) || []).some(igual) ? 'no' : 'propuesta';
}

// ---------- juntar todo ----------
// Qué videos se leen de YouTube en una corrida: los que ya cumplieron 3 días y nunca se han leído (o solo antes de cumplirlos); luego los que quedaron con su
// búsqueda sin leer (falló o vino vacía); luego los que ya cumplieron 7 días y cuya última lectura es de antes del día 7 (YouTube tarda de
// 1 a 3 días en dar las palabras: las del día 3 salen incompletas); y, al final, los que se leyeron hace 14 días o más (las palabras
// siguen llegando). En los dos últimos grupos, primero el que lleva más tiempo sin leerse.
function pendientes(videos, { max = MAX_POR_CORRIDA, otraVez = null, ahoraMs = Date.now() } = {}) {
  const conYt = (videos || []).filter(v => v && v.redes && v.redes.youtube);
  if (otraVez) return conYt.filter(v => v.clave === otraVez);
  const maduros = conYt.filter(v => v.redes.youtube.madura), cuando = v => Date.parse(v.palabras.leido) || 0, masViejoPrimero = (x, y) => cuando(x) - cuando(y);
  // Una lectura de antes de que el video cumpliera 3 días (hecha a mano con --otra-vez) no cuenta como su lectura: va con los nunca leídos
  const publicado = v => Date.parse(v.redes.youtube.publicado || v.publicado), adelantada = v => !!v.palabras && cuando(v) < publicado(v) + HORAS_3_DIAS * H;
  const sinLeer = v => !v.palabras || adelantada(v), leidos = maduros.filter(v => !sinLeer(v) && !v.busqueda_falta), dia7 = v => publicado(v) + DIAS_SEGUNDA_LECTURA * 24 * H;
  const tempranos = leidos.filter(v => ahoraMs >= dia7(v) && cuando(v) < dia7(v)).sort(masViejoPrimero);   // sin fecha de publicado, dia7 es NaN y no entra
  const viejos = leidos.filter(v => !tempranos.includes(v) && ahoraMs - cuando(v) >= DIAS_RELEER * 24 * H).sort(masViejoPrimero);
  return [...maduros.filter(sinLeer), ...maduros.filter(v => !sinLeer(v) && v.busqueda_falta), ...tempranos, ...viejos].slice(0, max);
}

// Lo recién leído encima de lo guardado: lo que no se pudo leer conserva lo de antes, y una lista de palabras con menos vistas que la
// guardada no la pisa (las vistas por búsqueda solo crecen: si vienen menos, la lectura salió incompleta). `aviso` lo dice.
function conLoLeido(antes, nuevo) {
  const viejas = (antes && antes.busqueda) || null;
  const busqueda = nuevo && Array.isArray(nuevo.busqueda) ? ['ficha', 'llegada'].map(d => nuevo.busqueda.find(b => b.de_donde === d) || (viejas || []).find(b => b.de_donde === d)).filter(Boolean) : viejas;
  const pa = (antes && antes.palabras) || null, pn = (nuevo && nuevo.palabras) || null, total = p => (p && Number.isFinite(p.total) ? p.total : 0), pobre = !!(pa && pn && total(pn) < total(pa));
  return { palabras: pobre ? pa : pn || pa, busqueda, busqueda_falta: nuevo && typeof nuevo.busqueda_falta === 'boolean' ? nuevo.busqueda_falta : !!(antes && antes.busqueda_falta),
    aviso: pobre ? `las palabras vinieron con menos vistas que las guardadas (${total(pn)} contra ${total(pa)}): se dejaron las guardadas.` : null };
}

function arma({ ultima, nombres, csv, posiciones, privado, antes, fichas, carpetas, ahoraMs }) {
  const guardado = Object.fromEntries(((antes && antes.videos) || []).filter(v => v && v.clave).map(v => [v.clave, v]));
  const videos = aLos3(empareja(ultima, nombres), historiaDe(csv), ahoraMs, guardado);
  for (const v of videos) {   // primero la primera frase de todos: «corta» se mide contra lo normal del canal
    const f = fichaDe(v, fichas), k = carpetaDe(v, carpetas, nombres);
    v.carpeta = k ? k.carpeta : null; v.gancho = ganchoDe({ srt: k && k.srt, guion: k && k.guion, ficha: f && f.primera_frase }); v.miniatura = k ? miniaturaDe(k.miniaturas) : null;
  }
  const corte = corteDeGancho(videos);
  for (const v of videos) {
    const f = fichaDe(v, fichas), g = guardado[v.clave] || {};
    v.ficha = f ? f.carpeta : null;
    const delVideo = rasgosDelVideo(v, { corte });
    for (const r of REDES) {
      const x = v.redes[r]; if (!x) continue;
      x.rivales = SIN_COMPARAR.has(r) ? null : contraRivales(x.a3, posiciones && posiciones.redes && posiciones.redes[r] && posiciones.redes[r].tabla);
      x.rasgos = { ...rasgosDe(x.titulo, f ? { principal: f.principal, sugerencias: f.sugerencias } : {}), ...delVideo };
    }
    const pv = v.redes.youtube && ((privado && privado.videos) || []).find(p => p && p.id === v.redes.youtube.id);
    const b = pv && (Array.isArray(pv.fuentes) ? pv.fuentes : []).find(x => /b[uú]squeda de youtube/i.test((x && x.fuente) || ''));
    v.busqueda_pct = b && b.pct != null ? b.pct : null;
    // Un lugar guardado sin resultados (de: 0) no es una lectura: se quita y la búsqueda queda pendiente
    v.palabras = g.palabras || null; v.busqueda = g.busqueda ? g.busqueda.filter(b => b && b.de) : null; v.busqueda_falta = !!g.busqueda_falta || (g.busqueda || []).some(b => !(b && b.de));
    v.contra_ficha = f && v.palabras ? contraLaFicha(v.palabras.lista, f.frases) : null;
  }
  return videos;
}

// ---------- el resumen ----------
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function dia(cuando) {   // en hora del Pacífico
  const ms = typeof cuando === 'number' ? cuando : Date.parse(cuando);
  if (!Number.isFinite(ms)) return 'sin dato';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${Number(p.day)} ${MESES[Number(p.month) - 1]} ${p.year}`;
}
const miles = n => (n == null || !Number.isFinite(Number(n)) ? 'sin dato' : Number(n).toLocaleString('en-US'));
// Un texto para el resumen: en un renglón, sin barras (romperían las tablas) y sin lo que un visor tomaría por HTML o por código
// (los títulos y las búsquedas los escribió otra gente: un «<!--» escondería todo lo que sigue)
const limpia = t => c.unRenglon(String(t ?? '').replace(/\s*\|\s*/g, ' · ').replace(/</g, '‹').replace(/>/g, '›').replace(/`/g, "'"));
function diaHora(cuando) {   // en hora del Pacífico; sin fecha, lo dice
  const ms = Date.parse(cuando);
  if (!Number.isFinite(ms)) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${dia(ms)} a las ${p.hour}:${p.minute} ${/^p/i.test(p.dayPeriod) ? 'p.m.' : 'a.m.'}`;
}
// Cada cuántas veces saldría por pura casualidad una diferencia así o mayor si el rasgo no importara nada
const deCada100 = p => (p < 0.01 ? 'menos de 1 de cada 100' : Math.round(p * 100) + ' de cada 100');
// De Facebook, Instagram y TikTok la medición guarda solo el primer renglón del texto, hasta LETRAS_TEXTO letras
const DONDE = red => (red === 'youtube' ? 'el título' : 'el inicio del texto');
const ETIQUETAS = {
  pregunta: red => (red === 'youtube' ? ['es una pregunta', 'no es una pregunta'] : ['lleva una pregunta', 'no lleva una pregunta']),
  te_habla: () => ['te habla de tú («tu», «te», «ti»)', 'no te habla de tú (sin «tu», «te» ni «ti»)'],
  niega: () => ['lleva un «NO», un «nunca» o un «jamás»', 'no lleva un «NO», un «nunca» ni un «jamás»'],
  numero: () => ['lleva una cifra', 'no lleva una cifra'],
  secreto: () => ['promete un secreto («secreto», «oculto», «escondido», «la verdad», «truco», «misterio»)', 'no promete un secreto (sin «secreto», «oculto», «escondido», «la verdad», «truco» ni «misterio»)'],
  emoji: () => ['lleva un emoji', 'no lleva un emoji'],
  nombra: () => ['lleva la frase principal de su ficha', 'no lleva la frase principal de su ficha'],
  con_busqueda: () => ['lleva una búsqueda de las que sugiere YouTube', 'no lleva una búsqueda de las que sugiere YouTube'],
  // los del video (RASGOS_DEL_VIDEO) dicen ellos mismos de dónde salen: no llevan delante «el título» ni «el inicio del texto»
  gancho_pregunta: () => ['la primera frase de la voz es una pregunta', 'la primera frase de la voz no es una pregunta'],
  gancho_te_habla: () => ['la primera frase de la voz te habla de tú («tu», «te», «ti»)', 'la primera frase de la voz no te habla de tú (sin «tu», «te» ni «ti»)'],
  gancho_niega: () => ['la primera frase de la voz lleva un «no», un «nunca» o un «jamás»', 'la primera frase de la voz no lleva un «no», un «nunca» ni un «jamás»'],
  gancho_corto: () => ['la primera frase de la voz es más corta que lo normal del canal', 'la primera frase de la voz no es más corta que lo normal del canal'],
  mini_por_dentro: () => ['la miniatura enseña el aparato por dentro', 'la miniatura no enseña el aparato por dentro'],
};
const etiqueta = (rasgo, red, sentido) => (ETIQUETAS[rasgo] ? (RASGOS_DEL_VIDEO.includes(rasgo) ? '' : DONDE(red) + ' ') + ETIQUETAS[rasgo](red)[sentido === 'evitar' ? 1 : 0] : limpia(rasgo) + (sentido === 'evitar' ? ' (evitarlo)' : ''));
const DE_DONDE_GANCHO = { subtitulos: 'de sus subtítulos', guion: 'de su guion', ficha: 'de su ficha' };
const redDe = red => NOMBRE_RED[red] || limpia(red);
const ganaron = n => `${n} le ${n === 1 ? 'ganó' : 'ganaron'} a lo normal`;
function pruebaDe(r, sentido) {
  const [asi, no] = sentido === 'evitar' ? [r.sin, r.con] : [r.con, r.sin], med = x => (x.mediana == null ? 'sin dato' : x.mediana);
  return `de ${asi.n} videos así, ${ganaron(asi.ganaron)} (mediana: ${med(asi)} veces lo normal); ${no.n === 1 ? 'del único que no' : `de los ${no.n} que no`}, ${no.ganaron} (mediana: ${med(no)}). Si el rasgo no importara, una diferencia así saldría ${deCada100(r.casualidad)} veces.`;
}
function porQueNo(r) {
  if (!r.con.n || !r.sin.n) return `${r.con.n ? 'todos lo llevan' : 'ninguno lo lleva'}: no hay con qué comparar`;
  const ta = r.con.ganaron / r.con.n, tb = r.sin.ganaron / r.sin.n;
  if (ta === tb) return 'no hay diferencia';
  const [favor, otro] = ta > tb ? [r.con, r.sin] : [r.sin, r.con], lado = x => (x === r.con ? 'con el rasgo' : 'sin el rasgo'), van = x => (x.n === 1 ? 'va 1 video' : `van ${x.n} videos`), razones = [];
  if (!(r.casualidad < P_CASUALIDAD)) razones.push(r.casualidad >= 0.995 ? 'casi no hay diferencia' : 'la diferencia puede ser casualidad');
  if (favor.n < MIN_COSTUMBRE) razones.push(`${lado(favor)} ${van(favor)} y hacen falta ${MIN_COSTUMBRE}`);
  if (otro.n < MIN_DEL_OTRO_LADO) razones.push(`${lado(otro)} ${van(otro)} y hacen falta ${MIN_DEL_OTRO_LADO}`);
  return razones.join('; ') || 'la diferencia puede ser casualidad';
}

function enTexto({ aprendido, repetido, costumbres }) {
  const videos = (aprendido && aprendido.videos) || [], rep = repetido || [], falto = (aprendido && aprendido.falto) || [], L = [];
  const alFinal = () => { if (falto.length) L.push('', '## Lo que faltó leer', '', ...falto.map(x => '- ' + limpia(x))); return L.join('\n') + '\n'; };
  L.push('# Lo que se aprende de lo publicado', '', `Armado el ${dia(aprendido && aprendido.leido)} (hora del Pacífico).`);
  if (!videos.length) { L.push('', 'No hay videos medidos todavía.'); return alFinal(); }
  L.push('', 'A los 3 días de publicado, cada video se mira red por red: cuántas vistas llevaba, cuántas veces lo normal del canal es eso y qué lugar toma entre los videos del canal a esa misma edad. «Le gana a» dice a cuántas cuentas medidas del nicho supera con esas vistas; lo normal de ellas sale de videos con más días, así que esa comparación va en contra del canal, no a favor. Lo normal del canal mezcla todos sus videos medidos, los de ahora y los de hace semanas: si el canal cambió de tamaño, a un video viejo se le compara con una vara que no era la suya. En Instagram no se compara: de las otras cuentas solo se pueden leer las vistas con las de Facebook sumadas, y las tuyas aquí son solo de Instagram.',
    '', 'De YouTube se lee además con qué palabras llegó la gente desde su búsqueda y en qué lugar sale el video al buscar su frase. Facebook, Instagram y TikTok no dan ese dato. Las palabras son lo que alguien escribió en el buscador antes de ver el video; algunas no tienen que ver con él y no se sabe por qué le salió. El lugar al buscar se mira en la página pública de YouTube, sin sesión, solo entre Shorts y como se ve desde México: a cada persona YouTube le acomoda los resultados distinto.');
  const fu = (aprendido && aprendido.fuentes) || {}, de = (x, pre) => (diaHora(x) ? pre + diaHora(x) : 'sin fecha guardada'), sinMedir = (aprendido && aprendido.sin_medir) || [];
  L.push('', `De cuándo es cada dato: las vistas, de la medición ${de(fu.medicion, 'del ')}; la tabla de posiciones, ${de(fu.posiciones, 'del ')}; lo privado de YouTube, ${de(fu.privado, 'del ')} (horas del Pacífico).`);

  // lo que se repite
  const aprobadas = (costumbres && costumbres.aprobadas) || [], rechazadas = (costumbres && costumbres.rechazadas) || [], corte = corteDeGancho(videos);
  const nuevas = rep.filter(r => r.propuesta && estadoDe(r, costumbres) === 'propuesta'), resto = rep.filter(r => !r.propuesta && r.con.n && r.sin.n), solos = rep.filter(r => !r.propuesta && !(r.con.n && r.sin.n)).length;
  L.push('', '## Lo que se repite', '', `«Le ganó a lo normal» quiere decir que a los 3 días llevaba más vistas que la mitad de los videos del canal en esa red. Para proponer algo hacen falta ${MIN_COSTUMBRE} videos o más del lado al que le va mejor (con el rasgo o sin él), ${MIN_DEL_OTRO_LADO} o más del otro, y que una diferencia así salga por pura casualidad menos de ${Math.round(P_CASUALIDAD * 100)} de cada 100 veces (la cuenta dice cada cuánto saldría una diferencia igual o mayor si el rasgo no importara nada). En Facebook, Instagram y TikTok se mira solo el inicio del texto: su primer renglón, hasta ${LETRAS_TEXTO} letras, que es lo que guarda la medición. La primera frase de la voz sale de los subtítulos del video (o de su guion, si no tiene subtítulos) y la miniatura, del nombre de su archivo en la carpeta de entrega; un video con dos miniaturas guardadas no cuenta, porque no quedó anotado cuál se subió. Esos rasgos son del video: son los mismos en las cuatro redes, y lo que cambia es cómo le fue en cada una.${corte == null ? '' : ` «Más corta que lo normal» quiere decir con menos palabras que la mediana de las primeras frases de tus videos (hoy, ${corte} palabras).`}`);
  if (aprobadas.length) {
    L.push('', '### Ya son costumbre (con tu sí)', '');
    for (const k of aprobadas) {
      const r = rep.find(x => x.rasgo === k.rasgo && x.red === k.red);
      L.push(`- **${redDe(k.red)} — ${etiqueta(k.rasgo, k.red, k.sentido)}**${k.desde ? ` (desde el ${limpia(k.desde)})` : ''}: ${r ? pruebaDe(r, k.sentido) + (r.propuesta && r.sentido === k.sentido ? '' : ' Ojo: con los videos de ahora ya no pasa la prueba.') : 'con los videos de ahora no hay datos para volver a probarla.'}`);
    }
  }
  if (nuevas.length) L.push('', '### Se propone como costumbre (tú dices sí o no)', '', ...nuevas.map(r => `- **${redDe(r.red)} — ${etiqueta(r.rasgo, r.red, r.sentido)}:** ${pruebaDe(r, r.sentido)}`));
  else L.push('', aprobadas.length || rechazadas.length ? 'No hay propuestas nuevas.' : `Todavía nada pasa la prueba: hacen falta ${MIN_COSTUMBRE} videos o más con un mismo rasgo y una diferencia que casi nunca salga por casualidad.`);
  if (rechazadas.length) L.push('', '### Dijiste que no', '', ...rechazadas.map(k => `- ${redDe(k.red)} — ${etiqueta(k.rasgo, k.red, k.sentido)}${k.desde ? ` (${limpia(k.desde)})` : ''}`));
  if (resto.length || solos) L.push('', '### Lo que todavía no se puede decir');
  if (resto.length) {
    const cuantos = x => (x.n ? `${x.ganaron} de ${x.n}` : 'ninguno');
    L.push('', '| Red | Rasgo | Con el rasgo, le ganaron a lo normal | Sin el rasgo | Por casualidad saldría así | Por qué no se propone |', '|---|---|---|---|---|---|',
      ...resto.map(r => `| ${redDe(r.red)} | ${etiqueta(r.rasgo, r.red, 'hacer')} | ${cuantos(r.con)} | ${cuantos(r.sin)} | ${deCada100(r.casualidad)} | ${porQueNo(r)} |`));
  }
  if (solos) L.push('', solos === 1 ? 'Otro cruce no tiene con qué comparar (todos los videos llevan el rasgo o ninguno).' : `Otros ${solos} cruces no tienen con qué comparar (todos los videos llevan el rasgo o ninguno).`);
  L.push('', `Se miraron ${rep.length} cruces (un rasgo en una red). Entre tantos, alguno puede pasar la prueba por pura suerte: por eso cada propuesta es para probarla en los videos que siguen, no una regla. Nada se vuelve costumbre sin tu sí: dile a Claude «sí» o «no» a cada propuesta y queda anotado.`);

  // de un vistazo
  const celda = x => (!x ? 'no está' : x.veces != null ? x.veces + (x.veces === 1 ? ' vez' : ' veces') : x.a3 != null ? miles(x.a3) + ' vistas' : x.madura ? 'sin dato' : 'todavía no');
  L.push('', '## De un vistazo', '', 'Veces lo normal del canal a los 3 días, en cada red (1 es lo normal).', '', '| Video | Publicado | En YouTube | En Facebook | En Instagram | En TikTok |', '|---|---|---|---|---|---|',
    ...videos.map(v => `| ${limpia(v.nombre) || 'Video'} | ${dia(v.publicado)} | ${REDES.map(r => celda(v.redes && v.redes[r])).join(' | ')} |`));

  // video por video
  L.push('', '## Video por video');
  for (const v of videos) {
    const suyas = REDES.filter(r => v.redes && v.redes[r]), yt = v.redes && v.redes.youtube;
    if (!suyas.length) continue;
    L.push('', `### ${limpia(v.nombre) || 'Video'} — publicado el ${dia(v.publicado)}`, '', `«${limpia((yt || v.redes[suyas[0]]).titulo) || 'sin título'}»`, '');
    if (!suyas.some(r => v.redes[r].madura)) { L.push(`Todavía no cumple 3 días: se mira el ${dia(Date.parse(v.publicado) + HORAS_3_DIAS * H)}. Hoy lleva: ${suyas.map(r => `${redDe(r)} ${miles(v.redes[r].hoy)}`).join(', ')}.`); continue; }
    L.push('| Red | Vistas a los 3 días | Veces lo normal del canal | Lugar entre tus videos | Le gana a (cuentas del nicho) | Vistas hoy |', '|---|---|---|---|---|---|',
      ...suyas.map(r => { const x = v.redes[r]; return `| ${redDe(r)} | ${x.a3 != null ? miles(x.a3) : x.madura ? 'sin dato' : 'todavía no'} | ${x.veces ?? 'sin dato'} | ${x.lugar != null ? `${x.lugar} de ${x.de}` : 'sin dato'} | ${SIN_COMPARAR.has(r) ? 'no se compara' : x.rivales ? `${x.rivales.le_gana_a} de ${x.rivales.de}` : 'sin dato'} | ${miles(x.hoy)} |`; }), '');
    const sin3 = suyas.filter(r => v.redes[r].madura && v.redes[r].a3 == null);
    if (sin3.length) L.push(`- No hay lectura guardada de sus 3 días en ${sin3.map(redDe).join(', ')}: la medición de cada hora empezó después, tuvo un hueco o la copia de esta compu está atrasada (eso se corrige solo en la siguiente corrida).`);
    for (const r of suyas.filter(k => v.redes[k].ya_no_se_mide)) L.push(`- ${sinMedir.includes(r) ? `La medición de ${redDe(r)} no vino esta vez` : `${redDe(r)} ya no trae este video en su medición de cada hora (solo vienen los más nuevos)`}: sus vistas de «hoy» son la última lectura guardada${v.redes[r].hoy_leido ? ', del ' + dia(v.redes[r].hoy_leido) : ''}.`);
    if (v.gancho) L.push(`- Primera frase de la voz (${DE_DONDE_GANCHO[v.gancho.de] || 'sin fuente'}): «${limpia(v.gancho.frase)}»`);
    if (v.miniatura) L.push(`- Miniatura: «${limpia(v.miniatura.idea)}» (por el nombre de su archivo).`);
    if (v.carpeta === null && !v.gancho && !v.miniatura) L.push('- No se encontró su carpeta de entrega: falta su primera frase y su miniatura.');
    else if (v.carpeta && !(v.gancho && v.miniatura)) L.push(`- De su carpeta de entrega no se pudo leer ${[!v.gancho && 'la primera frase de la voz (no trae subtítulos ni guion)', !v.miniatura && 'la miniatura (hay varias guardadas, o ninguna, y no quedó anotado cuál se subió)'].filter(Boolean).join(' ni ')}.`);
    for (const b of v.busqueda || []) L.push(`- Al buscar «${limpia(b.frase)}» (${b.de_donde === 'ficha' ? 'la frase de su ficha' : 'la frase con que más llegó la gente'}) ${b.lugar != null ? `sale en el lugar ${b.lugar} de los primeros ${b.de}` : `no sale en los primeros ${b.de}`}.`);
    if (v.busqueda_falta) L.push('- Su lugar al buscar no se pudo ver la última vez (la página de resultados falló o vino vacía): se vuelve a intentar en la siguiente corrida.');
    // Las búsquedas de 1 o 2 vistas casi nunca tienen que ver con el video: solo se cuentan. YouTube da nada más las MAX_PALABRAS primeras.
    const todas = (v.palabras && v.palabras.lista) || [], buenas = todas.filter(p => p.vistas >= MIN_VISTAS_PALABRA), pocas = todas.length - buenas.length, tope = todas.length >= MAX_PALABRAS;
    if (buenas.length) L.push(`- Con qué palabras llegó la gente (búsqueda de YouTube, ${v.palabras.desde ? 'desde que se publicó' : `últimos ${v.palabras.dias || DIAS_PALABRAS} días`}${tope ? `; YouTube solo da las ${MAX_PALABRAS} que más vistas trajeron` : ''}): ${buenas.map(p => `«${limpia(p.palabra)}» (${miles(p.vistas)})`).join(' · ')}.${pocas === 1 ? ' Otra búsqueda trajo 1 o 2 vistas y no se enseña.' : pocas ? ` Otras ${pocas} búsquedas trajeron 1 o 2 vistas cada una y no se enseñan.` : ''}`);
    else if (v.palabras) L.push(`- Casi nadie llegó por la búsqueda de YouTube: ninguna búsqueda juntó ${MIN_VISTAS_PALABRA} vistas${pocas ? ` (hubo ${pocas} de 1 o 2 vistas)` : ''}.`);
    else if (yt && yt.madura) L.push('- Las palabras con que llegó la gente todavía no se han leído.');
    if (v.busqueda_pct != null) L.push(`- Por búsqueda llegó el ${v.busqueda_pct} % de sus vistas de YouTube.`);
    if (v.contra_ficha) {
      const cf = v.contra_ficha, fuera = (cf.fuera || []).filter(p => p.vistas >= MIN_VISTAS_PALABRA).slice(0, 5);
      L.push(`- De su ficha: ${(cf.de_la_ficha || []).map(f => (f.vistas ? `«${limpia(f.frase)}» trajo ${miles(f.vistas)} en ${f.busquedas} búsqueda${f.busquedas === 1 ? '' : 's'}` : `«${limpia(f.frase)}» ${tope ? `no está entre las ${MAX_PALABRAS} búsquedas que más vistas trajeron` : 'no trajo vistas'}`)).join('; ')}.${fuera.length ? ` Llegaron además con: ${fuera.map(p => `«${limpia(p.palabra)}» (${miles(p.vistas)})`).join(' · ')}.` : ''}`);
    }
  }
  return alFinal();
}

// ---------- lo que enseña el Studio ----------
// De lo aprendido solo pasa al Studio lo que se enseña en «¿Acierta?» (tablero.js lo mete en sus datos): cómo le fue a cada video a
// los 3 días en cada red, con qué palabras llegó la gente desde la búsqueda de YouTube y lo que se propone como costumbre.
// Sin ids ni textos de las redes. Las palabras las escribió otra gente: son datos, y la página las pinta como texto.
const MAX_VIDEOS_STUDIO = 30, PALABRAS_STUDIO = 3, LETRAS_PALABRA = 60;
function paraTablero({ aprendido, costumbres }) {
  if (!aprendido || !Array.isArray(aprendido.videos)) return null;
  const rep = Array.isArray(aprendido.repetido) ? aprendido.repetido : [];
  // «asi» son los videos que van como dice el texto (con el rasgo, o sin él si la costumbre es evitarlo); «no», los demás
  const cuenta = (r, sentido) => { const [asi, no] = sentido === 'evitar' ? [r.sin, r.con] : [r.con, r.sin]; return { asi: { n: asi.n, ganaron: asi.ganaron }, no: { n: no.n, ganaron: no.ganaron } }; };
  const propuestas = rep.filter(r => r.propuesta && estadoDe(r, costumbres) === 'propuesta').map(r => ({ red: r.red, texto: etiqueta(r.rasgo, r.red, r.sentido), ...cuenta(r, r.sentido) }));
  const yaCostumbre = ((costumbres && costumbres.aprobadas) || []).filter(k => k && k.rasgo && k.red).map(k => {
    const r = rep.find(x => x.rasgo === k.rasgo && x.red === k.red);
    return { red: k.red, texto: etiqueta(k.rasgo, k.red, k.sentido), vigente: !!(r && r.propuesta && r.sentido === k.sentido), ...(r ? cuenta(r, k.sentido) : {}) };
  });
  const corto = t => [...limpia(t)].slice(0, LETRAS_PALABRA).join('');
  const videos = aprendido.videos.filter(v => v && v.redes && REDES.some(r => v.redes[r]))
    .sort((a, b) => (Date.parse(b.publicado) || 0) - (Date.parse(a.publicado) || 0)).slice(0, MAX_VIDEOS_STUDIO).map(v => {
      const suyas = REDES.filter(r => v.redes[r]), pub = Date.parse(v.publicado);
      const buenas = ((v.palabras && v.palabras.lista) || []).filter(p => p && p.vistas >= MIN_VISTAS_PALABRA).sort((a, b) => b.vistas - a.vistas);
      return { nombre: limpia(v.nombre) || 'Video', publicado: v.publicado || null,
        se_mira: suyas.some(r => v.redes[r].madura) || !Number.isFinite(pub) ? null : new Date(pub + HORAS_3_DIAS * H).toISOString(),
        redes: Object.fromEntries(suyas.map(r => [r, { veces: v.redes[r].veces ?? null, madura: !!v.redes[r].madura }])),
        busqueda_pct: v.busqueda_pct ?? null,
        palabras: v.palabras ? buenas.slice(0, PALABRAS_STUDIO).map(p => ({ palabra: corto(p.palabra), vistas: p.vistas })) : null,
        palabras_mas: Math.max(0, buenas.length - PALABRAS_STUDIO),
        lugar: (v.busqueda || []).filter(b => b && b.de).map(b => ({ frase: corto(b.frase), lugar: b.lugar ?? null, de: b.de })) };
    });
  return { leido: aprendido.leido || null, minimo: MIN_COSTUMBRE, cruces: rep.length, propuestas, costumbres: yaCostumbre, videos };
}

// ---------- el programa ----------
function leeFichas() {
  let carpetas = [];
  try { carpetas = fs.readdirSync(DIR_FICHAS, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch { /* sin fichas todavía */ }
  return carpetas.map(k => ({ carpeta: k, decisiones: c.leeJ(path.join(DIR_FICHAS, k, 'decisiones.json'), null), datos: c.leeJ(path.join(DIR_FICHAS, k, 'datos.json'), null) })).filter(f => f.decisiones);
}

// Las carpetas de entrega (Atomic/videos/<nombre>/): el título que se entregó, los subtítulos, el guion y los nombres de sus miniaturas.
// Las que empiezan con «_» no son de un video. Lo que no se puede leer queda en null: no tumba nada.
function leeCarpetas(dir = DIR_VIDEOS) {
  const lista = d => { try { return fs.readdirSync(d); } catch { return []; } }, texto = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
  let nombres = [];
  try { nombres = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('_')).map(d => d.name); } catch { /* sin carpetas todavía */ }
  return nombres.map(k => {
    const d = path.join(dir, k), suyos = lista(d), dt = path.join(d, 'titulo descripcion y hashtags'), textos = lista(dt), dg = path.join(d, 'guion');
    const ft = textos.find(x => /^youtube\.txt$/i.test(x)) || textos.find(x => /t[ií]tulo/i.test(x) && !/reel|descripci[oó]n youtube/i.test(x)) || textos.find(x => /t[ií]tulo/i.test(x));
    const renglones = ft ? String(texto(path.join(dt, ft)) || '').split(/\r?\n/) : [], i = renglones.findIndex(l => /^T[IÍ]TULO/i.test(l.trim()));
    const fs_ = suyos.find(x => /\.es\.srt$/i.test(x)) || suyos.find(x => /\.srt$/i.test(x) && !/\.en\.srt$/i.test(x)), fg = lista(dg).find(x => /\.md$/i.test(x));
    return { carpeta: k, titulo: i >= 0 ? c.unRenglon(renglones.slice(i + 1).find(l => l.trim())) || null : null, srt: fs_ ? texto(path.join(d, fs_)) : null, guion: fg ? texto(path.join(dg, fg)) : null, miniaturas: lista(path.join(d, 'miniaturas')) };
  });
}

// Lo ya aprendido. Si el archivo no existe, todavía no hay nada (null). Si existe y no se puede leer (quedó cortado, vacío o con otra
// cosa), se detiene todo: tomarlo como «nada aprendido» borraría para siempre los videos que ya no se miden.
function leeGuardado(archivo) {
  let texto;
  try { texto = fs.readFileSync(archivo, 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return null; throw new Error(`${path.basename(archivo)} no se puede leer (${(e && e.code) || e}): no se tocó nada.`); }
  let j = null; try { j = JSON.parse(texto); } catch { /* dañado */ }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error(`${path.basename(archivo)} no se puede leer (está vacío o dañado): no se tocó nada. Restaura una copia buena (OneDrive guarda las versiones anteriores) o bórralo para empezar de cero.`);
  return j;
}
// Escribe completo en un archivo aparte y luego lo cambia de nombre: si algo se corta a la mitad, el bueno sigue entero
function guardaSeguro(archivo, texto) { const tmp = archivo + '.tmp'; fs.writeFileSync(tmp, texto); fs.renameSync(tmp, archivo); }

async function principal() {
  const args = process.argv.slice(2), tiene = f => args.includes(f), valor = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
  const ahoraMs = Date.now(), fichas = leeFichas(), falto = [], antes = leeGuardado(F_APRENDIDO);   // dañado: se detiene aquí, sin escribir nada
  const ultima = c.leeJ(path.join(DATOS, 'ultima.json'), null), nombres = c.leeJ(path.join(AQUI, 'nombres.json'), null);
  let csv = ''; try { csv = fs.readFileSync(path.join(DATOS, 'por_video.csv'), 'utf8'); } catch { falto.push('No se pudo leer la medición de cada hora (datos/por_video.csv): las vistas a los 3 días salen de lo guardado.'); }
  if (!ultima) falto.push('No se pudo leer la última medición (datos/ultima.json): se enseña lo guardado.');
  const sinMedir = ultima ? redesSinMedir(ultima) : [];
  for (const r of sinMedir) falto.push(`La medición de ${NOMBRE_RED[r]} no vino esta vez: de esa red se enseña lo guardado.`);
  const posiciones = c.leeJ(path.join(DATOS, 'posiciones.json'), null);
  if (!posiciones) falto.push('No hay tabla de posiciones (node posiciones.js): falta a cuántas cuentas del nicho les gana cada video.');
  const privado = c.leeJ(path.join(DATOS, 'youtube_privado.json'), null);
  const videos = arma({ ultima, nombres: nombres && nombres.videos, csv, posiciones, privado, antes, fichas, carpetas: leeCarpetas(), ahoraMs });
  let leidos = 0;
  if (!tiene('--sin-red')) {
    const lista = pendientes(videos, { max: Number(valor('--max')) || MAX_POR_CORRIDA, otraVez: valor('--otra-vez'), ahoraMs });
    if (valor('--otra-vez') && !lista.length) falto.push(`No hay un video de YouTube con el id «${valor('--otra-vez')}».`);
    const dep = { privado: a => ficha.corre(YT_PRIVADO, a, 2 * 60e3), yt: a => ficha.corre(YT, a), ahora: () => new Date().toISOString(), pausa: () => c.pausa(c.PAUSA_MS) };
    const r = await leeVarios(lista, v => fichaDe(v, fichas), dep);
    for (const v of videos) {
      const n = r.leidos.get(v.clave); if (!n) continue;
      if (n.palabras) leidos++;
      const { aviso, ...junto } = conLoLeido(v, n);
      Object.assign(v, junto);
      if (aviso) falto.push((v.nombre || v.clave) + ': ' + aviso);
      const f = fichaDe(v, fichas);
      v.contra_ficha = f && v.palabras ? contraLaFicha(v.palabras.lista, f.frases) : null;
    }
    falto.push(...r.falto);
  }
  const fuentes = { medicion: (ultima && ultima.leido) || null, posiciones: (posiciones && posiciones.leido) || null, privado: (privado && privado.leido) || null };
  const aprendido = { leido: new Date(ahoraMs).toISOString(), fuentes, sin_medir: sinMedir, falto, videos }, repetido = seRepite(videos), costumbres = c.leeJ(F_COSTUMBRES, null);
  const texto = enTexto({ aprendido, repetido, costumbres });
  if (tiene('--ver')) { console.log(texto); return; }
  guardaSeguro(F_APRENDIDO, JSON.stringify({ ...aprendido, repetido }, null, 1) + '\n');
  fs.mkdirSync(path.dirname(F_RESUMEN), { recursive: true });
  guardaSeguro(F_RESUMEN, texto);
  const con3 = videos.filter(v => REDES.some(r => v.redes[r] && v.redes[r].a3 != null)).length, nuevas = repetido.filter(r => r.propuesta && estadoDe(r, costumbres) === 'propuesta').length;
  console.log(`Aprendido: ${videos.length} videos (${con3} con sus 3 días medidos). Palabras leídas ahora: ${leidos}. Propuestas nuevas: ${nuevas}. Faltó: ${falto.length}.`);
  for (const x of falto) console.log('  - ' + x);
  console.log('Resumen: ' + F_RESUMEN);
}

module.exports = { historiaDe, aLasHoras, empareja, aLos3, contraRivales, lugarEnBusqueda, palabrasDe, contraLaFicha, fichaDe, frasesABuscar, leeVideo, leeVarios, rasgosDe, primeraFrase, ganchoDe, miniaturaDe, carpetaDe, corteDeGancho, rasgosDelVideo, leeCarpetas, fisher, seRepite, estadoDe, pendientes, conLoLeido, arma, enTexto, paraTablero, redesSinMedir, leeGuardado, guardaSeguro };
if (require.main === module) principal().catch(e => { console.error('aprende.js: ' + (e && e.message ? e.message : e)); process.exit(1); });
