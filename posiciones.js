#!/usr/bin/env node
// La tabla de posiciones: en qué lugar va el canal entre las cuentas del nicho, red por red.
//
// El lugar se saca por VISTAS POR VIDEO («lo normal» de cada cuenta: la mediana de sus videos recientes), no por seguidores
// (los seguidores van aparte). Cada red por separado; nunca se suma ni se resta entre redes.
// Entran al lugar las cuentas en español, confirmadas (sin [revisar]) y con lo normal medido. Las de inglés van aparte.
//
//   node posiciones.js          arma la tabla con lo último que midieron rivales.js, nicho_instagram.js, nicho_facebook.js y nicho_tiktok.js
//   node posiciones.js --ver    la enseña sin guardar
//
// De dónde sale el número propio en cada red (siempre medido igual que el de los demás):
//   YouTube   datos/ultima.json: mediana de los videos de 3 días o más (los últimos 30). Los rivales: datos/rivales.json.
//   Facebook  la página propia leída por fuera, como las demás (la cuenta [yo] de rivales/paginas-facebook.txt).
//   Instagram la cuenta propia leída por fuera con la entrada de Meta, como las demás. OJO: leídas por fuera, las vistas de
//             un reel traen sumadas las de Facebook si también se publicó allá (comprobado el 22-dic-2026 con la cuenta
//             propia). Por eso aquí NO se usa el número «solo Instagram» de ultima.json: no se puede comparar con el de los demás.
//   TikTok    datos/ultima.json (entrada oficial). Los rivales: el recuadro público de cada cuenta, sin sesión (nicho_tiktok.js).
//
// Escribe datos/posiciones.json, datos/posiciones_historia.json (seguidores, lo normal y, donde la red lo da, cuántos videos tiene
// cada cuenta, un renglón por día; con 14 días de historia sale «quién crece más por video subido»)
// y, si existe la carpeta, ../analisis/crecimiento/posiciones.md.
// Pruebas: node --test pruebas/posiciones.cjs
const fs = require('fs');
const path = require('path');
const c = require('./nicho_comun.js');

const AQUI = __dirname, DATOS = path.join(AQUI, 'datos'), F_SAL = path.join(DATOS, 'posiciones.json'), DIR_MD = path.join(AQUI, '..', 'analisis', 'crecimiento');
const PROPIO = { nombre: 'Atomic Castle', instagram: 'atomiccastle' };
const REDES = [['youtube', 'YouTube'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok']];
const DIAS_MADURO = 3, ULTIMOS = 30, VECES_GANADOR = 5, GANADORES_POR_RED = 5, DIAS_GANADOR = 30, DIAS_AVISO_VIEJA = 2, MAX_DIAS_HISTORIA = 400, DIAS_CRECER = 14, MAX_DIAS_CRECER = 28;
const F_HISTORIA = path.join(DATOS, 'posiciones_historia.json');

// El lugar de «yo» entre las cuentas de una red
function lugarEn(yo, cuentas) {
  const fila = x => ({ nombre: x.nombre || x.u, seguidores: x.seguidores ?? null, normal: x.normal ?? null, ...(x.videos != null ? { videos: x.videos } : {}) });
  const ajenas = cuentas.filter(x => !x.yo && !x.revisar), validas = ajenas.filter(x => x.idioma !== 'en');
  const conNormal = validas.filter(x => x.normal != null).map(fila), mio = { ...fila(yo), yo: true };
  const tabla = [...conNormal, ...(mio.normal != null ? [mio] : [])].sort((a, b) => b.normal - a.normal).map((x, i) => ({ lugar: i + 1, ...x }));
  const lugar = mio.normal != null ? tabla.findIndex(x => x.yo) + 1 : null, siguiente = lugar > 1 ? tabla[lugar - 2] : null;
  const conSeguidores = validas.filter(x => x.seguidores != null);
  return {
    lugar, de: tabla.length, siguiente,
    veces_para_el_siguiente: siguiente ? c.uno(siguiente.normal / mio.normal) : null,
    veces_para_el_primero: lugar ? c.uno(tabla[0].normal / mio.normal) : null,
    lugar_seguidores: mio.seguidores != null ? conSeguidores.filter(x => x.seguidores > mio.seguidores).length + 1 : null,
    de_seguidores: conSeguidores.length + (mio.seguidores != null ? 1 : 0),
    tabla, arriba: tabla.slice(0, 5),
    aparte: ajenas.filter(x => x.idioma === 'en' && x.normal != null).map(fila).sort((a, b) => b.normal - a.normal),
    sin_dato: validas.filter(x => x.normal == null).map(x => x.nombre || x.u),
  };
}

// Lo normal propio: la mediana de las vistas de los videos de 3 días o más, los últimos 30. Con menos de 5, sin dato.
function normalPropio(videos, ahoraMs) {
  const maduros = (videos || []).filter(v => v && v.publicado && ahoraMs - Date.parse(v.publicado) >= DIAS_MADURO * 864e5);
  return c.normal(maduros.sort((a, b) => Date.parse(b.publicado) - Date.parse(a.publicado)).slice(0, ULTIMOS).map(v => v.vistas));
}

// El idioma de una cuenta: el de su marca en la lista ([en]) o el del canal de YouTube que se llama igual; si no, español.
function idiomaDe(cuenta, marca, canalesYoutube) {
  if (marca && marca.idioma === 'en') return 'en';
  const canal = (canalesYoutube || []).find(k => c.parecido(k.nombre, cuenta.nombre) || c.parecido(k.nombre, cuenta.u));
  return canal ? canal.idioma || 'es' : 'es';
}

// Las cuentas de cada red en la forma que usa lugarEn. Lo normal solo entra si salió de 5 videos o más y, donde se sabe
// cuándo se leyó, si no tiene más de 14 días. Instagram lleva las marcas de su lista ([yo], [revisar]); la cuenta propia nunca es rival.
const pocos = n => n != null && n < c.MIN_VIDEOS;
const cuentasDeYoutube = yt => ((yt && yt.canales) || []).map(k => ({ u: k.id, nombre: k.nombre, idioma: k.idioma, seguidores: k.subs ?? null, normal: pocos(k.shorts) ? null : k.mediana ?? null, ...(k.videos != null ? { videos: k.videos } : {}) }));
const cuentasDeFacebook = (fb, ahoraMs) => ((fb && fb.cuentas) || []).map(x => ({ ...x, normal: c.normalVigente({ normal: x.normal, leido_vistas: x.leido_vistas || x.leido }, ahoraMs) }));
function cuentasDeInstagram(ig, marcas, canalesYoutube) {
  return ((ig && ig.cuentas) || []).map(x => {
    const u = String(x.u).toLowerCase(), m = marcas.get(u), s = { ...x, idioma: idiomaDe(x, m, canalesYoutube), normal: pocos(x.reels) ? null : x.normal ?? null, ...(x.publicaciones != null ? { videos: x.publicaciones } : {}) };
    if ((m && m.yo) || u === PROPIO.instagram) s.yo = true;
    if (m && m.revisar) s.revisar = true;
    return s;
  });
}

// De cuándo son las lecturas de las cuentas de una red: la más vieja y la más nueva (o null si no se sabe)
function lecturasDe(cuentas) {
  const f = (cuentas || []).map(x => x.leido_vistas || x.leido).filter(Boolean).sort();
  return f.length ? { desde: f[0], hasta: f[f.length - 1] } : null;
}

// Los avisos de una red: si la red frenó, si quedaron cuentas para otra corrida, cuáles no salieron y cuáles llevan varias corridas sin salir
function avisosDeRed(fuente, cuentas) {
  const errores = ((fuente && fuente.errores) || []).map(String), frenos = errores.filter(e => /^FRENADO/.test(e)), quedaron = errores.filter(e => /^quedaron /.test(e));
  const caidas = errores.filter(e => !/^FRENADO|^quedaron /.test(e)).map(e => e.split(':')[0].trim()).filter(Boolean);
  return [...frenos, ...quedaron, caidas.length ? 'En la última corrida ' + (caidas.length === 1 ? 'no salió 1 cuenta: ' : 'no salieron ' + caidas.length + ' cuentas: ') + caidas.join(', ') + '.' : null, c.avisoDeCaidas(cuentas)].filter(Boolean);
}

// La historia: los seguidores, lo normal y (si la red lo da) cuántos videos tiene cada cuenta medida, un renglón por día
function conHistoria(historia, pos, dia) {
  const hoy = {};
  for (const [clave] of REDES) {
    const r = (pos.redes || {})[clave], filas = r ? [...(r.tabla || []), ...(r.aparte || [])] : [];
    if (filas.length) hoy[clave] = Object.fromEntries(filas.map(x => [x.nombre, [x.seguidores ?? null, x.normal ?? null, ...(x.videos != null ? [x.videos] : [])]]));
  }
  const dias = { ...((historia && historia.dias) || {}), [dia]: hoy };
  return { dias: Object.fromEntries(Object.keys(dias).sort().slice(-MAX_DIAS_HISTORIA).map(k => [k, dias[k]])) };
}

// Quién crece más por video subido: los seguidores que ganó cada cuenta entre los videos que subió, del día más viejo de la historia que
// tenga entre 14 y 28 días al día de hoy. Los videos subidos salen de cuántos videos tenía la cuenta cada día (YouTube e Instagram lo
// dan); los del canal propio, de las fechas de sus videos («propios»). Donde no se sabe, van solo los seguidores ganados.
// Cada red arranca desde su día más viejo (de esos) que ya trae cuántos videos tenía alguna cuenta: los primeros días de la historia
// (22 y 23-dic-2026) no lo traen. La red que no lo trae ningún día arranca desde el más viejo.
// «solo» deja pasar nada más las cuentas que se nombran (las de la tabla en español). Con menos de 14 días de historia, todavía no.
const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const diaPacifico = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
function crecen(historia, hoy, { propios = {}, yo = PROPIO.nombre, solo = null, minDias = DIAS_CRECER, maxDias = MAX_DIAS_CRECER } = {}) {
  const dias = (historia && historia.dias) || {}, fechas = Object.keys(dias).filter(d => d <= hoy).sort();
  const sirven = dias[hoy] ? fechas.filter(d => diasEntre(d, hoy) >= minDias && diasEntre(d, hoy) <= maxDias) : [];
  if (!sirven.length) return { listo: false, desde: fechas[0] || null, lleva: fechas.length ? diasEntre(fechas[0], hoy) : 0, hacen_falta: minDias };
  const redes = {};
  for (const [red] of REDES) {
    const ahora = dias[hoy][red], suyos = propios[red], conRed = sirven.filter(d => dias[d][red]);
    const base = conRed.find(d => Object.values(dias[d][red]).some(x => x && x[2] != null)) || conRed[0];
    if (!ahora || !base) continue;
    const antes = dias[base][red], r = { desde: base, dias: diasEntre(base, hoy), por_video: [], sin_videos: [], solo_seguidores: [] };
    for (const [nombre, t1] of Object.entries(ahora)) {
      const t0 = antes[nombre];
      if ((solo && solo[red] && !solo[red].includes(nombre)) || !t0 || t0[0] == null || t1[0] == null) continue;
      const ganados = t1[0] - t0[0], mio = nombre === yo;
      let subidos = t0[2] != null && t1[2] != null && t1[2] >= t0[2] ? t1[2] - t0[2] : null;
      if (mio && Array.isArray(suyos)) subidos = suyos.filter(f => { const d = diaPacifico(f); return d > base && d <= hoy; }).length;
      if (subidos == null) r.solo_seguidores.push({ nombre, ganados, ...(mio ? { yo: true } : {}) });
      else if (!subidos) r.sin_videos.push({ nombre, ganados, subidos: 0, ...(mio ? { yo: true } : {}) });
      else r.por_video.push({ nombre, ganados, subidos, por_video: Math.round(ganados / subidos * 10) / 10, ...(mio ? { yo: true } : {}) });
    }
    r.por_video.sort((a, b) => b.por_video - a.por_video); r.sin_videos.sort((a, b) => b.ganados - a.ganados); r.solo_seguidores.sort((a, b) => b.ganados - a.ganados);
    redes[red] = r;
  }
  return { listo: true, hasta: hoy, redes };
}

// Las cuentas que van arriba de ti en la tabla de una red: { nombre: lugar }. null si ahí no se sabe tu lugar.
// (El Banco del Studio lo usa para avisar cuando un tema ya lo sacó una cuenta que va arriba.)
function arribaDeTi(pos, red) {
  const tabla = (((pos || {}).redes || {})[red] || {}).tabla || [], yo = tabla.find(x => x.yo);
  if (!yo || yo.lugar == null) return null;
  return Object.fromEntries(tabla.filter(x => !x.yo && x.lugar != null && x.lugar < yo.lugar).map(x => [x.nombre, x.lugar]));
}

// Si subiste o bajaste desde la medición anterior (la flecha de «Tu lugar en cada red»). «tabla» es la de hoy. Se compara solo
// entre las cuentas que se midieron los dos días: una cuenta que se empezó a medir hoy no «te pasó». En un empate la otra cuenta va
// arriba, como en lugarEn. Sin una medición anterior de esa red, o sin el número propio de ese día, no hay nada que decir (null).
function movimiento(historia, red, tabla) {
  const dias = Object.keys((historia && historia.dias) || {}).sort(), yo = (tabla || []).find(x => x.yo);
  if (dias.length < 2 || !yo || yo.normal == null) return null;
  const hoy = dias[dias.length - 1], dia = dias.slice(0, -1).reverse().find(k => (historia.dias[k] || {})[red]);
  const ayer = dia ? historia.dias[dia][red] : null, mio = ayer && ayer[yo.nombre] ? ayer[yo.nombre][1] : null;
  if (mio == null) return null;
  const comunes = tabla.filter(x => !x.yo && x.normal != null && ayer[x.nombre] && ayer[x.nombre][1] != null);
  const antes = comunes.filter(x => ayer[x.nombre][1] >= mio).map(x => x.nombre), ahora = comunes.filter(x => x.normal >= yo.normal).map(x => x.nombre);
  return { dia, hace: Math.round((Date.parse(hoy) - Date.parse(dia)) / 864e5), cambio: antes.length - ahora.length,
    pasaste: antes.filter(n => !ahora.includes(n)), te_pasaron: ahora.filter(n => !antes.includes(n)) };
}

// Lo que la página enseña en «Tu lugar en cada red»: de cada red con lugar, el lugar, lo normal propio, a quién hay que pasar, la
// lista completa en su orden (para abrirla y jugar con el deslizador) y la flecha de la medición anterior. De YouTube también quién
// va arriba, con su lugar: el Banco avisa cuando un tema ya lo sacó una de esas cuentas.
function lugaresParaLaPagina(pos, historia) {
  const redes = {};
  for (const [red, x] of Object.entries((pos && pos.redes) || {})) {
    if (!x || !x.lugar) continue;
    const tabla = x.tabla || [], yo = tabla.find(y => y.yo); if (!yo || yo.normal == null) continue;
    redes[red] = { lugar: x.lugar, de: x.de, normal: yo.normal, siguiente: x.siguiente || null, nota: x.nota || null,
      tabla: tabla.map(y => ({ nombre: y.nombre, normal: y.normal, ...(y.yo ? { yo: true } : {}) })), mov: movimiento(historia, red, tabla),
      ...(red === 'youtube' ? { arriba: arribaDeTi(pos, red) } : {}) };
  }
  return { leido: (pos || {}).leido, redes };
}

// Los videos que más le ganaron a lo normal de su cuenta (de 5 veces para arriba), de cuentas confirmadas y con lo normal medido.
// Si se sabe cuándo se publicó el video y fue antes de «desdeMs», no entra.
function ganadoresDe(red, items, cuentas, cuantos, desdeMs) {
  const porU = new Map(cuentas.filter(x => !x.revisar && !x.yo && x.normal != null).map(x => [x.u, x]));
  return (items || []).filter(i => i.veces >= VECES_GANADOR && porU.has(i.cuenta) && !(desdeMs && i.publicado && Date.parse(i.publicado) < desdeMs))
    .sort((a, b) => b.veces - a.veces).slice(0, cuantos)
    .map(i => { const k = porU.get(i.cuenta); return { red, cuenta: k.nombre || k.u, idioma: k.idioma === 'en' ? 'en' : 'es', titulo: i.titulo || null, enlace: i.enlace || null, vistas: i.vistas ?? null, veces: i.veces }; });
}

const num = n => (n == null ? 'sin dato' : Math.round(n).toLocaleString('en-US'));
const diaDe = iso => new Date(iso).toLocaleDateString('es-MX', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short', year: 'numeric' });
const fecha = iso => (iso ? new Date(iso).toLocaleString('es-MX', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' (hora del Pacífico)' : 'sin dato');

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const diaCorto = d => { const [a, m, n] = String(d).split('-'); return Number(n) + ' ' + MESES[Number(m) - 1] + ' ' + a; };   // de «2026-12-05», sin pasar por husos
const uno = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 });

// Un nombre o un título en un solo renglón y sin barras verticales (romperían la tabla)
const nom = s => c.unRenglon(s).replace(/\s*\|\s*/g, ' · ');

// El resumen para leer (analisis/crecimiento/posiciones.md)
function enTexto(pos) {
  const t = ['# Posiciones del canal en las cuatro redes', '', 'Armado el ' + fecha(pos.leido) + '.', '',
    'El lugar se saca por **vistas por video** (lo normal de cada cuenta: la mediana de sus videos recientes), red por red, entre las cuentas en español del nicho. Los seguidores van aparte. Las cuentas en inglés no entran al lugar.', '',
    'Entran las cuentas que están en las listas del nicho (`medicion-nube/rivales/`): las de los canales rivales de YouTube y las que se agregaron a mano. Una cuenta que no esté en esas listas no aparece aquí.', ''];
  for (const [clave, nombre] of REDES) {
    const r = (pos.redes || {})[clave]; if (!r) continue;
    const faltan = (r.sin_dato || []).length, medidas = r.de - 1, falta = faltan === 1 ? 'falta 1' : 'faltan ' + faltan;
    t.push('## ' + nombre + ' — ' + (r.lugar ? 'lugar ' + r.lugar + ' de ' + r.de + (faltan ? ' medidas (' + falta + ')' : '') : 'sin dato'), '');
    if (r.nota) t.push('> ' + r.nota, '');
    if (!r.lugar) t.push(r.tabla.length ? 'Falta el número propio de esta red para saber el lugar.' : 'Todavía no hay cuentas medidas en esta red.', '');
    else if (r.lugar === 1 && faltan) t.push((medidas < 1 ? 'Todavía no hay ninguna otra cuenta medida' : 'Va arriba de ' + (medidas === 1 ? 'la única cuenta medida' : 'las ' + medidas + ' cuentas medidas')) + '; ' + falta + ' por medir, así que todavía no se puede decir que es el primer lugar.', '');
    else if (r.lugar === 1) t.push('Primer lugar: nadie del nicho en español saca más vistas por video.', '');
    else t.push('Para pasar a **' + nom(r.siguiente.nombre) + '** (el de arriba) hay que sacar más de ' + num(r.siguiente.normal) + ' vistas por video; hoy son ' + num(r.tabla[r.lugar - 1].normal) + '.'
      + (r.lugar > 2 ? ' Para el primer lugar (' + nom(r.tabla[0].nombre) + '): ' + num(r.tabla[0].normal) + ' (' + r.veces_para_el_primero + ' veces lo de hoy).' : ' Con eso ya es el primer lugar (' + r.veces_para_el_primero + ' veces lo de hoy).'), '');
    if (r.lugar_seguidores) t.push('Por seguidores: lugar ' + r.lugar_seguidores + ' de ' + r.de_seguidores + '.', '');
    if (r.tabla.length) {
      t.push('| Lugar | Cuenta | Vistas por video | Seguidores |', '|---|---|---|---|');
      for (const x of r.tabla) t.push('| ' + x.lugar + ' | ' + (x.yo ? '**' + nom(x.nombre) + '**' : nom(x.nombre)) + ' | ' + num(x.normal) + ' | ' + num(x.seguidores) + ' |');
      t.push('');
    }
    if (r.sin_dato.length) t.push('Sin dato todavía (aún no hay videos suficientes para saber lo normal): ' + r.sin_dato.map(nom).join(', ') + '.', '');
    if (r.aparte.length) t.push('En inglés (no entran al lugar): ' + r.aparte.map(x => nom(x.nombre) + ' (' + num(x.normal) + ' por video)').join(', ') + '.', '');
    const vieja = r.leido_cuentas && r.leido_cuentas.desde, hasta = Date.parse(r.leido_red || pos.leido);
    t.push('Medido: ' + fecha(r.leido_red) + '.' + (vieja && hasta - Date.parse(vieja) > DIAS_AVISO_VIEJA * 864e5 ? ' La lectura más vieja que entra es del ' + diaDe(vieja) + '.' : ''), '');
    if ((r.avisos || []).length) t.push('Avisos de esta red:', '', ...r.avisos.map(a => '- ' + nom(a)), '');
  }
  if ((pos.ganadores || []).length) {
    t.push('## Los videos que más le ganaron a lo normal de su cuenta', '', 'De ' + VECES_GANADOR + ' veces para arriba, de los últimos ' + DIAS_GANADOR + ' días donde se sabe la fecha.', '');
    for (const [clave, nombre] of REDES) for (const g of pos.ganadores.filter(x => x.red === clave))
      t.push('- ' + nombre + ' · ' + nom(g.cuenta) + (g.idioma === 'en' ? ' (inglés)' : '') + ': ' + (g.titulo ? '«' + nom(g.titulo) + '» — ' : '') + num(g.vistas) + ' vistas, ' + g.veces + ' veces lo suyo' + (g.enlace ? ' · ' + g.enlace : ''));
    t.push('');
  }
  const k = pos.crecen;
  if (k) {
    t.push('## Quién crece más por video subido', '');
    if (!k.listo) t.push('Todavía no se puede decir: hacen falta ' + k.hacen_falta + ' días de historia y ' + (k.desde ? (k.lleva === 1 ? 'va 1' : 'van ' + k.lleva) + ' (se guarda desde el ' + diaCorto(k.desde) + ').' : 'todavía no hay ninguno guardado.'), '');
    else {
      t.push('Son los seguidores que ganó cada cuenta en esos días entre los videos que subió en esos días. Entran las cuentas en español de la tabla que se midieron los dos días. Los videos subidos salen de cuántos videos tenía la cuenta cada día: si borró alguno, salen de menos.', '');
      const lista = l => l.map(x => nom(x.nombre) + ' (' + uno(x.ganados) + ')').join(', ');
      for (const [clave, nombre] of REDES) {
        const r = (k.redes || {})[clave]; if (!r || !(r.por_video.length || r.sin_videos.length || r.solo_seguidores.length)) continue;
        t.push('### ' + nombre + ' — del ' + diaCorto(r.desde) + ' al ' + diaCorto(k.hasta) + ' (' + r.dias + ' días)', '');
        if (r.por_video.length) {
          if (clave === 'instagram') t.push('En Instagram cuentan todas las publicaciones de la cuenta, no solo los reels.', '');
          t.push('| Lugar | Cuenta | Seguidores por video subido | Seguidores ganados | Videos subidos |', '|---|---|---|---|---|');
          r.por_video.forEach((x, i) => t.push('| ' + (i + 1) + ' | ' + (x.yo ? '**' + nom(x.nombre) + '**' : nom(x.nombre)) + ' | ' + uno(x.por_video) + ' | ' + uno(x.ganados) + ' | ' + uno(x.subidos) + ' |'));
          t.push('');
          if (r.solo_seguidores.length) t.push('Sin saber cuántos videos subieron (solo seguidores ganados): ' + lista(r.solo_seguidores) + '.', '');
        } else if (r.solo_seguidores.length) t.push(nombre + ' no dice cuántos videos tiene cada cuenta: aquí van solo los seguidores ganados. ' + lista(r.solo_seguidores) + '.', '');
        if (r.sin_videos.length) t.push('No subieron videos en esos días: ' + r.sin_videos.map(x => nom(x.nombre) + ' (' + uno(x.ganados) + ' seguidores)').join(', ') + '.', '');
      }
    }
  }
  if ((pos.errores || []).length) t.push('## Avisos', '', ...pos.errores.map(e => '- ' + nom(e)), '');
  return t.join('\n');
}

// La cuenta propia de Instagram leída por fuera, igual que se leen las demás (ver la nota de arriba)
async function instagramPorFuera(ahoraMs) {
  const token = c.llave('META_PAGE_TOKEN'), ig = c.llave('META_IG_ID');
  if (!token || !ig) throw new Error('faltan las llaves de Meta');
  const campos = `business_discovery.username(${PROPIO.instagram}){followers_count,media.limit(${ULTIMOS}){media_product_type,timestamp,view_count}}`;
  const r = await fetch('https://graph.facebook.com/v27.0/' + ig + '?fields=' + encodeURIComponent(campos), { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(30000) });
  const j = await r.json();
  if (j.error) throw new Error(String(j.error.message || 'error').slice(0, 120));
  const d = j.business_discovery, reels = ((d.media || {}).data || []).filter(m => m.media_product_type === 'REELS' && m.view_count != null);
  return { nombre: PROPIO.nombre, seguidores: d.followers_count ?? null, normal: normalPropio(reels.map(m => ({ publicado: m.timestamp, vistas: m.view_count })), ahoraMs) };
}

async function arma() {
  const ahoraMs = Date.now(), ahora = new Date(ahoraMs).toISOString(), desde = ahoraMs - DIAS_GANADOR * 864e5, errores = [];
  const ultima = c.leeJ(path.join(DATOS, 'ultima.json'), {}), antes = c.leeJ(F_SAL, { redes: {} });
  const yt = c.leeJ(path.join(DATOS, 'rivales.json'), null), ig = c.leeJ(path.join(DATOS, 'nicho_instagram.json'), null);
  const fb = c.leeJ(path.join(DATOS, 'nicho_facebook.json'), null), tk = c.leeJ(path.join(DATOS, 'nicho_tiktok.json'), null);
  const propio = red => ({ nombre: PROPIO.nombre, seguidores: (ultima[red] || {}).seguidores ?? null, normal: normalPropio((ultima[red] || {}).videos, ahoraMs) });
  const redes = {}, ganadores = [];

  if (yt) {
    const cuentas = cuentasDeYoutube(yt);
    redes.youtube = { ...lugarEn(propio('youtube'), cuentas), leido_red: yt.leido || null, avisos: avisosDeRed(yt, []) };
    ganadores.push(...ganadoresDe('youtube', (yt.recientes || []).map(v => ({ cuenta: v.canal_id, titulo: v.titulo, enlace: 'https://www.youtube.com/shorts/' + v.id, publicado: v.publicado, vistas: v.vistas, veces: v.outlier })), cuentas, GANADORES_POR_RED, desde));
  }
  if (fb) {
    const cuentas = cuentasDeFacebook(fb, ahoraMs), mia = cuentas.find(x => x.yo);
    let yo = mia && mia.normal != null ? { nombre: PROPIO.nombre, seguidores: mia.seguidores, normal: mia.normal } : null, nota = null;
    if (!yo) {
      const nuevos = [...((ultima.facebook || {}).videos || [])].sort((a, b) => Date.parse(b.publicado) - Date.parse(a.publicado)).slice(0, 10);
      yo = { nombre: PROPIO.nombre, seguidores: (ultima.facebook || {}).seguidores ?? null, normal: c.normal(nuevos.map(v => v.vistas)) };
      nota = 'El número propio salió de la medición del canal (sus 10 reels más nuevos), porque la página propia no se pudo leer por fuera.';
    }
    redes.facebook = { ...lugarEn(yo, cuentas), leido_red: fb.leido || null, leido_cuentas: lecturasDe(cuentas.filter(x => x.normal != null && !x.revisar)), avisos: [...avisosDeRed(fb, fb.cuentas), ...c.avisosDeLista(c.leeLista(path.join(AQUI, 'rivales', 'paginas-facebook.txt')), 'rivales/paginas-facebook.txt')], ...(nota ? { nota } : {}) };
    ganadores.push(...ganadoresDe('facebook', fb.reels, cuentas, GANADORES_POR_RED, desde));
  }
  if (ig) {
    const marcas = new Map(c.leeLista(path.join(AQUI, 'rivales', 'cuentas-instagram.txt')).map(m => [m.u.toLowerCase(), m]));
    const cuentas = cuentasDeInstagram(ig, marcas, (yt || {}).canales), avisos = avisosDeRed(ig, []);
    let yo;
    try { yo = await instagramPorFuera(ahoraMs); } catch (e) {
      errores.push('instagram propio: ' + (e.message || e));
      const guardado = ((antes.redes || {}).instagram || {}).tabla || [];
      yo = guardado.find(x => x.yo) || { nombre: PROPIO.nombre, seguidores: (ultima.instagram || {}).seguidores ?? null, normal: null };
      avisos.push(yo.normal != null ? 'El número propio no se pudo leer hoy: es el de la tabla anterior.' : 'El número propio no se pudo leer hoy.');
    }
    redes.instagram = { ...lugarEn(yo, cuentas), leido_red: ig.leido || null, avisos, nota: 'En esta tabla las vistas de todas las cuentas, también la propia, son las que enseña el perfil de Instagram: traen sumadas las de Facebook cuando el reel también se publicó allá. Meta no las da separadas de las cuentas ajenas.' };
    ganadores.push(...ganadoresDe('instagram', (ig.reels || []).map(v => ({ ...v, titulo: v.texto })), cuentas, GANADORES_POR_RED, desde));
  }
  if (tk) {
    const cuentas = (tk.cuentas || []).map(x => ({ ...x, normal: c.normalVigente(x, ahoraMs) }));
    redes.tiktok = { ...lugarEn(propio('tiktok'), cuentas), leido_red: tk.leido || null, leido_cuentas: lecturasDe(cuentas.filter(x => x.normal != null && !x.revisar && !x.yo)), avisos: [...avisosDeRed(tk, tk.cuentas), ...c.avisosDeLista(c.leeLista(path.join(AQUI, 'rivales', 'cuentas-tiktok.txt')), 'rivales/cuentas-tiktok.txt')] };
    ganadores.push(...ganadoresDe('tiktok', (tk.videos || []).map(v => ({ ...v, enlace: 'https://www.tiktok.com/@' + v.cuenta + '/video/' + v.id })), cuentas, GANADORES_POR_RED, desde));
  }
  return { leido: ahora, redes, ganadores, errores };
}

async function principal() {
  const pos = await arma(), VER = process.argv.includes('--ver');
  // Quién crece más por video subido: con la historia de hoy ya puesta. Los videos propios se cuentan por su fecha, donde las demás cuentas traen su total.
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }), historia = conHistoria(c.leeJ(F_HISTORIA, null), pos, hoy), ultima = c.leeJ(path.join(DATOS, 'ultima.json'), {});
  const fechas = red => ((ultima[red] || {}).videos || []).map(v => v && v.publicado).filter(Boolean);
  pos.crecen = crecen(historia, hoy, { propios: { youtube: fechas('youtube'), instagram: fechas('instagram') }, solo: Object.fromEntries(REDES.map(([k]) => [k, ((pos.redes[k] || {}).tabla || []).map(x => x.nombre)])) });
  if (!VER) {
    fs.writeFileSync(F_SAL, JSON.stringify(pos, null, 1) + '\n');
    fs.writeFileSync(F_HISTORIA, JSON.stringify(historia) + '\n');
    if (fs.existsSync(DIR_MD)) fs.writeFileSync(path.join(DIR_MD, 'posiciones.md'), enTexto(pos));
  }
  console.log('posiciones' + (VER ? ' (sin guardar)' : '') + ':');
  for (const [clave, nombre] of REDES) {
    const r = pos.redes[clave];
    if (!r) { console.log('  ' + nombre.padEnd(10) + ' sin medir'); continue; }
    console.log('  ' + nombre.padEnd(10) + (r.lugar ? ' lugar ' + r.lugar + ' de ' + r.de + (r.sin_dato.length ? ' medidas' : '') : ' sin dato (' + r.de + ' cuentas con número)') + ' · por seguidores ' + (r.lugar_seguidores ? r.lugar_seguidores + ' de ' + r.de_seguidores : 'sin dato') + (r.siguiente ? ' · arriba: ' + r.siguiente.nombre + ' (' + r.veces_para_el_siguiente + ' veces)' : '') + (r.sin_dato.length ? ' · sin dato: ' + r.sin_dato.length : ''));
  }
  for (const [clave, nombre] of REDES) for (const a of (pos.redes[clave] || {}).avisos || []) console.log('  ! ' + nombre + ': ' + a);
  for (const e of pos.errores) console.log('  ! ' + e);
}

module.exports = { lugarEn, normalPropio, idiomaDe, ganadoresDe, enTexto, cuentasDeYoutube, cuentasDeFacebook, cuentasDeInstagram, lecturasDe, avisosDeRed, conHistoria, crecen, arribaDeTi, movimiento, lugaresParaLaPagina };
if (require.main === module) principal().catch(e => { console.error('posiciones: ' + (e.message || e)); process.exitCode = 1; });
