// La revisión del borrador que hace la compu al subirlo (va en datos.revision y el hub la enseña en la tira y en una lista):
// planos quietos (medidos por zonas), cuánto tarda el gancho, huecos de la voz y silencio al final.
// Son dos errores del review de vidIQ: planos quietos de más de 3 s y silencio al final.

// «Casi quieto» (regla G de la guía de guiones: algo cambia cada 2 a 3 s y nada se queda quieto más de 3 s). Desde el 19-dic-2026 se mide POR
// ZONAS. Antes ffmpeg (freezedetect 0.03) promediaba el cambio de todo el cuadro: si solo se movía la aguja, la palanca o el hilo contaba
// como quieto, y juntaba tomas seguidas en un solo plano. En la máquina de coser marcó 8 y solo 1 estaba quieto (el usuario lo corrigió).
// Ahora: el video en chiquito y en gris, 10 cuadros por segundo, en zonas de 10 × 10 puntos; está quieto si contra 0.3 y 0.5 s antes ni la
// zona que más cambió pasa del umbral (4 de 255). Son dos momentos porque algo que se repite justo cada medio segundo (una costura) parecía quieto. Un acercamiento muy lento, solo, no pasa; una pieza, un letrero o un viaje de cámara, sí.
// Probado con 11 borradores: marca 1 en la máquina de coser, 4 en el candado y ninguno en los otros nueve.
const QUIETO = { ancho: 90, alto: 160, porSegundo: 10, zona: 10, contra: [0.3, 0.5], umbral: 4, minimo: 3, inicio: 1.5 };
const r2 = x => Math.round(x * 100) / 100;

// El tamaño chico del video: el lado corto a 90 puntos (9:16 → 90 × 160, 16:9 → 160 × 90)
const chico = (horizontal = false) => horizontal ? { ancho: QUIETO.alto, alto: QUIETO.ancho } : { ancho: QUIETO.ancho, alto: QUIETO.alto };
// Los argumentos de ffmpeg para sacar esos cuadros a un archivo (un byte por punto)
const argsMovimiento = (archivo, salida, horizontal = false) => { const { ancho, alto } = chico(horizontal);
  return ['-v', 'error', '-y', '-i', archivo, '-an', '-vf', 'fps=' + QUIETO.porSegundo + ',scale=' + ancho + ':' + alto + ',format=gray', '-f', 'rawvideo', salida]; };
// Por cada instante, cuánto cambió la zona que más cambió contra 0.3 y 0.5 s antes: [[segundo, cambio], …]
function movimientoPorZonas(datos, horizontal = false) {
  const { ancho, alto } = chico(horizontal), Z = QUIETO.zona, N = ancho * alto, n = Math.floor(datos.length / N), saltos = QUIETO.contra.map(x => Math.round(x * QUIETO.porSegundo)), out = [];
  for (let k = Math.max(...saltos); k < n; k++) {
    let mayor = 0;
    for (const d of saltos) for (let zy = 0; zy + Z <= alto; zy += Z) for (let zx = 0; zx + Z <= ancho; zx += Z) {
      let suma = 0;
      for (let y = zy; y < zy + Z; y++) for (let x = zx; x < zx + Z; x++) { const i = y * ancho + x; suma += Math.abs(datos[k * N + i] - datos[(k - d) * N + i]); }
      if (suma > mayor) mayor = suma;
    }
    out.push([k / QUIETO.porSegundo, mayor / (Z * Z)]);
  }
  return out;
}
// Lo que va en la revisión: los tramos quietos de «minimo» segundos o más y el inicio si el primer segundo y medio está quieto (regla E)
function revisionQuietos(movimiento) {
  const tramos = []; let ini = null, fin = null;
  for (const [t, cambio] of movimiento || []) {
    if (cambio < QUIETO.umbral) { ini ??= Math.max(0, t - Math.max(...QUIETO.contra)); fin = t; }
    else if (ini != null) { tramos.push([r2(ini), r2(fin)]); ini = null; }
  }
  if (ini != null) tramos.push([r2(ini), r2(fin)]);
  return { quietos: tramos.filter(q => q[1] - q[0] >= QUIETO.minimo - 1e-9), inicio_quieto: tramos.find(q => q[0] <= 0.25 && q[1] - q[0] >= QUIETO.inicio - 1e-9) || null };
}
// La voz (words.json: [inicio, fin, palabra]): fin de la primera frase, huecos de más de 1 s y lo que queda sin voz al final
function revisionDeVoz(words, duracion) {
  if (!words || !words.length) return { gancho: null, huecos: null, finSinVoz: null };   // sin voz no hay nada que revisar
  const primera = words.find(w => /[.?!…]$/.test(String(w[2])));
  const huecos = [];
  for (let i = 1; i < words.length; i++) if (words[i][0] - words[i - 1][1] > 1) huecos.push([r2(words[i - 1][1]), r2(words[i][0])]);
  return { gancho: primera ? r2(primera[1]) : null, huecos, finSinVoz: r2(Math.max(0, duracion - words.at(-1)[1])) };
}
// Los avisos de la primera frase (regla H) y de empezar de cero (regla K) se quitaron el 22-dic-2026: esas reglas ya no están en la guía de guiones.

module.exports = { QUIETO, argsMovimiento, movimientoPorZonas, revisionQuietos, revisionDeVoz };
