// La revisión del borrador que hace la compu al subirlo (va en datos.revision y el hub la enseña en la tira y en una lista):
// planos casi quietos (ffmpeg freezedetect), cuánto tarda el gancho, huecos de la voz y silencio al final.
// Son dos errores del review de vidIQ: planos quietos de más de 3 s y silencio al final.

// «Casi quieto» (desde el 2-dic-2026, regla G de la guía de guiones: algo cambia cada 2 a 3 s y nada se queda quieto más de 3 s).
// Medido con 9 borradores: con tolerancia 0.01 casi no sale nada (las cámaras lentas sí se mueven); con 0.03 y 2 s ffmpeg parte
// un mismo plano lento en pedazos seguidos (la bocina: 20-27, 27-33, 33-39, 39-45 s), por eso se juntan los que quedan a menos de
// medio segundo. Se marcan los de 3 s o más, y aparte el inicio si el primer segundo y medio está casi quieto (regla E: el
// primer cuadro causa un «¿qué es eso?» en 1.5 s; la serie de Navidad tenía 0-2 s quietos). Antes: 4.5 s, sin juntar.
const QUIETO = { tolerancia: 0.03, deteccion: 1.5, junta: 0.5, minimo: 3, inicio: 1.5 };
const r2 = x => Math.round(x * 100) / 100;

// Los tramos [inicio, fin] que ffmpeg dice que están quietos; uno sin fin llega hasta el final del video
function leeQuietos(salida, duracion) {
  const tramos = []; let ini = null;
  for (const m of String(salida).matchAll(/freeze_(start|end): ([0-9.]+)/g)) {
    if (m[1] === 'start') ini = Number(m[2]);
    else if (ini != null) { tramos.push([r2(ini), r2(Number(m[2]))]); ini = null; }
  }
  if (ini != null) tramos.push([r2(ini), r2(duracion)]);
  return tramos;
}
// Junta los tramos quietos que quedan a menos de «junta» segundos uno del otro (ffmpeg parte un plano lento en pedazos)
function juntaQuietos(tramos, junta = QUIETO.junta) {
  const out = [];
  for (const [a, b] of [...(tramos || [])].sort((x, y) => x[0] - y[0])) {
    const u = out[out.length - 1];
    if (u && a - u[1] <= junta + 1e-9) u[1] = Math.max(u[1], b); else out.push([a, b]);
  }
  return out;
}
// Lo que va en la revisión: los quietos de «minimo» segundos o más (ya juntos) y el inicio si está casi quieto
function revisionQuietos(salida, duracion) {
  const t = juntaQuietos(leeQuietos(salida, duracion));
  return { quietos: t.filter(q => q[1] - q[0] >= QUIETO.minimo - 1e-9), inicio_quieto: t.find(q => q[0] <= 0.25 && q[1] - q[0] >= QUIETO.inicio - 1e-9) || null };
}
// La voz (words.json: [inicio, fin, palabra]): fin de la primera frase, huecos de más de 1 s y lo que queda sin voz al final
function revisionDeVoz(words, duracion) {
  if (!words || !words.length) return { gancho: null, huecos: null, finSinVoz: null };   // sin voz no hay nada que revisar
  const primera = words.find(w => /[.?!…]$/.test(String(w[2])));
  const huecos = [];
  for (let i = 1; i < words.length; i++) if (words[i][0] - words[i - 1][1] > 1) huecos.push([r2(words[i - 1][1]), r2(words[i][0])]);
  return { gancho: primera ? r2(primera[1]) : null, huecos, finSinVoz: r2(Math.max(0, duracion - words.at(-1)[1])) };
}
// Los argumentos de ffmpeg para buscar los planos casi quietos (en chiquito, sin audio: es rápido)
const argsQuietos = archivo => ['-v', 'info', '-i', archivo, '-an', '-vf', 'scale=180:-2,freezedetect=n=' + QUIETO.tolerancia + ':d=' + QUIETO.deteccion, '-f', 'null', '-'];

// El inicio (7-dic-2026, regla H): la primera frase dice la acción que se ve; no niega ni abre con una cifra. Los que abrieron así
// (la lata, la gasolina, el antibiótico) fueron los peores inicios del canal en tres redes.
const NIEGA = /(^|[\s,¿¡«(])(no|nunca|jamás|ni)(?=[\s,.;:!?»)]|$)/i;
const CIFRA = /\d|(^|[\s,¿¡«(])(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|cincuenta|cien|ciento|cientos|mil|millón|millones|por ciento)(?=[\s,.;:!?»)]|$)|%/i;
function revisaInicio(frase) {
  const t = String(frase || '').replace(/\s+/g, ' ').trim();
  return { primera_frase: t || null, niega: !!t && NIEGA.test(t), cifra: !!t && CIFRA.test(t) };
}
// La primera frase de la voz (words.json: hasta la primera palabra que acaba en . ? ! …)
function primeraFrase(words) {
  const out = [];
  for (const w of words || []) { out.push(String(w[2])); if (/[.?!…]["»)]?$/.test(String(w[2]))) break; }
  return out.join(' ');
}
const revisionDelInicio = words => revisaInicio(primeraFrase(words));
// Una línea para el mensaje de un trabajo (vacía si el inicio está bien)
function avisoInicio(frase) {
  const r = revisaInicio(frase);
  if (!r.niega && !r.cifra) return '';
  return ' Ojo: la primera frase ' + (r.niega && r.cifra ? 'niega y abre con una cifra' : r.niega ? 'niega' : 'abre con una cifra') + ' («' + r.primera_frase.slice(0, 120) + '»). Los inicios así fueron los peores del canal: que diga la acción que se ve (regla H).';
}

module.exports = { QUIETO, leeQuietos, juntaQuietos, revisionQuietos, revisionDeVoz, argsQuietos, revisaInicio, primeraFrase, revisionDelInicio, avisoInicio };
