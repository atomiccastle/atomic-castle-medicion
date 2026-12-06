// El guion de un video (guiones/<nombre>.md), partido en frases para el Video Hub, y de vuelta: escribir en el archivo solo
// las líneas de la narración (lo demás del archivo queda igual, byte por byte).
//   leeGuion(md) → { titulo, parrafos: [[{ id: 'p1f1', texto }]], otras: [{ titulo, md }] }
//   escribeNarracion(md, parrafos) → md con la narración nueva
// La narración es la sección «## Narración seguida (para ElevenLabs)»: cada línea con texto es un párrafo, sin las citas (>)
// ni la línea de instrucciones de la voz («Voz Montero…»). Si hay marcas <!-- narración --> … <!-- fin -->, solo lo de adentro.
const crypto = require('crypto');

// Corta un párrafo en frases: después de . ? ! o …, seguido de espacio y de mayúscula, «, ¿ o ¡ (antes de minúscula no corta)
function cortaFrases(parrafo) {
  const t = String(parrafo || '').trim(), out = [], re = /([.?!…]+[»")]?)\s+(?=[A-ZÁÉÍÓÚÜÑ¿¡«])/g;
  let i = 0, m;
  while ((m = re.exec(t))) { out.push(t.slice(i, m.index + m[1].length).trim()); i = re.lastIndex; }
  out.push(t.slice(i).trim());
  return out.filter(Boolean);
}

// Las líneas del archivo y cuáles son de la narración (índices), con el salto de línea que usa el archivo
function partes(md) {
  const eol = /\r\n/.test(md) ? '\r\n' : '\n', lineas = String(md).split(/\r?\n/);
  const secciones = [];   // { titulo, desde, hasta } (hasta sin incluir)
  lineas.forEach((l, i) => { if (/^## /.test(l)) { if (secciones.length) secciones.at(-1).hasta = i; secciones.push({ titulo: l.slice(3).trim(), desde: i + 1, hasta: lineas.length }); } });
  const nar = secciones.find(s => /^narraci[oó]n/i.test(s.titulo));
  if (!nar) throw new Error('No encontré la narración: el guion necesita la sección «## Narración seguida (para ElevenLabs)».');
  let desde = nar.desde, hasta = nar.hasta;
  const a = lineas.findIndex((l, i) => i >= desde && i < hasta && /<!--\s*narraci[oó]n\s*-->/i.test(l));
  if (a >= 0) { const b = lineas.findIndex((l, i) => i > a && i < hasta && /<!--\s*fin\s*-->/i.test(l)); desde = a + 1; hasta = b >= 0 ? b : hasta; }
  const indices = [];
  for (let i = desde; i < hasta; i++) { const l = lineas[i].trim(); if (l && !l.startsWith('>') && !/^Voz /.test(l) && !l.startsWith('<!--')) indices.push(i); }
  if (!indices.length) throw new Error('No encontré la narración: la sección «' + nar.titulo + '» está vacía.');
  return { eol, lineas, secciones, nar, indices };
}

function leeGuion(md) {
  const { lineas, secciones, nar, indices } = partes(md);
  const titulo = (lineas.find(l => /^# /.test(l)) || '# ').slice(2).trim();
  const parrafos = indices.map((i, k) => cortaFrases(lineas[i]).map((texto, j) => ({ id: 'p' + (k + 1) + 'f' + (j + 1), texto })));
  const otras = secciones.filter(s => s !== nar).map(s => ({ titulo: s.titulo, md: lineas.slice(s.desde, s.hasta).join('\n').trim() }));
  return { titulo, parrafos, otras };
}

function escribeNarracion(md, parrafos) {
  const { eol, lineas, indices } = partes(md);
  const nuevas = lineas.slice(), quitar = new Set();
  indices.forEach((i, k) => {
    const texto = (parrafos[k] || []).map(f => String(f.texto || '').trim()).filter(Boolean).join(' ');
    if (texto) nuevas[i] = texto;
    else { quitar.add(i); if (lineas[i - 1] === '' && lineas[i + 1] === '') quitar.add(i + 1); }   // sin dejar dos renglones vacíos
  });
  return nuevas.filter((_, i) => !quitar.has(i)).join(eol);
}

const huella = texto => crypto.createHash('sha256').update(String(texto)).digest('hex').slice(0, 12);

// Para que Ultron aprenda de los guiones: el gancho de cada guion con cómo le fue a su video en el tablero («× lo normal» a la misma
// edad, `node tablero.js --evaluacion`) y los ganchos de los últimos guiones (para no repetirlos).
//   archivos: [{ nombre, md, mtime }]; mapa: { "<archivo>.md": "<nombre del video en el tablero (o su inicio)>" }; videos: los del tablero
function corpusGuiones(archivos, mapa = {}, videos = []) {
  const vivos = [];
  for (const a of archivos || []) { try { const gancho = leeGuion(a.md).parrafos[0]?.[0]?.texto; if (gancho) vivos.push({ guion: a.nombre, gancho, mtime: a.mtime || 0 }); } catch {} }
  const resultado = nombre => {
    if (!nombre) return null;
    const v = (videos || []).find(x => x.nombre === nombre || String(x.nombre || '').startsWith(nombre));
    return v && v.total && v.total.estado === 'evaluado' && Number.isFinite(v.total.veces) ? { video: v.nombre, veces: v.total.veces } : null;
  };
  const sinFecha = ({ mtime, ...x }) => x;
  const conResultado = vivos.map(x => ({ ...x, ...(resultado(mapa[x.guion]) || {}) })).filter(x => x.veces != null);
  return {
    mejores: conResultado.filter(x => x.veces >= 1).sort((a, b) => b.veces - a.veces).slice(0, 5).map(sinFecha),   // solo los que pasaron de lo normal
    peores: conResultado.filter(x => x.veces < 1).sort((a, b) => a.veces - b.veces).slice(0, 3).map(sinFecha),
    ultimos: [...vivos].sort((a, b) => b.mtime - a.mtime).slice(0, 5).map(x => x.gancho),
    // los mismos, con su archivo: el hub no compara un guion contra su propio gancho (2-dic-2026)
    ultimosDe: [...vivos].sort((a, b) => b.mtime - a.mtime).slice(0, 6).map(x => ({ guion: x.guion, gancho: x.gancho })),
    guiones: vivos.length
  };
}

module.exports = { cortaFrases, leeGuion, escribeNarracion, huella, corpusGuiones };
