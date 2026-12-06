// El filtro de 4 preguntas para escoger temas (reglas E y F de Atomic/guias/Guia de guiones.md, 2-dic-2026).
// Las respuestas las pone Claude a mano en cada tema de rivales/banco.json y en cada video de nombres.json (campo «filtro»):
//   { "mano": "si", "pieza": "si", "trampa": "medias", "inicio": "si", "segundo": "si", "facebook": "si",
//     "nota": "una línea", "fecha": "2-dic-2026" }
// Cada respuesta es «si», «medias» o «no». «facebook» (¿le interesa al público de Facebook?) solo informa: no cuenta en el veredicto.
// Lo usan tablero.js (la página y la medición de aciertos) y ultron_dia.js (el siguiente video).

const PREGUNTAS = [
  ['mano', '¿La gente lo ha tenido en la mano o lo ve seguido?', 'en la mano'],
  ['pieza', '¿Hay una pieza que se ve por fuera y que la gente ya se preguntó para qué es?', 'pieza que intriga'],
  ['trampa', '¿La máquina te hace trampa, juega con tu dinero, desmiente algo que tú hiciste o pasa algo inesperado en los primeros 2 s?', 'trampa o dinero'],
  ['inicio', '¿El primer cuadro causa un «¿qué es eso?» en 1.5 s y en 3 s se ve la pieza haciendo algo?', 'algo pasa en 3 s'],
  ['segundo', '¿Ningún rival sacó la misma pieza en las últimas 2 semanas?', 'nadie lo sacó'],
];
const EXTRA = ['facebook', '¿Le interesa al público de Facebook (hombres de la tecnología y los carros)?', 'público de Facebook'];
const VALORES = new Set(['si', 'medias', 'no']);

// El veredicto: «no» si reprueba una de las 4 preguntas; «otra_pieza» si solo reprueba la de no llegar segundo;
// «pasa» con una respuesta a medias o ninguna; «medias» con dos o más. null si no hay filtro o le falta alguna respuesta.
function resultadoFiltro(f) {
  if (!f || typeof f !== 'object') return null;
  if (!PREGUNTAS.every(([k]) => VALORES.has(f[k]))) return null;
  const con = valor => PREGUNTAS.filter(([k]) => f[k] === valor).map(([, , corto]) => corto);
  const cuatro = PREGUNTAS.slice(0, 4).map(([k]) => k);
  const veredicto = cuatro.some(k => f[k] === 'no') ? 'no' : f.segundo === 'no' ? 'otra_pieza' : con('medias').length <= 1 ? 'pasa' : 'medias';
  return { veredicto, reprueba: con('no'), medias: con('medias'), facebook: VALORES.has(f.facebook) ? f.facebook : null,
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

module.exports = { PREGUNTAS, EXTRA, resultadoFiltro, pegoA3Dias, aciertoFiltro };
