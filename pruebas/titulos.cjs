// node pruebas/titulos.cjs — las reglas de títulos y miniaturas se borraron el 22-dic-2026: solo queda que lleven SEO
const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
test('las órdenes piden SEO en títulos y miniaturas y ya no traen las reglas viejas', () => {
  const f = fs.readFileSync(path.join(__dirname, '..', 'hub', 'trabajos.js'), 'utf8'), o = require('../hub/trabajos.js').ordenMiniaturas('x', 'C:/x');
  assert.match(f, /const TITULOS_SEO = /); assert.equal(f.split('TITULOS_SEO +').length - 1, 2, 'va en el guion y en el texto'); assert.match(o, /palabras con las que la gente busca/);
  assert.doesNotMatch(f, /titulos\.js|receta 3|califica-miniatura/); assert.doesNotMatch(o, /flecha|la favorita|4 palabras|#EE8A0E|camion-basura/);
});
test('la página ya no pide títulos a Ultron', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'plantilla.html'), 'utf8'), /califica-titulo|calificaTituloHub|Que Ultron lo califique/);
});
test('la página ya no pide a Ultron que opine ni sugiera cambios en el guion', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'plantilla.html'), 'utf8'), /hub\/guion\/(opina|sugerencia)|Lo que revisa Ultron|Calificación de Ultron|pideOpinion|revisaGuion|propuestaPrimera|APRENDIDO_HUB/);
});
