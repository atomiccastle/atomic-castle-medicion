// Pasar las notas entre el Video Hub y la carpeta del video, en el formato de la vista previa (vista-previa/notas.js):
// así el proceso de CLAUDE.md («Corrige el video con las notas que dejé») sigue igual, y las notas hechas regresan al hub.
const path = require('path');
const VP = require(path.join(__dirname, '..', '..', 'vista-previa', 'notas.js'));
const SEG_POR_CUADRO = 1.6, MAX_SUBIR = 95 * 1024 * 1024;

const indicePalabra = (words, t) => { let i = 0; for (let k = 0; k < (words || []).length; k++) { if (words[k][0] <= t + 1e-6) i = k; else break; } return i; };
const fraseEn = (words, t) => { if (!words || !words.length) return null; const i = indicePalabra(words, t); return words.slice(Math.max(0, i - 6), i + 7).map(w => w[2]).join(' '); };

// Una nota del hub, como nota de la carpeta
function aNotaDeCarpeta(h, { fps, escenas, words, size }) {
  const t = h.t, esc = (escenas || []).find(e => t >= e.t0 && t < e.t1);
  return {
    id: h.id, created: h.creado, status: h.estado === 'hecha' ? 'hecha' : 'pendiente', updated: h.actualizado,
    t, frame: Number.isSafeInteger(h.frame) ? h.frame : Math.round(t * fps), time: VP.fmtTime(t, fps),
    scene: esc ? esc.name : null, voice: fraseEn(words, t), para: h.para, text: h.texto,
    mark: h.zona ? { x: h.zona.x, y: h.zona.y, w: h.zona.w, h: h.zona.h } : null, size: size || { w: 1080, h: 1920 },
    image: h.foto ? 'notas/' + h.id + '.jpg' : null, anchor: VP.anchorFor(t, words), origen: 'hub',
    respuesta: h.respuesta ?? null, estadoHub: h.estado,
  };
}
// Las de la carpeta que no vienen del hub se quedan tal cual. De una nota del hub que ya estaba en la carpeta, el tiempo, el
// ancla y la frase son los de la carpeta (la vista previa pudo reacomodarla tras una voz nueva); el texto, el «Para» y la zona,
// los del hub. Reabierta en el hub vuelve a pendiente; hecha aquí o allá, se queda hecha (con la respuesta que haya).
function juntaNotas(enCarpeta, delHub) {
  const previas = new Map(enCarpeta.map(n => [n.id, n])), ids = new Set(delHub.map(n => n.id));
  const juntas = delHub.map(h => {
    const c = previas.get(h.id); if (!c) return h;
    const hecha = h.estadoHub === 'reabierta' ? false : h.status === 'hecha' || c.status === 'hecha';
    return { ...c, para: h.para, text: h.text, mark: h.mark || c.mark, image: h.image || c.image, status: hecha ? 'hecha' : 'pendiente',
      respuesta: h.respuesta || c.respuesta || null, updated: h.updated ?? c.updated, origen: 'hub', estadoHub: h.estadoHub };
  });
  return [...enCarpeta.filter(n => !ids.has(n.id)), ...juntas].sort((a, b) => a.t - b.t);
}
// Las notas del hub que Claude dejó hechas, con una línea de lo que cambió
function hechasDeCarpeta(notasCarpeta, idsHub) {
  return notasCarpeta.filter(n => n.status === 'hecha' && idsHub.has(n.id)).map(n => ({ id: n.id, respuesta: String(n.respuesta || 'Hecha por Claude').slice(0, 300) }));
}
const necesitaBajar = bytes => bytes > MAX_SUBIR;
// Cuánto va a tardar el borrador nuevo: los cuadros de las escenas tocadas (con medio segundo de margen a cada lado)
// a 1.6 s por cuadro; una nota de Audio, unos 2 min; una de Guion (voz nueva) o «todo el video», el borrador completo
function estimaMinutos(notas, escenas, fps, duracion) {
  const completo = notas.some(n => n.para === 'Guion' || /todo el video/i.test(n.texto || ''));
  if (completo) return { minutos: Math.round(duracion * fps * SEG_POR_CUADRO / 60), completo: true };
  const tocadas = new Map(); let audio = false;
  for (const n of notas) {
    if (n.para === 'Audio') { audio = true; continue; }
    const e = (escenas || []).find(x => n.t >= x.t0 && n.t < x.t1) || { name: 't' + Math.floor(n.t / 15), t0: n.t, t1: n.t + 15 };
    tocadas.set(e.name, e.t1 - e.t0 + 1);
  }
  const seg = [...tocadas.values()].reduce((a, s) => a + s * fps * SEG_POR_CUADRO, 0) + (audio ? 120 : 0);
  return { minutos: Math.max(2, Math.round(seg / 60)), completo: false };
}

module.exports = { aNotaDeCarpeta, juntaNotas, hechasDeCarpeta, necesitaBajar, estimaMinutos, fraseEn };
