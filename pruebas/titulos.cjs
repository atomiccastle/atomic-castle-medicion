// node pruebas/titulos.cjs — los títulos los escribe Claude con los números del nicho (18-dic-2026)
const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const T = require('../hub/titulos.js'), ahora = Date.parse('2026-12-18T00:00:00Z');
const s = (t, o, extra = {}) => ({ t, p: '2026-12-01', o, v: 100000, canal: 'A', idioma: 'es', ...extra });
test('los ganadores: en español, con vistas, recientes, máximo 2 por canal y sin repetidos', () => {
  const g = T.ganadores({ a: s('El uno de los títulos #shorts', 9), b: s('El dos de los títulos', 8), c: s('El tres de los títulos', 7), d: s('The one in English here', 99, { idioma: 'en' }), e: s('Muy viejo pero ganador', 50, { p: '2025-01-01', canal: 'B' }), f: s('Con muy pocas vistas hoy', 50, { v: 900, canal: 'C' }), g: s('El uno de los títulos', 6, { canal: 'D' }) }, { ahora });
  assert.deepEqual(g.map(x => x.t), ['El uno de los títulos', 'El dos de los títulos']);
});
test('los dos últimos del canal salen aparte, aunque sean de hoy', () => {
  const p = T.propios({ youtube: [{ titulo: 'Hoy', publicado: '2026-12-17T20:00:00Z', vistas: 0 }, { titulo: 'Viejo', publicado: '2026-12-01T00:00:00Z', vistas: 10 }, { titulo: 'Mejor', publicado: '2026-11-20T00:00:00Z', vistas: 99 }] }, ahora);
  assert.deepEqual(p.ultimos, ['Hoy', 'Viejo']); assert.deepEqual(p.lista.map(x => x.t), ['Mejor', 'Viejo']);
});
test('sin datos la orden sigue saliendo', () => { assert.equal(T.contexto('', { nicho: null, ultima: null }), ''); });
test('la página ya no pide títulos a Ultron', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'plantilla.html'), 'utf8'), /califica-titulo|calificaTituloHub|Que Ultron lo califique/);
});
test('la página ya no pide a Ultron que opine ni sugiera cambios en el guion', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'plantilla.html'), 'utf8'), /hub\/guion\/(opina|sugerencia)|Lo que revisa Ultron|Calificación de Ultron|pideOpinion|revisaGuion|propuestaPrimera|APRENDIDO_HUB/);
});
