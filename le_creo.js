// «¿Le creo a cómo va?» (la pestaña «¿Acierta?»): un video va así a las pocas horas; las otras veces que uno iba igual, ¿cómo terminó?
// Lo usa tablero.js. Cada red se cuenta aparte y siempre a la misma edad contra los otros videos, nunca con vistas acumuladas.
const PARES = [[3, 72], [6, 72], [24, 168], [72, 168]];   // se mira a esta edad (horas) → se comprueba a esta otra
const ZONAS = ['doble', 'poco', 'abajo'];
const MIN_COMPARABLES = 3, TOPE = 60, SEGURO = 0.8, MIN_CASOS = 5, FINAL = 168, SEMANA = 7 * 24, MIN_VIDEOS = 6;
const mediana = l => { const s = l.slice().sort((a, b) => a - b), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Hacia abajo, como los demás números del Studio: 0.96 es «0.9» (con «1» parecería que va en lo normal). El 1e-9 es por los decimales de la compu.
const corta = z => z < 0.1 ? Math.round(z * 100) / 100 : Math.floor(z * 10 + 1e-9) / 10;
// La zona se decide con el número sin cortar
const zonaDe = z => z >= 2 ? 'doble' : z >= 1 ? 'poco' : 'abajo';
// Qué se le dice, según cuántas de las n veces terminó arriba de lo normal
function dice(zona, arriba, n) {
  if (n < MIN_CASOS) return 'no-se-sabe';
  if (zona === 'abajo') return (n - arriba) / n >= SEGURO ? 'va-flojo' : 'puede-subir';
  return arriba / n >= SEGURO ? 'va-bien' : 'no-se-sabe';
}

function leCreo(videos, redes) {
  const enEdad = (v, r, e) => { const x = v.redes[r]; return x ? (x.edades || {})[e] ?? null : null; };
  // Cuántas veces lo normal iba a esa edad; null si no hay dato o no hay con qué compararlo
  const veces = (v, r, e) => {
    const mio = enEdad(v, r, e); if (mio == null) return null;
    const otros = videos.filter(o => o !== v).map(o => enEdad(o, r, e)).filter(z => z != null), m = mediana(otros);
    return otros.length >= MIN_COMPARABLES && m ? mio / m : null;
  };
  const nuevos = videos.filter(v => v.edad_h != null).sort((a, b) => a.edad_h - b.edad_h);
  const pares = PARES.map(([de, a]) => {
    const casos = [];
    for (const v of nuevos) for (const red of redes) {
      const antes = veces(v, red, de), despues = veces(v, red, a); if (antes == null || despues == null) continue;
      casos.push({ video: v.nombre, red, antes: corta(antes), despues: corta(despues), zona: zonaDe(antes), arriba: despues >= 1 });
    }
    return { de, a, zonas: Object.fromEntries(ZONAS.map(z => {
      const suyos = casos.filter(c => c.zona === z).slice(0, TOPE).map(({ zona, ...c }) => c), arriba = suyos.filter(c => c.arriba).length;
      return [z, { n: suyos.length, arriba, videos: new Set(suyos.map(c => c.video)).size, dice: dice(z, arriba, suyos.length), casos: suyos }];
    })) };
  });
  const comoVa = (v, r) => {
    if (v.redes[r].edad_h < PARES[0][0]) return { estado: 'pronto' };
    for (const e of [FINAL, ...PARES.map(p => p[0]).reverse()]) {
      const z = veces(v, r, e); if (z != null) return { estado: e === FINAL ? 'termino' : 'va', edad: e, veces: corta(z), zona: zonaDe(z) };
    }
    return { estado: 'sin-dato' };
  };
  const lista = nuevos.filter((v, i) => i < MIN_VIDEOS || v.edad_h <= SEMANA).map(v => ({ nombre: v.nombre, edad_h: v.edad_h,
    redes: Object.fromEntries(redes.filter(r => v.redes[r]).map(r => [r, comoVa(v, r)])) }));
  return { pares, videos: lista };
}
module.exports = { leCreo, dice, zonaDe };
