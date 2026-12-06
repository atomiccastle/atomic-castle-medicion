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
