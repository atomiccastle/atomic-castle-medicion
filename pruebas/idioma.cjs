// El inglés de la página: que cada texto tenga sus mismos huecos y que no toque lo que escribe el usuario
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), pares = JSON.parse(fs.readFileSync(path.join(raiz, 'idiomas', 'en.json'), 'utf8'));
const html = fs.readFileSync(path.join(raiz, 'plantilla.html'), 'utf8'), i = html.indexOf('function hazTraductor');
const t = new Function(html.slice(i, html.indexOf('if (IDIOMA === "en") {', i)) + ';return hazTraductor')()(pares);

test('cada texto en inglés lleva los mismos huecos que en español', () => {
  for (const [es, en] of pares) assert.equal((en.match(/\{\}/g) || []).length, (es.match(/\{\}/g) || []).length, es);
});
test('traduce textos fijos, con números y pegados', () => {
  const casos = { 'Borrador listo': 'Draft ready', 'salió el Nov 26': 'published on Nov 26', 'Faltan 8.9M. Llegarías el Feb 2 (mañana)': null, '· Espera tu visto bueno': '· Waiting for your OK',
    'Hombres de 25 a 44 años, sobre todo de Mexico.': 'Men aged 25 to 44, mostly from Mexico.', ' vistas': ' views', '«Pavo» está despegando en YouTube': '“Pavo” is taking off on YouTube' };
  for (const [es, en] of Object.entries(casos)) if (en) assert.equal(t(es), en);
});
test('no toca frases del usuario, comentarios ni guiones', () => {
  for (const s of ['el mejor video de la vida', 'La olla exprés, por dentro', 'desde que vi esto ya no duermo', 'Y si le pongo un alambre ?', 'Tu amoxicilina revienta bacterias, pero a tu gripa no.', 'en la escuela de mi hijo', 'hace mucho calor aquí, ¿no?'])
    assert.equal(t(s), s);
});
// Negocio: la sección «Reparto de lo ganado» (24-dic-2026) sale completa en inglés; el nombre que tú le pusiste al equipo no se toca
test('el reparto de lo ganado sale completo en inglés', () => {
  const casos = {
    'Reparto de lo ganado': 'Where your earnings go',
    'De todo lo ganado hasta hoy: primero los gastos, luego la tarjeta del equipo y después invertir.': 'From everything earned so far: expenses first, then the equipment card, then investing.',
    'A la tarjeta del equipo': 'To the equipment card',
    'A la tarjeta del equipo · Cámara nueva': 'To the equipment card · Cámara nueva',
    '$660.00 de $3,000.00': '$660.00 of $3,000.00', 'Faltan $2,340.00': '$2,340.00 to go', 'Completa': 'Paid off',
    'Para invertir': 'To invest', 'Empieza cuando la tarjeta quede en cero': 'Starts when the card is down to zero',
    'Lo que sobra después de los gastos y el equipo': "What's left after expenses and equipment",
    'Lo ganado todavía no cubre los gastos: faltan $40.00.': "Earnings don't cover expenses yet: $40.00 to go.",
    'Es lo que le toca a cada cosa; el pago a la tarjeta lo haces tú. Los intereses que te cobre la tarjeta anótalos como gasto: se descuentan solos.':
      "This is each one's share; you make the card payment yourself. Enter any interest the card charges as an expense: it's deducted automatically." };
  for (const [es, en] of Object.entries(casos)) assert.equal(t(es), en, es);
});
test('la prueba de cada tema del Banco sale completa en inglés', () => {
  const casos = { 'Pegó en español: 591K': 'Hit in Spanish: 591K', 'Sin prueba en español': 'No proof in Spanish', 'Dónde pegó': 'Where it hit', 'Con prueba': 'With proof', 'Sin prueba': 'No proof',
    'Taller Inventado: «Un molino inventado», 300K vistas en YouTube, 6 veces lo normal de su canal': "Taller Inventado: “Un molino inventado”, 300K views on YouTube, 6 times its channel's normal" };
  for (const [es, en] of Object.entries(casos)) assert.equal(t(es), en, es);
});
// «¿Le creo a cómo va?» (25-dic-2026): la respuesta y las bolitas salen completas en inglés, y el nombre del video no se toca
test('«¿Le creo a cómo va?» sale completo en inglés', () => {
  const casos = {
    'A las 6 horas iba a 2.6× lo normal': 'At 6 hours it was at 2.6× normal', 'A los 3 días iba a más de 20× lo normal': 'At 3 days it was at more than 20× normal',
    'Créele: va bien': "Trust it: it's doing well", 'No lo des por perdido': "Don't give up on it",
    '15 de 18 veces que ibas así, a los 3 días estabas arriba de lo normal.': '15 of 18 times you were here, at 3 days you were above normal.',
    '7 de 7 veces que ibas así, a los 7 días seguías abajo de lo normal. Son pocos casos.': "7 of 7 times you were here, at 7 days you were still below normal. That's only a few cases.",
    'Instagram: a las 3 horas iba a 1.1× y a los 3 días llegó a 1.4× lo normal.': 'Instagram: at 3 hours it was at 1.1× and at 3 days it reached 1.4× normal.',
    'Cada bolita es una vez que ibas así: verde, terminó arriba; hueca, abajo. Tócala para ver qué video fue. Salen de 9 videos: cada red cuenta aparte.':
      'Each dot is one time you were here: green ended above; hollow, below. Tap it to see which video it was. They come from 9 videos: each network counts separately.',
    'Un aparato inventado, Instagram: terminó arriba': 'Un aparato inventado, Instagram: ended above',
    'Cómo le fue a cada video · 2 propuestas': 'How each video did · 2 proposals',
    'A las 24 horas: 1,585 de 1,589 terminaron arriba a los 3 días.': 'At 24 hours: 1,585 of 1,589 ended above at 3 days.',
    'El 12 ene dijo que pegarían 25 de cada 100 y pegaron 18 (se compararon 17 Shorts).': 'On 12 ene it said 25 of every 100 would hit, and 18 did (17 Shorts compared).' };
  for (const [es, en] of Object.entries(casos)) assert.equal(t(es), en, es);
});
