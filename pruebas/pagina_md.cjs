// Cómo dibuja la página los textos largos (radar, estudios, respuestas): la función markdown() de plantilla.html,
// con un «documento» de mentiras que solo guarda qué se creó y en qué orden.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'plantilla.html'), 'utf8'), i = html.indexOf('function markdown(texto) {');
const fuente = html.slice(i, html.indexOf('// Una respuesta larga', i));
const el = (etiqueta, clase) => ({ tagName: etiqueta.toUpperCase(), clase: clase || null, hijos: [], dataset: {}, append(...x) { this.hijos.push(...x); } });
const markdown = new Function('el', 'textoMd', fuente + ';return markdown')(el, t => t);
const listas = caja => caja.hijos.filter(h => h.tagName === 'OL' || h.tagName === 'UL');

test('una lista numerada con renglones de guion debajo de cada número sigue su cuenta: 1, 2, 3 (no «1.» en todos)', () => {
  const caja = markdown('1. Asador\n   - quién lo sacó\n2. Licuadora\n   - quién lo sacó\n   - cómo lo buscan\n3. Taladro\n');
  const ol = listas(caja).filter(l => l.tagName === 'OL');
  assert.equal(ol.length, 3);
  assert.deepEqual(ol.map(l => l.start ?? 1), [1, 2, 3]);
  assert.deepEqual(ol.map(l => l.hijos[0].hijos[0]), ['Asador', 'Licuadora', 'Taladro']);
  assert.deepEqual(listas(caja).filter(l => l.tagName === 'UL').map(l => l.hijos.length), [1, 2]);
});

test('una lista numerada seguida, o dos listas aparte, se dibujan como estaban', () => {
  const seguida = listas(markdown('1. uno\n2. dos\n3. tres'));
  assert.equal(seguida.length, 1); assert.equal(seguida[0].hijos.length, 3); assert.equal(seguida[0].start ?? 1, 1);
  const dos = listas(markdown('1. uno\n2. dos\n\nTexto en medio.\n\n1. otra\n2. más'));
  assert.deepEqual(dos.map(l => [l.tagName, l.hijos.length, l.start ?? 1]), [['OL', 2, 1], ['OL', 2, 1]]);
});

// ---------- los enlaces: solo los de un video de YouTube se pueden tocar; lo demás sigue como texto ----------
const j = html.indexOf('const ENLACE_YT'), fuenteTexto = html.slice(j, html.indexOf('function markdown(texto) {', j));
const doc = { createDocumentFragment: () => el('frag'), createTextNode: t => t };
const elTexto = (etiqueta, clase, texto) => Object.assign(el(etiqueta, clase), { texto: texto ?? null });
const textoMd = new Function('el', 'document', fuenteTexto + ';return textoMd')(elTexto, doc);

test('un enlace a un video de YouTube (youtu.be) se vuelve un enlace que se puede tocar, en otra pestaña', () => {
  const f = textoMd('Canal: «Título», 4 mil vistas — https://youtu.be/50siMZfrOH4');
  assert.equal(f.hijos[0], 'Canal: «Título», 4 mil vistas — ');
  const a = f.hijos[1];
  assert.deepEqual([a.tagName, a.texto, a.href, a.target, a.rel], ['A', 'https://youtu.be/50siMZfrOH4', 'https://youtu.be/50siMZfrOH4', '_blank', 'noopener noreferrer']);
  const dos = textoMd('**Uno** https://youtu.be/aaaaaaaaaaa y https://youtu.be/bbbbbbbbbbb.');
  assert.deepEqual(dos.hijos.map(h => h.tagName || h), ['B', ' ', 'A', ' y ', 'A', '.']);
});

test('cualquier otra dirección se queda como texto (lo escribió otra gente o una IA: no se vuelve enlace)', () => {
  for (const t of ['mira https://sitio-raro.example/premio', 'https://youtu.be.sitio-raro.example/50siMZfrOH4', 'http://youtu.be/50siMZfrOH4', 'https://youtu.be/corto', 'javascript:alert(1)'])
    assert.deepEqual(textoMd(t).hijos, [t]);
});
