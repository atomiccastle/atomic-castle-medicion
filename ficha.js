#!/usr/bin/env node
// La ficha SEO de un video (pieza 2 del sistema SEO, 22-dic-2026). Se arma ANTES del guion: junta cómo nombra y qué pregunta la
// gente sobre el aparato y cómo titularon y abrieron los cinco videos que más pegaron con ese tema. Con eso Claude escribe la
// propuesta (frase principal, tres títulos, dónde va cada palabra) y el usuario escoge el título y aprueba el estilo de la miniatura.
// No es una lista de reglas: enseña datos y avisa lo que no cumple; no corrige nada solo.
//
//   node ficha.js "<aparato>" --palabras "a,b" [--n <número del banco>] [--en "<nombre en inglés>"] [--palabras-en "x,y"]
//        lee YouTube con yt.js del skill crecimiento-canal (un comando a la vez), busca el tema en los videos ya medidos de las
//        cuentas del nicho en TikTok e Instagram, baja las portadas de los cinco y las pega lado a lado. Escribe la carpeta
//        analisis/crecimiento/fichas/<n>-<aparato>/ con datos.json, ficha.md y portadas.jpg.
//   node ficha.js <carpeta> --otra-vez   vuelve a leer todo con el aparato y las palabras ya guardados
//   node ficha.js <carpeta> --arma       vuelve a escribir ficha.md con decisiones.json, sin leer nada de internet
//   node ficha.js <carpeta> --portadas   solo vuelve a bajar y pegar las portadas de los cinco de ahora
//   --ver                                enseña la ficha en la consola sin guardarla (con --portadas sí baja las imágenes)
//
// decisiones.json (lo escribe Claude, lo que es de criterio): { frase_principal, por_que, secundarias: [], titulos: [{ titulo, por_que }],
//   titulo_escogido: 1|2|3|null, primera_frase, letrero, miniatura_texto, miniatura_propuesta, miniatura_estilo (lo aprueba el usuario),
//   descripcion (la primera línea de la de YouTube), texto_corto (el de Facebook, Instagram y TikTok),
//   hashtags: { youtube: [], cortas: [] }, etiquetas: [], no_son: [ids que la búsqueda trajo y no son del tema], aperturas: { id: 'frase' } }
// Pruebas: node --test pruebas/ficha.cjs
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const c = require('./nicho_comun.js');

const AQUI = __dirname, DATOS = path.join(AQUI, 'datos'), DIR_FICHAS = path.join(AQUI, '..', 'analisis', 'crecimiento', 'fichas');
const YT = 'C:/Users/ev3re/.claude/skills/crecimiento-canal/scripts/yt.js';
const MAGICK = 'C:/Users/ev3re/Documents/VideoHub/films/tools/imagemagick/magick.exe';
const MAX_TITULO = 100, MAX_HASHTAGS = 5, MAX_ETIQUETAS = 500, CUANTOS = 5, MAX_VARIANTES = 4, MIN_VISTAS = 10000, MAX_TEXTO_CORTO = 200, PROPIO = 'Atomic Castle';

// ---------- nombrar el aparato ----------
const norma = t => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Cada palabra de la variante vale en singular y en plural («nivel láser» nombra «niveles láser»); las de 3 letras o menos, tal cual.
const flexible = w => (w.length <= 3 ? w : w.endsWith('s') ? w.slice(0, -1) + 's?' : w + '(?:e?s)?');
const patron = frase => { const p = norma(frase).split(' ').filter(Boolean); return p.length ? new RegExp('(?:^| )' + p.map(flexible).join(' ') + '(?: |$)') : null; };
function nombra(texto, palabras) {
  const t = norma(texto);
  return !!t && (palabras || []).some(p => { const r = patron(p); return !!r && r.test(t); });
}
const contiene = (texto, frase) => { const f = norma(frase); return !!f && (' ' + norma(texto) + ' ').includes(' ' + f + ' '); };

function deLaGente(sugerencias, palabras) {
  const vistos = new Set(), out = [];
  for (const s of sugerencias || []) { const k = norma(s); if (!k || vistos.has(k) || !nombra(s, palabras)) continue; vistos.add(k); out.push(s); }
  return out;
}

// [{ busqueda, lista }] → [{ busqueda, lugar, frase }], cada frase una sola vez (la primera búsqueda que la trajo)
function planas(sugerencias) {
  const vistos = new Set(), out = [];
  for (const s of sugerencias || []) (s.lista || []).forEach((frase, i) => { const k = norma(frase); if (!k || vistos.has(k)) return; vistos.add(k); out.push({ busqueda: s.busqueda, lugar: i + 1, frase }); });
  return out;
}

// En qué idioma está un título cuando nadie lo dijo: por sus palabras de relleno. 'pt' es portugués (se parece al español y no lo es);
// null, cuando no se puede saber.
const MARCA_PT = /[ãõçêôâ]/i, PALABRAS_PT = new Set('voce voces nao uma muito isso pra sao sem mais melhor melhores linhas ferramenta ferramentas'.split(' '));
const PALABRAS_ES = new Set('el la los las un una unos unas de del que por para con como es su sus tu tus se lo al y porque asi dentro adentro esto este esta solo sin mas cada cuando donde'.split(' '));
const PALABRAS_EN = new Set('the an of how why what is are it its your you this that with inside works work does and to for when where from'.split(' '));
function idiomaDeTitulo(titulo) {
  const crudo = String(titulo ?? ''), w = norma(crudo).split(' ').filter(Boolean);
  if (!w.length) return null;
  if (MARCA_PT.test(crudo) || w.some(x => PALABRAS_PT.has(x))) return 'pt';
  const es = w.filter(x => PALABRAS_ES.has(x)).length + (/[ñ¿¡áéíóú]/i.test(crudo) ? 1 : 0), en = w.filter(x => PALABRAS_EN.has(x)).length;
  return es > en ? 'es' : en > es ? 'en' : null;
}

// ---------- los que más pegaron ----------
// De la salida de «yt.js tema»: primero los de español que nombran el aparato, por veces lo normal de su canal (sin dato, al final);
// luego los de inglés (cuentan los de 10 mil vistas o más; los demás solo rellenan). Fuera: el canal propio, los repetidos y los que Claude marcó como «no son».
// «otros»: más candidatos con la misma forma (los guardados del nicho, con su idioma, y las búsquedas extra, sin idioma: esas valen
// como español si nombran el aparato en español y, si no, como inglés si lo nombran en inglés). El idioma que ya se sabe de un
// video manda; si no se sabe, lo dice su título: uno en inglés o en portugués no entra como español aunque lleve la palabra, y uno
// que nombra el aparato igual en los dos idiomas y no deja saber cuál es queda con idioma «sin dato» (null). «frescos»: los
// números recién leídos de cada video ({ id: { vistas, veces, segundos } }), que mandan sobre los de la búsqueda.
function losQueMasPegaron(tema, { palabras = [], palabrasEn = [], n = CUANTOS, propio = PROPIO, noSon = [], otros = [], frescos = {} } = {}) {
  const t = tema || {}, fuera = new Set(noSon || []), vistos = new Set(), en = palabrasEn || [], mas = otros || [];
  const orden = (a, b) => (b.veces ?? -1) - (a.veces ?? -1) || (b.vistas || 0) - (a.vistas || 0);
  const sabido = new Map(mas.filter(o => o && o.id && (o.idioma === 'es' || o.idioma === 'en')).map(o => [o.id, o.idioma]));
  const sabe = v => (v.idioma === 'es' || v.idioma === 'en' ? v.idioma : sabido.get(v.id) || null), enEspanol = v => nombra(v.titulo, palabras), enIngles = v => en.length > 0 && nombra(v.titulo, en);
  const toma = (listas, idiomaDe, vale) => {
    const out = [];
    for (const l of listas) for (const v of l || []) {
      if (!v || !v.id || vistos.has(v.id) || fuera.has(v.id) || norma(v.canal) === norma(propio) || !vale(v)) continue;
      vistos.add(v.id);
      const fr = (frescos || {})[v.id] || {}, segundos = fr.segundos ?? v.segundos ?? null;
      out.push({ id: v.id, titulo: c.unRenglon(v.titulo), canal: c.unRenglon(v.canal), suscriptores: v.suscriptores ?? null, vistas: fr.vistas ?? v.vistas ?? null, veces: fr.veces ?? v.outlier ?? null, publicado: String(v.publicado || '').slice(0, 10) || null, segundos, idioma: idiomaDe(v),
        enlace: (segundos != null && segundos > 180 ? 'https://www.youtube.com/watch?v=' : 'https://www.youtube.com/shorts/') + v.id });
    }
    return out.sort(orden);
  };
  const esEspanol = v => { if (!enEspanol(v)) return false; const s = sabe(v); if (s) return s === 'es'; const i = idiomaDeTitulo(v.titulo); return i === 'es' || (i == null && !enIngles(v)); };
  const es = toma([t.en_los_canales_del_nicho, t.youtube_este_mes, t.youtube_mas_vistos_del_anio, mas], () => 'es', esEspanol);
  const esIngles = v => { if (!enIngles(v)) return false; const s = sabe(v); return s ? s === 'en' : idiomaDeTitulo(v.titulo) !== 'pt'; };
  const ingles = toma([t.en_ingles], () => 'en', v => !en.length || nombra(v.titulo, en))
    .concat(toma([t.en_los_canales_del_nicho, t.youtube_este_mes, t.youtube_mas_vistos_del_anio, mas], v => (sabe(v) === 'en' || idiomaDeTitulo(v.titulo) === 'en' || !enEspanol(v) ? 'en' : null), esIngles)).sort(orden);
  // Con menos de MIN_VISTAS, las «veces lo suyo» de un canal chiquito no dicen nada: esos van al final, por vistas
  const fuerte = g => (g.vistas || 0) >= MIN_VISTAS, flojos = l => l.filter(g => !fuerte(g)).sort((a, b) => (b.vistas || 0) - (a.vistas || 0));
  return [...es.filter(fuerte), ...ingles.filter(fuerte), ...flojos(es), ...flojos(ingles)].slice(0, n);
}

// El tema en los videos de rivales que ya están guardados en la compu (datos/rivales.json y datos/shorts_nicho.json): lo más
// reciente manda si un video sale dos veces. Cada uno se compara con las palabras de su idioma.
function delNicho(palabras, palabrasEn, shorts, rivales) {
  const m = new Map(), r = rivales || {}, canales = r.canales || [], pon = x => { if (x.id && !m.has(x.id)) m.set(x.id, x); };
  for (const x of [...(r.recientes || []), ...(r.virales || [])]) pon({ id: x.id, titulo: x.titulo, canal: x.canal, suscriptores: null, vistas: x.vistas ?? null, outlier: x.outlier ?? null, publicado: String(x.publicado || '').slice(0, 10) || null, segundos: x.dur ?? null, idioma: x.idioma === 'en' ? 'en' : 'es' });
  for (const x of r.catalogo || []) { const k = canales[x.c] || {}; pon({ id: x.id, titulo: x.t, canal: k.nombre || '', suscriptores: k.subs ?? null, vistas: x.v ?? null, outlier: x.o ?? null, publicado: x.p || null, segundos: null, idioma: k.idioma === 'en' ? 'en' : 'es' }); }
  for (const [id, x] of Object.entries(shorts || {})) pon({ id, titulo: x.t, canal: x.canal, suscriptores: null, vistas: x.v ?? null, outlier: x.o ?? null, publicado: x.p || null, segundos: null, idioma: x.idioma === 'en' ? 'en' : 'es' });
  return [...m.values()].filter(v => nombra(v.titulo, v.idioma === 'en' ? palabrasEn : palabras));
}

// Qué forma de decirlo conviene: la que más títulos en español usan; luego la que más sugiere YouTube; luego el orden en que se dieron.
function variantes(palabras, sugerencias, ganadores) {
  return (palabras || []).map((frase, i) => {
    const sug = (sugerencias || []).filter(s => nombra(s.frase, [frase])), tit = (ganadores || []).filter(g => g.idioma === 'es' && nombra(g.titulo, [frase]));
    return { frase, en_sugerencias: sug.length, lugar: sug.length ? Math.min(...sug.map(s => s.lugar)) : null, en_titulos: tit.length, vistas: tit.reduce((a, g) => a + (g.vistas || 0), 0), i };
  }).sort((a, b) => b.en_titulos - a.en_titulos || b.en_sugerencias - a.en_sugerencias || a.i - b.i).map(({ i, ...v }) => v);
}

const hashtagsDe = texto => { const vistos = new Set(); return (String(texto ?? '').match(/#[\p{L}\p{N}_]+/gu) || []).filter(h => { const k = norma(h); if (!k || vistos.has(k)) return false; vistos.add(k); return true; }); };

// En cuántos videos sale cada hashtag o etiqueta (una vez por video), de más a menos
function cuenta(listas) {
  const m = new Map();
  for (const l of listas || []) {
    const enEste = new Set();
    for (const x of l || []) { const k = norma(x); if (!k || enEste.has(k)) continue; enEste.add(k); if (!m.has(k)) m.set(k, { texto: x, veces: 0 }); m.get(k).veces++; }
  }
  return [...m.values()].sort((a, b) => b.veces - a.veces);
}

// Lo que ya subieron del tema las cuentas medidas del nicho (datos/nicho_tiktok.json y datos/nicho_instagram.json)
function enOtrasRedes(palabras, tiktok, instagram, n = CUANTOS) {
  const nombres = j => new Map(((j && j.cuentas) || []).map(x => [x.u, x.nombre || x.u])), nt = nombres(tiktok), ni = nombres(instagram), out = [];
  const corto = t => { const x = c.unRenglon(t); return [...x].length > 160 ? [...x].slice(0, 160).join('') + '…' : x; };
  for (const v of (tiktok && tiktok.videos) || []) if (nombra(v.titulo, palabras)) out.push({ red: 'TikTok', cuenta: nt.get(v.cuenta) || v.cuenta, titulo: corto(v.titulo), vistas: v.vistas ?? null, veces: v.veces ?? null, enlace: 'https://www.tiktok.com/@' + v.cuenta + '/video/' + v.id });
  for (const r of (instagram && instagram.reels) || []) if (nombra(r.texto, palabras)) out.push({ red: 'Instagram', cuenta: ni.get(r.cuenta) || r.cuenta, titulo: corto(r.texto), vistas: r.vistas ?? null, veces: r.veces ?? null, enlace: r.enlace || '' });
  return out.sort((a, b) => (b.veces ?? -1) - (a.veces ?? -1) || (b.vistas || 0) - (a.vistas || 0)).slice(0, n);
}

// La primera frase de lo que dice un video; si es muy corta se le suma la siguiente; sin puntos, las primeras 25 palabras.
function apertura(texto, tope = 25) {
  const t = c.unRenglon(texto); if (!t) return null;
  const frases = t.split(/(?<=[.!?…])\s+/);   // solo corta donde el punto va seguido de un espacio: «2.5» y «EE.UU.» quedan enteros
  let out = '';
  for (const fr of frases) { out = (out + ' ' + fr.trim()).trim(); if (out.split(' ').length >= 6) break; }
  const p = out.split(' ');
  return p.length > 30 ? p.slice(0, tope).join(' ') + '…' : out;
}

// ---------- los datos al lado de cada título ----------
const VACIAS = new Set(['como', 'para', 'porque', 'esto', 'esta', 'este', 'cuando', 'donde', 'desde', 'sobre', 'entre', 'with', 'this', 'that', 'what', 'your', 'from', 'have', 'does']);
const deFondo = t => new Set(norma(t).split(' ').filter(w => w.length >= 4 && !VACIAS.has(w)).map(w => w.replace(/s$/, '')));
function datosDeTitulo(titulo, { principal, palabras = [], sugerencias = [], ganadores = [] } = {}) {
  const delAparato = new Set([principal, ...(palabras || [])].flatMap(x => [...deFondo(x)])), sinAparato = x => new Set([...deFondo(x)].filter(w => !delAparato.has(w)));
  const t = c.unRenglon(titulo), letras = [...t].length, mias = sinAparato(t), vistas = new Set(), busquedas = [];
  for (const s of sugerencias || []) { const k = norma(s.frase); if (!k || vistas.has(k) || (!s.pregunta && k === norma(s.busqueda)) || !contiene(t, s.frase)) continue; vistas.add(k); busquedas.push(s.pregunta ? { frase: s.frase, lugar: s.lugar, pregunta: true } : { frase: s.frase, lugar: s.lugar, busqueda: s.busqueda }); }
  let parecido = null, mejor = 1;   // parecerse es compartir 2 palabras de fondo o más, sin contar las del nombre del aparato
  for (const g of ganadores || []) { const comunes = [...sinAparato(g.titulo)].filter(w => mias.has(w)).length; if (comunes > mejor) { mejor = comunes; parecido = { titulo: g.titulo, canal: g.canal, vistas: g.vistas ?? null, veces: g.veces ?? null }; } }
  return { letras, cabe: letras <= MAX_TITULO, lleva_principal: !!c.unRenglon(principal) && nombra(t, [principal]), busquedas, parecido };
}

// Avisa; no corrige. Los topes: título de 100 letras, 5 hashtags por red, 500 letras de etiquetas.
function avisosDe(d) {
  if (!d) return [];
  const a = [], p = c.unRenglon(d.frase_principal), tit = d.titulos || [], lleva = t => nombra(t, [p]), h = d.hashtags || {};
  if (!p) a.push('Falta escoger la frase principal.');
  if (tit.length !== 3) a.push(`Van ${tit.length} de los tres títulos.`);
  tit.forEach((t, i) => {
    const x = c.unRenglon(t && t.titulo), n = [...x].length;
    if (p && !lleva(x)) a.push(`El título ${i + 1} no lleva la frase principal («${p}»).`);
    if (n > MAX_TITULO) a.push(`El título ${i + 1} pasa de ${MAX_TITULO} letras (${n}).`);
  });
  for (const [campo, nombre] of [['primera_frase', 'La primera frase de la voz'], ['letrero', 'El letrero en pantalla'], ['miniatura_texto', 'El texto de la miniatura'], ['descripcion', 'La primera línea de la descripción'], ['texto_corto', 'El texto corto de Facebook, Instagram y TikTok']])
    if (p && c.unRenglon(d[campo]) && !lleva(d[campo])) a.push(`${nombre} no lleva la frase principal («${p}»).`);
  const corto = [...c.unRenglon(d.texto_corto)].length;
  if (corto > MAX_TEXTO_CORTO) a.push(`El texto corto tiene ${corto} letras; el máximo es ${MAX_TEXTO_CORTO}.`);
  if ((h.youtube || []).length > MAX_HASHTAGS) a.push(`YouTube lleva ${h.youtube.length} hashtags; el máximo es ${MAX_HASHTAGS} contando #Shorts.`);
  if ((h.cortas || []).length > MAX_HASHTAGS) a.push(`Facebook, Instagram y TikTok llevan ${h.cortas.length} hashtags; el máximo es ${MAX_HASHTAGS}.`);
  const e = (d.etiquetas || []).join(',').length;
  if (e > MAX_ETIQUETAS) a.push(`Las etiquetas suman ${e} letras; el máximo es ${MAX_ETIQUETAS}.`);
  return a;
}

// ---------- la ficha en texto ----------
const num = n => (n == null ? 'sin dato' : Math.round(n).toLocaleString('en-US'));
const nom = s => c.unRenglon(s).replace(/\s*\|\s*/g, ' · ');
const fecha = iso => (iso ? new Date(iso).toLocaleString('es-MX', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' (hora del Pacífico)' : 'sin dato');
const lista = (a, sep = ' · ') => (a || []).map(nom).filter(Boolean).join(sep);
const dura = s => (s == null ? 'sin dato' : Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0'));
const losDe = (d, dec, n) => losQueMasPegaron(d.tema, { palabras: d.palabras || [], palabrasEn: d.palabras_en, noSon: dec && dec.no_son, otros: [...(d.del_nicho || []), ...(d.buscados || [])], frescos: d.videos, ...(n ? { n } : {}) });
const conVeces = x => `${num(x.vistas)} vistas` + (x.veces != null ? `, ${x.veces} veces lo suyo` : '');

function enTexto({ datos, decisiones }) {
  const d = datos || {}, dec = decisiones || {}, L = [], palabras = d.palabras || [], sug = planas(d.sugerencias);
  const cinco = losDe(d, dec);
  const p = c.unRenglon(dec.frase_principal), tit = dec.titulos || [], hayPropuesta = !!(p || tit.length);
  // Lo que un título puede llevar: lo que YouTube sugiere y, además, las preguntas de la gente
  const yaEsta = new Set(sug.map(s => norma(s.frase))), buscan = sug.concat(deLaGente(d.preguntas, palabras).map((frase, i) => ({ pregunta: true, lugar: i + 1, frase })).filter(x => !yaEsta.has(norma(x.frase))));
  L.push(`# Ficha SEO: ${nom(d.aparato)}`, '');
  L.push([d.n != null ? `Tema ${d.n} del banco` : '', `Armada el ${fecha(d.armado)}`].filter(Boolean).join(' · '), '');
  L.push(`Formas de decirlo que se buscaron: ${lista(palabras) || 'sin dato'}.` + ((d.palabras_en || []).length ? ` En inglés: ${lista(d.palabras_en)}.` : ''), '');
  L.push('Las palabras sirven para que cada red entienda de qué trata el video. El tema y los primeros segundos siguen decidiendo si se ve.', '');

  L.push(dec.titulo_escogido ? '## Lo decidido' : '## Lo que se propone', '');
  if (!hayPropuesta) L.push('Falta la propuesta: la frase principal, los tres títulos y dónde va cada palabra. La escribe Claude con los datos de abajo.', '');
  else {
    L.push(`**Frase principal:** ${p ? `«${nom(p)}»` : 'falta'}` + (dec.por_que ? ` — ${nom(dec.por_que)}` : ''), '');
    if ((dec.secundarias || []).length) L.push(`**Secundarias:** ${lista(dec.secundarias)}`, '');
    L.push('### Tres títulos para escoger', '', '| # | Título | Letras | Lleva la frase principal | Búsquedas de la gente que contiene |', '|---|---|---|---|---|');
    const parecidos = [];
    tit.forEach((t, i) => {
      const x = datosDeTitulo(t && t.titulo, { principal: p, palabras: [...palabras, ...(d.palabras_en || [])], sugerencias: buscan, ganadores: cinco });
      const busq = x.busquedas.map(b => `«${nom(b.frase)}» (` + (b.pregunta ? 'pregunta de las que sugiere YouTube)' : `sugerencia ${b.lugar} de «${nom(b.busqueda)}»)`)).join('; ') || 'ninguna';
      if (x.parecido) parecidos.push(`El título ${i + 1} se parece al de ${nom(x.parecido.canal)} («${nom(x.parecido.titulo)}», ${[`${num(x.parecido.vistas)} vistas`, x.parecido.veces != null ? `${x.parecido.veces} veces lo suyo` : ''].filter(Boolean).join(', ')}).`);
      L.push(`| ${i + 1} | ${nom(t && t.titulo)} | ${x.letras} | ${x.lleva_principal ? 'sí' : 'no'} | ${busq} |`);
    });
    L.push('');
    if (parecidos.length) L.push(...parecidos, '');
    tit.forEach((t, i) => { if (t && t.por_que) L.push(`${i + 1}. ${nom(t.por_que)}`); });
    if (tit.some(t => t && t.por_que)) L.push('');
    const esc = tit[dec.titulo_escogido - 1];
    L.push(esc ? `**Escogido: el ${dec.titulo_escogido}.** ${nom(esc.titulo)}` : 'Falta que escojas el título.', '');
    const donde = [['Primera frase de la voz', dec.primera_frase], ['Letrero en pantalla', dec.letrero], ['Texto de la miniatura', dec.miniatura_texto]].filter(x => c.unRenglon(x[1])).map(x => `- ${x[0]}: «${nom(x[1])}»`);
    donde.push('- Primera línea de la descripción de YouTube: ' + (c.unRenglon(dec.descripcion) ? `«${nom(dec.descripcion)}»` : 'falta (lleva la frase principal; la descripción completa se escribe después del guion)'));
    if (c.unRenglon(dec.texto_corto)) donde.push(`- Texto corto de Facebook, Instagram y TikTok: «${nom(dec.texto_corto)}»`);
    const h = dec.hashtags || {};
    if ((h.youtube || []).length) donde.push(`- Hashtags de YouTube: ${lista(h.youtube, ' ')}`);
    if ((h.cortas || []).length) donde.push(`- Hashtags de Facebook, Instagram y TikTok: ${lista(h.cortas, ' ')}`);
    if ((dec.etiquetas || []).length) donde.push(`- Etiquetas de YouTube: ${lista(dec.etiquetas, ', ')}`);
    if (donde.length) L.push('### Dónde va cada palabra', '', ...donde, '');
    L.push('### Miniatura', '');
    if (dec.miniatura_propuesta && !dec.miniatura_estilo) L.push(`Estilo que se propone: ${nom(dec.miniatura_propuesta)}`, '');
    L.push(dec.miniatura_estilo ? `Estilo de la miniatura aprobado: ${nom(dec.miniatura_estilo)}` : 'Falta que apruebes el estilo de la miniatura (las portadas de los que van arriba están abajo).', '');
    const avisos = avisosDe(dec);
    if (avisos.length) L.push('### Avisos', '', ...avisos.map(x => `- ${x}`), '');
  }

  // Las portadas guardadas son de ciertos cinco (portadas_de): si ya no son los de la tabla, no se enseña una imagen que no corresponde
  const lasMismas = !d.portadas_de || (d.portadas_de.length === cinco.length && d.portadas_de.every((id, i) => cinco[i].id === id));
  if (cinco.length) L.push('## Las portadas de los que van arriba', '', !d.portadas ? 'No se pudieron juntar las portadas.' : lasMismas ? `![Las portadas, de izquierda a derecha en el orden de la tabla](${d.portadas})` : 'Las portadas guardadas ya no corresponden a estos cinco: hay que volver a bajarlas (node ficha.js <carpeta> --portadas).', '');

  L.push('## Cómo le dice la gente', '', '| Forma de decirlo | De los cinco, títulos en español que la usan | Vistas de esos títulos | Sugerencias de YouTube que la llevan |', '|---|---|---|---|');
  for (const v of variantes(palabras, sug, cinco)) L.push(`| ${nom(v.frase)} | ${v.en_titulos} | ${num(v.vistas)} | ${v.en_sugerencias} |`);
  L.push('', 'Lo que YouTube sugiere al escribirlo:', '');
  for (const s of d.sugerencias || []) L.push(`- «${nom(s.busqueda)}»: ${lista(deLaGente(s.lista, palabras)) || 'nada que nombre el aparato'}`);
  if (!(d.sugerencias || []).length) L.push('- sin dato');
  L.push('');

  const preguntas = deLaGente(d.preguntas, palabras);
  L.push('## Qué pregunta la gente', '', ...(preguntas.length ? preguntas.map(x => `- ${nom(x)}`) : ['YouTube no sugirió preguntas que nombren el aparato.']), '');

  L.push('## Los cinco que más pegaron', '');
  if (!cinco.length) L.push('No salió ningún video de este tema.', '');
  else {
    if (!cinco.some(g => g.idioma === 'es')) L.push('En la búsqueda no salió ninguno en español: los de abajo son de inglés' + (cinco.some(g => g.idioma == null) ? ' o no se supo su idioma.' : '.'), '');
    L.push('Van por veces lo normal de su canal, primero los de español; los de menos de 10 mil vistas van al final.', '');
    L.push('| # | Título | Canal | Vistas | Veces lo normal de su canal | Dura | Publicado | Idioma |', '|---|---|---|---|---|---|---|---|');
    cinco.forEach((g, i) => L.push(`| ${i + 1} | ${nom(g.titulo)} | ${nom(g.canal)} | ${num(g.vistas)} | ${g.veces ?? 'sin dato'} | ${dura(g.segundos)} | ${g.publicado || 'sin dato'} | ${g.idioma === 'es' ? 'español' : g.idioma === 'en' ? 'inglés' : 'sin dato'} |`));
    L.push('');
    const abre = { ...(d.aperturas || {}), ...(dec.aperturas || {}) }, det = d.videos || {};
    cinco.forEach((g, i) => {
      const v = det[g.id] || {};
      L.push(`${i + 1}. ${nom(g.titulo)} — ${g.enlace}`, `   - Cómo abre: ${c.unRenglon(abre[g.id]) ? `«${nom(abre[g.id])}»` : 'sin dato'}`);
      if ((v.hashtags || []).length) L.push(`   - Hashtags: ${lista(v.hashtags, ' ')}`);
      if ((v.etiquetas || []).length) L.push(`   - Etiquetas: ${lista(v.etiquetas, ', ')}`);
    });
    L.push('');
    const hs = cuenta(cinco.map(g => (det[g.id] || {}).hashtags)), es = cuenta(cinco.map(g => (det[g.id] || {}).etiquetas));
    if (hs.length) L.push(`Hashtags que más usan: ${hs.slice(0, 12).map(x => `${nom(x.texto)} (${x.veces})`).join(' · ')}`, '');
    if (es.length) L.push(`Etiquetas que más usan: ${es.slice(0, 15).map(x => `${nom(x.texto)} (${x.veces})`).join(' · ')}`, '');
  }

  L.push('## En TikTok e Instagram (cuentas medidas del nicho)', '');
  if ((d.otras_redes || []).length) { for (const o of d.otras_redes) L.push(`- ${o.red} · ${nom(o.cuenta)}: «${nom(o.titulo)}» — ${conVeces(o)}` + (o.enlace ? ` — ${o.enlace}` : '')); L.push('', 'En Instagram las vistas son Facebook e Instagram sumados cuando el video se subió a las dos.', ''); }
  else L.push('Ninguna cuenta medida del nicho ha subido este tema en TikTok ni en Instagram.', '');

  // «Cómo abre» falta solo mientras falte: si ya se leyó en Chrome y está en decisiones, deja de salir
  const abierto = { ...(d.aperturas || {}), ...(dec.aperturas || {}) }, sinAbrir = d.sin_apertura || {};
  const falto = [...(d.falto || []), ...cinco.filter(g => sinAbrir[g.id] && !c.unRenglon(abierto[g.id])).map(g => `Cómo abre «${g.titulo}»: no se pudo leer solo (${sinAbrir[g.id]}); se lee en Chrome con la receta 29`)];
  if (falto.length) L.push('## Lo que faltó leer', '', ...falto.map(x => `- ${nom(x)}`), '');
  return L.join('\n');
}

// ---------- el programa ----------
const carpetaDe = (n, nombre) => [n != null && n !== '' ? String(n) : null, ...norma(nombre).split(' ').filter(Boolean).slice(0, 5)].filter(Boolean).join('-');

// Lo que se le pide a yt.js: el tema, una búsqueda de «como funciona …» y otra por cada forma de decirlo, lo que YouTube sugiere para cada forma de decirlo (4 como mucho) y para «como funciona …», y las preguntas
function comandos({ aparato, palabras = [], en = null, palabrasEn = [] }) {
  const tema = ['tema', aparato, '--palabras', palabras.join(',')];
  if (en) tema.push('--en', en);
  if (en && (palabrasEn || []).length) tema.push('--palabras-en', palabrasEn.join(','));
  const principal = palabras[0] || aparato;
  return [tema, ['buscar', 'como funciona ' + principal, '--anio', '--vistas'], ...palabras.slice(1, MAX_VARIANTES).map(p => ['buscar', p, '--anio', '--vistas']), ...palabras.slice(0, MAX_VARIANTES).map(p => ['sugerencias', p]), ['sugerencias', 'como funciona ' + principal], ['sugerencias', principal, '--preguntas']];
}

// Lo que esta vez no se pudo leer conserva lo de la ficha anterior, y queda anotado
const LISTAS_DEL_TEMA = ['en_los_canales_del_nicho', 'youtube_este_mes', 'youtube_mas_vistos_del_anio', 'en_ingles'];
const temaVacio = t => !t || !LISTAS_DEL_TEMA.some(k => (t[k] || []).length);
const unidos = (a, b, clave) => { const ya = new Set(), out = []; for (const x of [...(a || []), ...(b || [])]) { const k = x && x[clave]; if (k == null || ya.has(k)) continue; ya.add(k); out.push(x); } return out; };
function junta(antes, nuevo) {
  const { sin_sugerencias = [], sin_archivos = [], ...limpio } = nuevo;   // estos dos solo dicen qué falló esta vez: no se guardan
  if (!antes) return limpio;
  const r = { ...limpio, falto: [...(nuevo.falto || [])] };
  if (!nuevo.tema && antes.tema) { r.tema = antes.tema; r.falto.push('El tema se quedó como estaba en la ficha anterior.'); }
  else if (temaVacio(nuevo.tema) && !temaVacio(antes.tema)) { r.tema = antes.tema; r.falto.push('El tema vino vacío esta vez (puede ser que YouTube frenó la lectura): se quedó el de la ficha anterior.'); }
  if (!(nuevo.sugerencias || []).length && (antes.sugerencias || []).length) { r.sugerencias = antes.sugerencias; r.falto.push('Las sugerencias se quedaron como estaban en la ficha anterior.'); }
  else for (const b of sin_sugerencias) {   // falló solo esa búsqueda: su lista de antes se queda
    const vieja = (antes.sugerencias || []).find(s => s.busqueda === b);
    if (vieja && !(r.sugerencias || []).some(s => s.busqueda === b)) { r.sugerencias = [...(r.sugerencias || []), vieja]; r.falto.push(`Las sugerencias de «${b}» se quedaron como estaban en la ficha anterior.`); }
  }
  // Un archivo de la compu que no se pudo leer no borra lo que ya había salido de ahí
  if (sin_archivos.some(f => f === 'shorts_nicho.json' || f === 'rivales.json')) r.del_nicho = unidos(nuevo.del_nicho, antes.del_nicho, 'id');
  if (sin_archivos.some(f => f === 'nicho_tiktok.json' || f === 'nicho_instagram.json')) r.otras_redes = unidos(nuevo.otras_redes, antes.otras_redes, 'enlace');
  if (nuevo.preguntas == null && antes.preguntas != null) { r.preguntas = antes.preguntas; r.falto.push('Las preguntas se quedaron como estaban en la ficha anterior.'); }
  // Las búsquedas de YouTube cambian de una corrida a otra: los candidatos que ya se habían visto (buscados y los del tema anterior) no se pierden
  if (nuevo.buscados == null && antes.buscados != null) r.falto.push('Las búsquedas de YouTube se quedaron como estaban en la ficha anterior.');
  const ya = new Set(), todos = [];
  const delTema = LISTAS_DEL_TEMA.flatMap(k => (antes.tema && antes.tema[k]) || []).filter(v => v && v.id).map(corto);
  for (const v of [...(nuevo.buscados || []), ...(antes.buscados || []), ...delTema]) if (v && v.id && !ya.has(v.id)) { ya.add(v.id); todos.push(v); }
  r.buscados = nuevo.buscados == null && antes.buscados == null && !todos.length ? null : todos;
  r.videos = { ...(antes.videos || {}), ...(nuevo.videos || {}) };
  r.aperturas = { ...(antes.aperturas || {}), ...(nuevo.aperturas || {}) };
  r.sin_apertura = Object.fromEntries(Object.entries({ ...(antes.sin_apertura || {}), ...(nuevo.sin_apertura || {}) }).filter(([id]) => !r.aperturas[id]));
  if (!nuevo.portadas && antes.portadas) { r.portadas = antes.portadas; r.portadas_de = antes.portadas_de || null; }
  return r;
}

// Reparte lo que contestó yt.js a cada comando ([[comando, { ok } | { error }]]). Lo que falló queda en «falto»; si no hubo ni una
// búsqueda buena, «buscados» queda en null para que junta() conserve las de la ficha anterior.
const corto = v => ({ id: v.id, titulo: c.unRenglon(v.titulo), canal: c.unRenglon(v.canal), suscriptores: v.suscriptores ?? null, vistas: v.vistas ?? null, outlier: v.outlier ?? null, publicado: String(v.publicado || '').slice(0, 10) || null, segundos: v.segundos ?? null });
function deRespuestas(pares) {
  const falto = [], sugerencias = [], sin_sugerencias = [], avisos = [], vistos = new Set(); let tema = null, preguntas = null, buscados = null;
  for (const [cmd, r] of pares || []) {
    for (const a of (r && r.avisos) || []) { const x = 'yt.js avisó: ' + c.unRenglon(a).replace(/^AVISO:\s*/, ''); if (!avisos.includes(x)) avisos.push(x); }
    if (!r || r.error) { falto.push(`yt.js ${cmd.slice(0, 2).join(' ')}: ${(r && r.error) || 'sin respuesta'}`); if (cmd[0] === 'sugerencias' && !cmd.includes('--preguntas')) sin_sugerencias.push(cmd[1]); continue; }
    const l = Array.isArray(r.ok) ? r.ok : [];
    if (cmd[0] === 'tema') tema = r.ok;
    else if (cmd[0] === 'buscar') { buscados = buscados || []; for (const v of l) if (v && v.id && !v.error && !vistos.has(v.id)) { vistos.add(v.id); buscados.push(corto(v)); } }
    else if (cmd.includes('--preguntas')) preguntas = l;
    else sugerencias.push({ busqueda: cmd[1], lista: l });
  }
  return { tema, sugerencias, sin_sugerencias, preguntas, buscados, falto: [...falto, ...avisos] };
}

// De «yt.js video <id>»: los números de hoy, los hashtags (del título y la descripción, sin repetir) y las etiquetas
function deVideo(respuesta) {
  const x = Array.isArray(respuesta) ? respuesta[0] : respuesta;
  if (!x || x.error) return null;
  const descripcion = c.unRenglon(x.descripcion);
  return { vistas: x.vistas ?? null, veces: x.outlier ?? null, segundos: x.segundos ?? null, hashtags: hashtagsDe((x.titulo || '') + ' ' + descripcion), etiquetas: x.etiquetas || [], descripcion: descripcion.slice(0, 400) };
}

// Un comando de yt.js a la vez. Devuelve { ok } o { error } (un renglón, sin la llave: yt.js nunca la imprime)
// (corre sirve para cualquier programa del skill que conteste en JSON: yt.js, yt_privado.js)
function corre(programa, args, ms = 8 * 60e3) {
  const nombre = path.basename(programa), r = spawnSync(process.execPath, [programa, ...args], { encoding: 'utf8', timeout: ms, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
  const renglones = String(r.stderr || '').split('\n').map(x => c.unRenglon(x)).filter(Boolean), avisos = renglones.filter(x => /^AVISO/.test(x)).map(x => x.slice(0, 200));
  const con = x => (avisos.length ? { ...x, avisos } : x);
  if (r.error || r.status !== 0) return con({ error: (renglones.filter(x => !/^AVISO/.test(x)).pop() || c.unRenglon(String((r.error && r.error.message) || nombre + ' terminó con error')).split('\n')[0]).slice(0, 200) });
  try { const j = JSON.parse(r.stdout); return con(j && !Array.isArray(j) && j.error ? { error: c.unRenglon(j.error).slice(0, 200) } : { ok: j }); }
  catch { return con({ error: nombre + ' no contestó con datos' }); }
}
const yt = (args, ms) => corre(YT, args, ms);

// Las portadas públicas de los cinco, pegadas lado a lado y numeradas en el orden de la tabla
async function portadas(cinco, dir) {
  const tmp = path.join(dir, 'portadas'), archivos = [];
  fs.mkdirSync(tmp, { recursive: true });
  for (const [i, g] of cinco.entries()) {
    for (const forma of ['oardefault', 'hq720', 'hqdefault']) {
      try {
        const r = await fetch(`https://i.ytimg.com/vi/${encodeURIComponent(g.id)}/${forma}.jpg`);
        if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) continue;
        const b = Buffer.from(await r.arrayBuffer()); if (b.length < 2000) continue;
        const f = path.join(tmp, `${i + 1}.jpg`); fs.writeFileSync(f, b); archivos.push({ n: i + 1, f }); break;
      } catch {}
    }
    await c.pausa(300);
  }
  if (!archivos.length) return { error: 'no se pudo bajar ninguna portada' };
  const sal = path.join(dir, 'portadas.jpg'), fin = ['-tile', archivos.length + 'x1', '-geometry', '432x768+12+12', '-background', '#141414', sal];
  const intenta = args => { try { execFileSync(MAGICK, ['montage', ...args, ...fin], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 120e3 }); return true; } catch { return false; } };
  const numeradas = intenta(['-fill', 'white', '-font', 'Arial', '-pointsize', '44', ...archivos.flatMap(a => ['-label', String(a.n), a.f])]);
  if (!numeradas && !intenta(archivos.map(a => a.f))) return { error: 'no se pudieron pegar las portadas (ImageMagick)' };
  return { ok: 'portadas.jpg', faltan: cinco.length - archivos.length, numeradas, de: cinco.map(g => g.id) };
}

// Lee todo lo de una ficha. Primero junta los candidatos de esta corrida con los que ya se habían visto, y de ahí escoge los que
// refresca, los que abre y los de las portadas: así la ficha enseña los mismos cinco para los que leyó. dep: lo que toca afuera (para las pruebas).
async function leeTodo({ antes = null, decisiones = null, aparato, palabras, en = null, palabrasEn = [], n = null, dir, ver = false }, dep = {}) {
  const pide = dep.yt || yt, pega = dep.portadas || portadas, local = dep.local || (f => c.leeJ(path.join(DATOS, f), null)), di = dep.di || (() => {});
  const pares = [];
  for (const cmd of comandos({ aparato, palabras, en, palabrasEn })) { di('yt.js ' + cmd.join(' ') + ' …'); pares.push([cmd, pide(cmd)]); }
  const { tema, sugerencias, sin_sugerencias, preguntas, buscados, falto } = deRespuestas(pares), sin_archivos = [];
  const abre = f => { const j = local(f); if (j == null) { sin_archivos.push(f); falto.push(`No se pudo leer datos/${f}: lo que sale de ahí se quedó como estaba.`); } return j; };
  const del_nicho = delNicho(palabras, palabrasEn, abre('shorts_nicho.json'), abre('rivales.json')), otras_redes = enOtrasRedes(palabras, abre('nicho_tiktok.json'), abre('nicho_instagram.json'));
  const datos = junta(antes, { aparato, n, palabras, en, palabras_en: palabrasEn, armado: (dep.ahora || (() => new Date().toISOString()))(), tema, sugerencias, sin_sugerencias, preguntas, buscados, del_nicho, otras_redes, sin_archivos, videos: {}, aperturas: {}, sin_apertura: {}, portadas: null, portadas_de: null, falto });
  datos.videos = { ...(datos.videos || {}) }; datos.aperturas = { ...(datos.aperturas || {}) }; datos.sin_apertura = { ...(datos.sin_apertura || {}) }; datos.falto = [...(datos.falto || [])];
  // Los números de hoy de los primeros candidatos (unos más de cinco, por si al refrescarlos cambia el orden)
  for (const g of losDe(datos, decisiones, CUANTOS + 3)) {
    di('yt.js video ' + g.id + ' …');
    const v = pide(['video', g.id]), x = deVideo(v.ok);
    if (x) datos.videos[g.id] = x; else datos.falto.push(`Los números, hashtags y etiquetas de «${g.titulo}»: ${v.error || 'sin respuesta'}`);
  }
  const cinco = losDe(datos, decisiones), yaAbiertos = { ...datos.aperturas, ...((decisiones && decisiones.aperturas) || {}) };
  for (const g of cinco) {
    if (c.unRenglon(yaAbiertos[g.id])) continue;
    di('yt.js guion ' + g.id + ' …');
    const t = pide(['guion', g.id]) || {}, frase = t.ok && !t.ok.error ? apertura(t.ok.texto) : null;
    if (frase) { datos.aperturas[g.id] = frase; delete datos.sin_apertura[g.id]; }
    else datos.sin_apertura[g.id] = c.unRenglon(t.error || (t.ok && t.ok.error) || 'sin texto').replace(/;\s*se puede sacar con el Whisper.*$/i, '').slice(0, 160);
  }
  if (cinco.length && !ver) {
    const fotos = await pega(cinco, dir);
    if (fotos.ok) { datos.portadas = fotos.ok; datos.portadas_de = fotos.de; if (fotos.faltan) datos.falto.push(`Faltaron ${fotos.faltan} portadas de los cinco.`); }
    else datos.falto.push('Las portadas: ' + fotos.error);
  }
  return datos;
}

async function principal() {
  const args = process.argv.slice(2), bandera = n => args.includes('--' + n);
  const CON_VALOR = ['--palabras', '--n', '--en', '--palabras-en'];
  const valor = n => { const i = args.indexOf('--' + n); return i >= 0 ? String(args[i + 1] ?? '') : ''; };
  const sueltos = args.filter((a, i) => !a.startsWith('--') && !CON_VALOR.includes(args[i - 1]));
  const partes = t => t.split(',').map(x => c.unRenglon(x)).filter(Boolean);
  if (!sueltos[0]) { console.error('Falta el aparato o la carpeta. Ejemplo: node ficha.js "cerillo" --palabras "cerillo,fósforo" --n 70 --en "match" --palabras-en "match,matches"'); process.exit(1); }
  const guardada = bandera('arma') || bandera('otra-vez') || bandera('portadas');
  const dir = guardada ? (fs.existsSync(sueltos[0]) ? path.resolve(sueltos[0]) : path.join(DIR_FICHAS, sueltos[0])) : path.join(DIR_FICHAS, carpetaDe(valor('n') || null, sueltos[0]));
  const F_DATOS = path.join(dir, 'datos.json'), F_DEC = path.join(dir, 'decisiones.json'), F_MD = path.join(dir, 'ficha.md');
  const antes = c.leeJ(F_DATOS, null);
  let decisiones = null;
  if (fs.existsSync(F_DEC)) { try { decisiones = JSON.parse(fs.readFileSync(F_DEC, 'utf8')); } catch (e) { console.error('decisiones.json no se pudo leer (' + e.message + '). No se escribió nada.'); process.exit(1); } }
  if (guardada && !antes) { console.error('No hay ficha guardada en ' + dir); process.exit(1); }

  let datos = antes;
  if (bandera('portadas')) {   // solo vuelve a bajar las portadas de los cinco de ahora (por ejemplo, después de quitar uno con no_son)
    const cinco = losDe(antes, decisiones), fotos = cinco.length ? await portadas(cinco, dir) : { error: 'no hay videos' };
    if (fotos.error) { console.error('Las portadas: ' + fotos.error); process.exit(1); }
    datos = { ...antes, portadas: fotos.ok, portadas_de: fotos.de };
  } else if (!bandera('arma')) {
    const aparato = guardada ? antes.aparato : c.unRenglon(sueltos[0]), palabras = guardada && !valor('palabras') ? antes.palabras : partes(valor('palabras'));
    const en = valor('en') || (guardada ? antes.en : null) || null, palabrasEn = valor('palabras-en') ? partes(valor('palabras-en')) : (guardada ? antes.palabras_en || [] : []);
    const n = valor('n') ? Number(valor('n')) : (guardada ? antes.n ?? null : null);
    if (!palabras.length) { console.error('Faltan las formas de decirlo: --palabras "a,b"'); process.exit(1); }
    if (!bandera('ver')) fs.mkdirSync(dir, { recursive: true });
    datos = await leeTodo({ antes, decisiones, aparato, palabras, en, palabrasEn, n, dir, ver: bandera('ver') }, { di: x => console.error(x) });
  }
  const texto = enTexto({ datos, decisiones });
  if (bandera('ver')) { console.log(texto); return; }
  fs.mkdirSync(dir, { recursive: true });
  if (!bandera('arma')) fs.writeFileSync(F_DATOS, JSON.stringify(datos, null, 1) + '\n');
  fs.writeFileSync(F_MD, texto + '\n');
  const cinco = losDe(datos, decisiones);
  console.log(`Ficha de «${datos.aparato}»: ${cinco.length} videos (${cinco.filter(g => g.idioma === 'es').length} en español), ${planas(datos.sugerencias).length} sugerencias, ${(datos.otras_redes || []).length} en TikTok e Instagram.` +
    ((datos.falto || []).length ? ` Faltó leer ${datos.falto.length} cosas.` : '') + (decisiones ? ` Avisos: ${avisosDe(decisiones).length}.` : ' Falta la propuesta (decisiones.json).'));
  console.log(F_MD);
}

if (require.main === module) principal().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
module.exports = { norma, nombra, idiomaDeTitulo, leeTodo, corre, deLaGente, planas, losQueMasPegaron, delNicho, variantes, cuenta, hashtagsDe, enOtrasRedes, apertura, datosDeTitulo, avisosDe, enTexto, carpetaDe, comandos, junta, deRespuestas, deVideo };
