// El filtro para escoger temas (reglas E y F de Atomic/guias/Guia de guiones.md). Versión 2, 10-dic-2026 (la aprobó el usuario):
// la trampa o el dinero ya no descarta (53 de los 60 mejores de los rivales no la tenían), la pieza puede ser también un problema
// que la gente ya vio en su casa (la loseta), el inicio es la prueba sin sonido (regla H) y entra «¿se ve por dentro?» (el
// antibiótico, la gasolina y la serie de Navidad explicaban algo que no se ve). Por probar: se armó viendo 12 resultados.
// Versión 3, 18-dic-2026 (la aprobó el usuario: «Hazlo»): entra «¿hay prueba de que interesa?». De 5 temas que «pasaban» antes de
// publicarse pegó 1, y puerta, candado y medidor se habían escogido porque «casi nadie lo ha hecho», sin ningún video que probara interés.
// Que nadie lo haya hecho ya no es un punto a favor. Por probar: ningún video se ha publicado todavía con esta versión.
// Las respuestas las pone Claude a mano en cada tema de rivales/banco.json y en cada video de ideas/filtro_videos.json (campo «filtro»):
//   { "mano": "si", "pieza": "si", "trampa": "medias", "inicio": "si", "seve": "si", "segundo": "si",
//     "facebook": "si", "ingles": "si", "nota": "una línea", "fecha": "10-dic-2026" }
// Cada respuesta es «si», «medias» o «no». «facebook» e «ingles» solo informan: no cuentan en el veredicto.
// Lo usan tablero.js (la página y la medición de aciertos), estadistica.js y banco_tema.js.

const PREGUNTAS = [
  ['mano', '¿La gente lo ha tenido en la mano o lo ve seguido?', 'en la mano'],
  ['pieza', '¿Hay algo que la gente ya vio con sus ojos y se preguntó, o que le molestó (una pieza, un ruido, un problema en su casa)?', 'algo que ya vio'],
  ['trampa', '¿Te hace trampa, juega con tu dinero o desmiente algo que hiciste? Si es «sí», el tema sube; si es «no», cuenta como a medias (no descarta).', 'trampa o dinero'],
  ['inicio', 'Sin sonido, en 3 s, ¿a algo conocido le pasa algo inesperado? (regla H: los 3 renglones escritos, no de palabra)', 'sin sonido en 3 s'],
  ['seve', '¿Lo que pasa adentro se puede ver, con piezas que se mueven? (bacterias, electricidad u ondas no cuentan)', 'se ve por dentro'],
  ['segundo', '¿Ningún rival sacó la misma pieza en las últimas 2 semanas?', 'nadie lo sacó'],
  ['interes', '¿Hay prueba de que interesa? «Sí»: un video de 60 s o más y de 60 días o menos que explica cómo funciona el mismo aparato, con 100 mil vistas o más y 5 veces o más lo normal de su canal. «A medias»: solo clips, uno más viejo o más chico (20 mil y 5×), o uno que habla de otra cosa del aparato (limpiarlo, arreglarlo).', 'prueba de interés'],
];
const EXTRAS = [
  ['facebook', '¿Le interesa al público de Facebook (hombres de la tecnología y los carros)?', 'público de Facebook'],
  ['ingles', '¿Pegó en inglés (un canal chico a 10 veces lo suyo o más) y nadie lo ha hecho en español? (por probar)', 'pegó en inglés'],
];
const EXTRA = EXTRAS[0];
const VALORES = new Set(['si', 'medias', 'no']);
const DESCARTAN = ['mano', 'pieza', 'inicio', 'seve', 'interes'];
// «seve» entró el 10-dic-2026 e «interes» el 18-dic-2026: a un filtro anterior sin ellas no se le exigen (se califica con las demás)
const NUEVAS = ['seve', 'interes'];

// El veredicto: «no» si reprueba una de las que descartan (en la mano, algo que ya vio, sin sonido en 3 s, se ve por dentro, prueba de interés);
// «otra_pieza» si solo reprueba la de no llegar segundo; «pasa» con una respuesta a medias o ninguna; «medias» con dos o más.
// Con la prueba de interés «a medias» nunca «pasa»: queda a medias. La trampa en «no» cuenta como una respuesta a medias. null si no hay filtro o le falta alguna respuesta.
// «fuerte»: tiene trampa o dinero (en los rivales, 7 de los 60 mejores y 1 de los 70 peores).
function resultadoFiltro(f) {
  if (!f || typeof f !== 'object') return null;
  const usadas = PREGUNTAS.filter(([k]) => !(NUEVAS.includes(k) && f[k] == null));
  if (!usadas.every(([k]) => VALORES.has(f[k]))) return null;
  const con = valor => usadas.filter(([k]) => f[k] === valor).map(([, , corto]) => corto);
  const reprueba = usadas.filter(([k]) => f[k] === 'no' && k !== 'trampa').map(([, , corto]) => corto);
  const medias = usadas.filter(([k]) => f[k] === 'medias' || (k === 'trampa' && f[k] === 'no')).map(([, , corto]) => corto);
  const veredicto = DESCARTAN.some(k => f[k] === 'no') ? 'no' : f.segundo === 'no' ? 'otra_pieza' : medias.length <= 1 && f.interes !== 'medias' ? 'pasa' : 'medias';
  return { veredicto, reprueba, medias, fuerte: f.trampa === 'si', facebook: VALORES.has(f.facebook) ? f.facebook : null,
    ingles: VALORES.has(f.ingles) ? f.ingles : null, incompleto: usadas.length < PREGUNTAS.length, interes: VALORES.has(f.interes) ? f.interes : null,
    prueba: typeof f.prueba === 'string' ? f.prueba.slice(0, 240) : '',
    nota: typeof f.nota === 'string' ? f.nota.slice(0, 240) : '', fecha: typeof f.fecha === 'string' ? f.fecha : '' };
}

// ¿Le ganó a lo normal? Con las calificaciones de 3 días o más de cada red (las de tablero.js, a la misma edad):
// arriba si la mitad o más de las redes calificadas van a 1× o más. null si ninguna red tiene calificación de 3 días.
function pegoA3Dias(evaluaciones) {
  const ev = (evaluaciones || []).filter(e => e && e.estado === 'evaluado' && e.edad >= 72 && e.veces != null);
  if (!ev.length) return null;
  const arriba = ev.filter(e => e.veces >= 1).length;
  return { pego: arriba * 2 >= ev.length, arriba, redes: ev.length };
}

// El filtro acierta si dijo «pasa» y el video le ganó a lo normal, o dijo «no» / «otra_pieza» y no le ganó.
// Los de «medias» se cuentan aparte: el filtro no se comprometió.
function aciertoFiltro(veredicto, pego) {
  if (pego == null || !veredicto) return null;
  if (veredicto === 'medias') return null;
  return veredicto === 'pasa' ? pego : !pego;
}

// Lo que el filtro dijo ANTES de publicar (campo «antes» de ideas/filtro_videos.json). Es lo único con lo que se mide si acierta:
// los «base» se calificaron (o se volvieron a calificar) ya sabiendo cómo les fue. null si no había filtro antes de publicar.
function veredictoAntes(x) {
  if (!x) return null;
  if (x.antes && typeof x.antes.veredicto === 'string') return x.antes.veredicto;
  return x.base ? null : (resultadoFiltro(x.filtro) || {}).veredicto || null;
}

module.exports = { veredictoAntes, PREGUNTAS, EXTRA, EXTRAS, resultadoFiltro, pegoA3Dias, aciertoFiltro };
