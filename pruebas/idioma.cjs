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
