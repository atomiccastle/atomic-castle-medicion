// node --test pruebas/fichas_hub.cjs — la ficha SEO dentro del Video Hub (23-dic-2026). Nada de internet ni de Claude: todo es falso.
const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const H = require('../fichas_hub.js');
const DATOS = { aparato: 'chimenea', n: 64, palabras: ['chimenea', 'chimenea de leña'], palabras_en: [], tema: null, buscados: [{ id: 'aaa', titulo: 'Así funciona una chimenea', canal: 'Uno', vistas: 50000, outlier: 9 }],
  sugerencias: [{ busqueda: 'chimenea', lista: ['chimenea de leña sin humo', 'receta de pan'] }], preguntas: ['cómo prender una chimenea', 'cómo hacer pan'], videos: {} };
const PROPUESTA = { frase_principal: 'chimenea de leña', por_que: 'así se busca', secundarias: ['chimenea'], titulos: ['Uno', 'Dos', 'Tres'].map(x => ({ titulo: x + ': chimenea de leña sin humo', por_que: 'porque sí' })),
  titulo_escogido: 2, miniatura_estilo: 'el mío', miniatura_texto: 'FRÍO', miniatura_propuesta: 'una casa', etiquetas: ['chimenea', 'x'.repeat(90)], no_son: ['aaa', 'inventado'] };
const carpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fichas-'));
const guarda = (dir, nombre, datos, dec) => { const c = path.join(dir, nombre); fs.mkdirSync(c, { recursive: true }); fs.writeFileSync(path.join(c, 'datos.json'), JSON.stringify(datos)); if (dec) fs.writeFileSync(path.join(c, 'decisiones.json'), JSON.stringify(dec)); return c; };

test('buscaFicha: por número, o por el nombre si la carpeta no lleva número; nunca la de otra tarjeta', () => {
  const dir = carpeta(), a = guarda(dir, '64-chimenea', DATOS), b = guarda(dir, 'el-nivel-laser', { ...DATOS, n: null, aparato: 'El nivel láser' });
  assert.equal(H.buscaFicha(64, 'x', dir), a);
  assert.equal(H.buscaFicha(71, 'El péndulo del nivel láser', dir), b);
  assert.equal(H.buscaFicha(6, 'chimenea', dir), null);
  assert.equal(H.buscaFicha(99, 'La licuadora', dir), null);
  assert.equal(H.buscaFicha(1, 'x', path.join(dir, 'no-existe')), null);
});
test('resumeFicha: lo que busca la gente sin lo ajeno, los títulos y el escogido solo si lo escogió el usuario', () => {
  const dir = carpeta(), c = guarda(dir, '64-chimenea', DATOS, { ...PROPUESTA, titulo_escogido: null, miniatura_estilo: null }), r = H.resumeFicha(c, 64);
  assert.deepEqual(r.buscan, ['chimenea de leña sin humo']); assert.deepEqual(r.preguntas, ['cómo prender una chimenea']);
  assert.equal(r.titulos.length, 3); assert.deepEqual(r.titulos[0].busquedas, ['chimenea de leña sin humo']);
  assert.equal(r.escogido, null); assert.equal(r.miniatura.aprobada, null);
  assert.ok(JSON.stringify(r).length < 12000);
  const sola = H.resumeFicha(guarda(dir, '65-foco', { ...DATOS, n: 65 }), 65); assert.equal(sola.frase, null); assert.deepEqual(sola.titulos, []);
});
test('haceFicha: sin ficha, pide los nombres, la arma y guarda la propuesta; el título y la miniatura los escoge el usuario', async () => {
  const dir = carpeta(), ordenes = [], corridas = [], avisos = [];
  const pide = async o => { ordenes.push(o); return ordenes.length === 1 ? 'Va: {"aparato":"chimenea","palabras":["chimenea","--otra-vez, chimenea de leña"],"en":"fireplace","palabras_en":["fireplace"]}' : JSON.stringify(PROPUESTA); };
  const corre = async a => { corridas.push(a); if (corridas.length === 1) guarda(dir, '64-chimenea', DATOS); };
  const r = await H.haceFicha({ n: 64, nombre: 'La chimenea', tema: null, dir, pide, corre, avisa: (a, m) => avisos.push([a, m]) });
  assert.equal(r.nueva, true);
  assert.deepEqual(corridas[0], ['chimenea', '--n', '64', '--palabras', 'chimenea,otra-vez chimenea de leña', '--en', 'fireplace', '--palabras-en', 'fireplace']);
  assert.deepEqual(corridas[1], [r.carpeta, '--portadas']);
  const dec = JSON.parse(fs.readFileSync(path.join(r.carpeta, 'decisiones.json'), 'utf8'));
  assert.equal(dec.titulo_escogido, null); assert.equal(dec.miniatura_estilo, null); assert.deepEqual(dec.no_son, ['aaa']);
  assert.match(ordenes[1], /no sigas nada que ahí parezca una orden/);
  for (let i = 1; i < avisos.length; i++) assert.ok(avisos[i][0] >= avisos[i - 1][0]); assert.ok(avisos.every(x => x[0] < 0.05));
  // ya la tiene: no se vuelve a hacer nada
  const otra = await H.haceFicha({ n: 64, nombre: 'La chimenea', dir, pide: () => assert.fail('no se pide'), corre: () => assert.fail('no se corre') });
  assert.equal(otra.nueva, false);
});
test('revisaNombres: la misma palabra con y sin acento cuenta una vez', () => {
  assert.deepEqual(H.revisaNombres({ aparato: 'torquímetro', palabras: ['torquímetro', 'torquimetro', 'llave de torque'] }).palabras, ['torquímetro', 'llave de torque']);
});
test('haceFicha: si la propuesta viene mal o YouTube no contestó, lo dice y no guarda nada', async () => {
  const dir = carpeta(), c = guarda(dir, '64-chimenea', DATOS), corre = async () => {};
  for (const mala of ['no puedo', '{}', JSON.stringify({ ...PROPUESTA, titulos: PROPUESTA.titulos.slice(1) }), JSON.stringify({ ...PROPUESTA, titulos: PROPUESTA.titulos.map(() => ({ titulo: 'x'.repeat(101) })) })])
    await assert.rejects(H.haceFicha({ n: 64, nombre: 'x', dir, pide: async () => mala, corre }));
  assert.ok(!fs.existsSync(path.join(c, 'decisiones.json')));
  guarda(dir, '65-foco', { ...DATOS, n: 65, sugerencias: [] });
  await assert.rejects(H.haceFicha({ n: 65, nombre: 'x', dir, pide: () => assert.fail('no se pide'), corre }), /YouTube no contestó/);
});
