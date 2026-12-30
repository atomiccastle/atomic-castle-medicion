// ¿Un video de verdad despegó? (29-dic-2026). El aviso «¡Despegó…!» llegaba con cada video en su primera hora, con 2 o 3 mil vistas:
// comparaba sus vistas por hora contra la mediana de TODOS los videos, y los viejos casi no se mueven (de 1 a 50 por hora), así que
// cualquier video nuevo salía «cientos de veces lo normal». Ahora se miran las vistas que ya juntó: 3 veces o más lo que tus otros
// videos juntan en sus primeros 3 días en esa red. (Que además siga subiendo rápido lo pide tablero.js con UMBRAL_HORA.)
// Repasada con las mediciones guardadas, en Facebook solo avisa de los que sí terminaron muy arriba de lo normal.
const PEGA = 3, MIN_COMPARABLES = 3;
const mediana = l => { const s = l.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// normales: las vistas de tus otros videos a los 3 días en esa red. Devuelve cuántas veces lo normal lleva ya, o null si no despegó.
function vecesDespegue({ vistas, normales }) {
  const l = (normales || []).filter(Number.isFinite); if (!Number.isFinite(vistas) || l.length < MIN_COMPARABLES) return null;
  const m = mediana(l), veces = m > 0 ? vistas / m : 0;
  return veces >= PEGA ? Math.round(veces * 10) / 10 : null;
}
// A veces una red contesta 0 vistas y a la siguiente medición regresa el número bueno: parece que subió todo en una hora.
// serie: [[ms, vistas]]; la lectura de hace una hora es mala si antes de ella ya había más vistas.
function lecturaMala(serie, { ahora, vistas, cambio, horas }) {
  const t = ahora - horas * 36e5, base = vistas - cambio;
  return serie.some(p => p[0] < t - 6e4 && p[1] > base * 1.1);
}
module.exports = { vecesDespegue, lecturaMala, PEGA };
