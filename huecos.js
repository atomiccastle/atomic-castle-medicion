// Llena los huecos de la medición de TikTok. Del 20 al 25-dic-2026 `medir.js` solo pedía los 20 videos más nuevos: cada
// video publicado sacaba a uno viejo de la suma y el total de la red bajaba sin que se perdiera ninguna vista.
//
// Los datos guardados no se tocan. Al armar el tablero, si un video se leyó ANTES y DESPUÉS de una medición pero no en
// ella, se le suma a esa medición lo que llevaba en ese momento, en línea recta entre sus dos lecturas. Un video que ya
// no se volvió a leer (borrado) no se suma.
//   puntos: [[ms, total de la red]] · lecturas: { id: [[ms, vistas], …] por fecha }  →  [[ms, total completo]]
'use strict';
function llenaHuecos(puntos, lecturas) {
  const series = Object.values(lecturas).map(l => {
    const s = l.filter((p, i) => p[1] > 0 || !l.slice(0, i).some(q => q[1] > 0));   // un 0 después de tener vistas es una lectura fallida
    return { s, leido: new Set(l.map(p => p[0])) };
  }).filter(x => x.s.length > 1);
  return puntos.map(([t, total]) => {
    if (!total) return [t, total];                                                  // sin dato, o una corrida en que TikTok contestó ceros
    let falta = 0;
    for (const { s, leido } of series) {
      if (leido.has(t) || t <= s[0][0] || t >= s[s.length - 1][0]) continue;
      let i = 0, j = s.length - 1; while (j - i > 1) { const m = (i + j) >> 1; if (s[m][0] <= t) i = m; else j = m; }
      falta += s[i][1] + (s[j][1] - s[i][1]) * (t - s[i][0]) / (s[j][0] - s[i][0]);
    }
    return [t, total + Math.round(falta)];
  });
}
module.exports = { llenaHuecos };
