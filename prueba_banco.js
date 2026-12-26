// La prueba de cada tema del Banco (25-dic-2026): ¿ya pegó en español en un canal del nicho?
//
// El Banco ponía en verde «Nadie lo ha sacado», y parecía buena señal. El usuario preguntó si había una mejor manera de llevar el
// banco; al cruzar sus videos con lo que se sabía de cada tema, los que ya habían pegado en español le funcionaron más seguido que
// los demás (pocos casos: es una pista, no una garantía), y aprobó dos cambios: que la etiqueta diga si el tema ya pegó en español,
// y que esos salgan primero. No es un filtro: no quita temas, no los califica ni les da puesto.
//
// «Pegó» es la regla de veces_justas.js (5 veces lo normal de su canal, contando lo normal como 10,000 vistas por lo menos), en un
// canal en español del nicho (nicho.js). Solo cuentan videos medidos: lo que diga la nota del tema no se cree sin su video.
const { vecesJustas, valeRecomendar } = require('./veces_justas.js');
const { delNicho, sinPase } = require('./nicho.js');

const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const VACIAS = new Set('como para porque cuando donde desde hasta esta este esto estas estos tiene todo toda cada solo sola pero dentro tras detras sale sirve funciona hace sabe veces nunca siempre'.split(' '));
const fuertes = s => new Set(norm(s).split(' ').filter(p => p.length >= 4 && !VACIAS.has(p)));

// Los videos que pueden ser prueba, una sola vez cada uno. archivo: datos/shorts_nicho.json (trae el nombre del canal, no su ID);
// canales: los de datos/rivales.json; global: datos/radar_global.json.
function videosQuePegaron({ archivo, canales, global, listas }) {
  const id = new Map((canales || []).map(c => [c.nombre, c.id])), salen = new Map();
  const mete = x => { if (x.idioma === 'es' && valeRecomendar(x)) salen.set(x.id, { ...x, veces: vecesJustas(x.vistas, x.veces) }); };
  for (const x of (global && global.videos) || []) if (!sinPase(x.canal_id, listas)) mete({ id: x.id, canal: x.canal, titulo: x.titulo, vistas: x.vistas, veces: x.veces, idioma: x.idioma });
  for (const [v, x] of Object.entries(archivo || {})) if (delNicho(id.get(x.canal), listas)) mete({ id: v, canal: x.canal, titulo: x.t, vistas: x.v, veces: x.o, idioma: x.idioma });
  return [...salen.values()];
}

// ¿El video habla de este tema? Sí, si su título trae las palabras del tema; o si la nota del tema nombra a su canal y comparten dos
// palabras fuertes. Con una sola no basta: «la tapa del inodoro» no es prueba de «el tanque del inodoro».
function hablaDe(tema, video) {
  const titulo = ' ' + norm(video.titulo) + ' ';
  if ((tema.palabras || []).some(p => norm(p) && titulo.includes(' ' + norm(p) + ' '))) return true;
  const canal = norm(video.canal);
  if (!canal || !(' ' + norm(tema.numero) + ' ').includes(' ' + canal + ' ')) return false;
  const suyas = fuertes(tema.completo || tema.tema);
  return [...fuertes(video.titulo)].filter(p => suyas.has(p)).length >= 2;
}

// El video más visto que prueba el tema, o null
function pruebaDe(tema, videos) {
  const suyos = (videos || []).filter(v => hablaDe(tema, v)).sort((a, b) => b.vistas - a.vistas);
  if (!suyos.length) return null;
  const { canal, titulo, vistas, veces } = suyos[0];
  return { canal, titulo, vistas, veces };
}

module.exports = { videosQuePegaron, hablaDe, pruebaDe };
