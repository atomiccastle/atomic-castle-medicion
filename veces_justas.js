// Las «veces» justas: la regla para recomendar un video de otro canal (24-dic-2026).
//
// «Veces lo normal de su canal» (las vistas del video entre lo que hace normalmente su canal) sirve para ver qué tema pegó, pero
// engaña cuando el canal casi no tiene vistas: uno que normalmente hace 35 por video marca «52 veces» con 1,844 vistas. El Studio
// recomendó videos así y el radar metió dos temas solos al banco. El usuario: «no puedes recomendar este tipo de videos que no
// son virales y ni resultados tienen, están peores que los míos». Primero se puso un mínimo de vistas atado a su canal (lo normal
// suyo en YouTube, luego la mitad), y pidió: «no sigas mis reglas y propónme lo que es correcto».
//
// Lo correcto, medido con los Shorts del nicho ya guardados:
//   - Su canal no es la vara: que un video ajeno sea viral no depende de cómo le fue a él, y su número cambia con sus rachas.
//   - Las varas automáticas brincan. «Lo que hace un canal normal del nicho» bajó de 10 mil a 5 mil vistas en diciembre, solo
//     porque la lista creció de 29 a 68 canales; «ganarle a 3 de cada 4 Shorts del nicho» va de 40 mil a 92 mil según la semana.
//   - Por eso un número fijo: lo normal de un canal nunca cuenta como menos de NORMAL_MINIMO vistas. Se recomienda desde
//     VECES_PARA_RECOMENDAR veces, así que ningún recomendado tiene menos de 50,000 vistas: lo que alcanza más o menos 1 de cada
//     4 Shorts del nicho. El 10,000 es criterio (dentro de lo medido, 5 a 12 mil), no una medida exacta: si se mueve, es aquí
//     y en la página (plantilla.html lleva la misma regla; pruebas/hub.cjs revisa que no se separen).
//
// Quién la usa: rivales.js (lo que subieron y los virales del mes salen ya con sus veces justas), tablero.js (lo que enseña la
// página y los avisos) y radar_semanal.js (el radar de los lunes). El catálogo de rivales.json y datos/shorts_nicho.json guardan
// el número sin ajustar: con él se calcularon siempre la estadística de temas y los guiones de los rivales, y no se tocaron.
const NORMAL_MINIMO = 10000, VECES_PARA_RECOMENDAR = 5;

// Las veces de un video contando lo normal de su canal como NORMAL_MINIMO por lo menos. Recibe las veces de siempre (vistas entre
// lo normal del canal): con eso basta, porque vistas / max(normal, mínimo) es el menor de (vistas / normal) y (vistas / mínimo).
// Aplicarla sobre un número ya justo lo deja igual. Sin vistas o sin veces no hay número. El resultado se corta a un decimal y
// nunca se redondea hacia arriba: con 49,999 vistas son 4.9 veces, no 5 (lo de 1e-9 es para que 5.4 no se vuelva 5.3 por cómo
// guarda los decimales la computadora).
function vecesJustas(vistas, veces) {
  if (typeof vistas !== 'number' || typeof veces !== 'number' || !Number.isFinite(vistas) || !Number.isFinite(veces)) return null;
  return Math.floor(Math.min(veces, vistas / NORMAL_MINIMO) * 10 + 1e-9) / 10;
}
const valeRecomendar = x => !!x && vecesJustas(x.vistas, x.outlier ?? x.veces) >= VECES_PARA_RECOMENDAR;

// datos/rivales.json con las veces justas en lo que subieron, en los virales del mes (solo los que siguen siéndolo, en su orden
// nuevo) y en el catálogo. No cambia lo que recibe.
function rivalesJustos(rv) {
  if (!rv) return rv;
  const fila = x => ({ ...x, outlier: vecesJustas(x.vistas, x.outlier) });
  return { ...rv, recientes: (rv.recientes || []).map(fila),
    virales: (rv.virales || []).map(fila).filter(x => x.outlier >= VECES_PARA_RECOMENDAR).sort((a, b) => b.outlier - a.outlier),
    ...(rv.catalogo ? { catalogo: rv.catalogo.map(x => ({ ...x, o: vecesJustas(x.v, x.o) })) } : {}) };
}
// datos/radar_global.json (el radar en todo YouTube) con las veces justas, del que más al que menos. No cambia lo que recibe.
function globalJusto(g) {
  if (!g) return g;
  return { ...g, videos: (g.videos || []).map(x => ({ ...x, veces: vecesJustas(x.vistas, x.veces) }))
    .sort((a, b) => (b.veces ?? -1) - (a.veces ?? -1) || (b.vistas || 0) - (a.vistas || 0)) };
}

module.exports = { NORMAL_MINIMO, VECES_PARA_RECOMENDAR, vecesJustas, valeRecomendar, rivalesJustos, globalJusto };
