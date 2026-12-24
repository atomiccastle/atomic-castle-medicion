// El radar de los lunes y el sistema SEO (24-dic-2026): cómo busca la gente cada aparato en YouTube y si a tu canal ya
// llegó gente buscándolo. Los datos de estas pruebas son inventados.
const test = require('node:test'), assert = require('node:assert/strict');
const r = require('../radar_seo.js');

test('sinArticulo: el nombre del aparato como se escribe en el buscador, sin «el/la/tu…» y en minúsculas', () => {
  assert.equal(r.sinArticulo('El asador'), 'asador');
  assert.equal(r.sinArticulo('Los paneles solares'), 'paneles solares');
  assert.equal(r.sinArticulo('La Xbox Series X'), 'xbox series x');
  assert.equal(r.sinArticulo('Tu licuadora'), 'licuadora');
  assert.equal(r.sinArticulo('Elevador'), 'elevador');   // «el» pegado a la palabra no es artículo
  assert.equal(r.sinArticulo('  '), ''); assert.equal(r.sinArticulo(null), '');
});

test('semillas: el nombre solo (dos veces, como hace yt.js) y «como funciona …» con su artículo (en plural, «como funcionan»)', () => {
  assert.deepEqual(r.semillas('La licuadora'), ['licuadora', 'licuadora ', 'como funciona la licuadora']);
  assert.deepEqual(r.semillas('Los paneles solares'), ['paneles solares', 'paneles solares ', 'como funcionan los paneles solares']);
  assert.deepEqual(r.semillas('Tu taladro'), ['taladro', 'taladro ', 'como funciona taladro']);   // «tu» no se busca
  assert.deepEqual(r.semillas(''), []);
});

test('asiLoBuscan: de lo que sugiere YouTube, solo lo que nombra el aparato, sin repetir y sin el nombre solo; primero las de «como funciona» (2 como mucho) y luego las demás en su orden', () => {
  const listas = [['licuadora', 'licuadora oster', 'licuadoras industriales', 'batidora de mano', 'Licuadora Oster'],
    ['como funciona la licuadora', 'como funciona la licuadora por dentro', 'como funciona el motor']];
  assert.deepEqual(r.asiLoBuscan('La licuadora', listas), ['como funciona la licuadora', 'como funciona la licuadora por dentro', 'licuadora oster', 'licuadoras industriales']);
  const muchas = [['licuadora oster', 'licuadora de mano'], ['como funciona la licuadora', 'cómo funciona la licuadora por dentro', 'como funciona la licuadora de vaso', 'como funcionan las licuadoras']];
  assert.deepEqual(r.asiLoBuscan('La licuadora', muchas), ['como funciona la licuadora', 'cómo funciona la licuadora por dentro', 'licuadora oster', 'licuadora de mano']);   // de «como funciona», solo 2
  assert.deepEqual(r.asiLoBuscan('La licuadora', listas, { max: 3 }), ['como funciona la licuadora', 'como funciona la licuadora por dentro', 'licuadora oster']);
  assert.deepEqual(r.asiLoBuscan('El nivel láser', [['nivelador de piso', 'laser de gato']]), []);   // nada nombra el aparato
  assert.deepEqual(r.asiLoBuscan('La licuadora', null), []); assert.deepEqual(r.asiLoBuscan('La licuadora', [null, ['licuadoras']]), ['licuadoras']);
});

test('asiLoBuscan: lo que escribió otra gente entra limpio, en un renglón y sin lo que el Studio tomaría por formato', () => {
  assert.deepEqual(r.asiLoBuscan('La licuadora', [['licuadora <b>rota</b>\n`x` **ya** | [aquí]']]), ['licuadora rota x ya aquí']);
});

test('teBuscan: las búsquedas con que ya llegó gente a tus videos y que nombran el aparato, de más a menos vistas', () => {
  const videos = [
    { nombre: 'Batidora', palabras: { lista: [{ palabra: 'batidora', vistas: 45 }, { palabra: 'licuadora', vistas: 10 }, { palabra: 'licuadoras para negocio', vistas: 4 }, { palabra: 'licuadora casera', vistas: 2 }] } },
    { nombre: 'Tostador', palabras: { lista: [{ palabra: 'Licuadora', vistas: 6 }, { palabra: 'pan tostado', vistas: 6 }] } },
    { nombre: 'Lata', palabras: null }, { nombre: 'Sin lista', palabras: {} }];
  assert.deepEqual(r.teBuscan('La licuadora', videos), [{ palabra: 'licuadora', vistas: 10, video: 'Batidora' }, { palabra: 'Licuadora', vistas: 6, video: 'Tostador' }, { palabra: 'licuadoras para negocio', vistas: 4, video: 'Batidora' }]);
  assert.deepEqual(r.teBuscan('La licuadora', videos, { max: 1 }), [{ palabra: 'licuadora', vistas: 10, video: 'Batidora' }]);
  assert.deepEqual(r.teBuscan('La licuadora', videos, { min: 5 }).map(x => x.vistas), [10, 6]);   // con menos vistas no cuenta (3 si no se dice)
  assert.deepEqual(r.teBuscan('El elevador', videos), []); assert.deepEqual(r.teBuscan('La licuadora', null), []);
});

test('leeBusquedas: pide cada semilla de cada aparato; si YouTube no contesta nada de un aparato queda sin leer (null), no «sin búsquedas»', async () => {
  const pedidas = [];
  const pide = async q => { pedidas.push(q); if (q.includes('asador')) throw new Error('HTTP 429'); return q === 'licuadora' ? ['licuadora oster'] : []; };
  const b = await r.leeBusquedas(['La licuadora', 'El asador', 'El elevador'], { pide, espera: async () => {} });
  assert.deepEqual(b, { 'La licuadora': ['licuadora oster'], 'El asador': null, 'El elevador': [] });
  assert.deepEqual(pedidas.slice(0, 3), ['licuadora', 'licuadora ', 'como funciona la licuadora']);
});

test('leeBusquedas: si una semilla falla y otra contesta, vale lo que contestó; con dos aparatos seguidos sin respuesta deja de pedir', async () => {
  const pedidas = [];
  const pide = async q => { pedidas.push(q); if (q === 'licuadora' || /asador|elevador/.test(q)) throw new Error('sin red'); return /^licuadora $/.test(q) ? ['licuadora de mano'] : []; };
  const b = await r.leeBusquedas(['La licuadora', 'El asador', 'El elevador', 'El taladro'], { pide, espera: async () => {} });
  assert.deepEqual(b, { 'La licuadora': ['licuadora de mano'], 'El asador': null, 'El elevador': null, 'El taladro': null });
  assert.ok(!pedidas.some(q => q.includes('taladro')));   // ya no se le pidió
});

test('conSeo: a cada tema del radar le pone cómo lo buscan y si ya te lo buscan', async () => {
  const temas = [{ aparato: 'La licuadora' }, { aparato: 'El asador' }];
  const aprendido = { videos: [{ nombre: 'Batidora', palabras: { lista: [{ palabra: 'licuadora', vistas: 10 }] } }] };
  await r.conSeo(temas, { aprendido, pide: async q => (q.startsWith('licuadora') ? ['licuadora oster'] : (() => { throw new Error('x'); })()), espera: async () => {} });
  assert.deepEqual(temas, [{ aparato: 'La licuadora', busquedas: ['licuadora oster'], te_buscan: [{ palabra: 'licuadora', vistas: 10, video: 'Batidora' }] },
    { aparato: 'El asador', busquedas: null, te_buscan: [] }]);
  const sin = [{ aparato: 'La licuadora' }]; await r.conSeo(sin, { aprendido: null, pide: async () => [], espera: async () => {} });
  assert.deepEqual(sin, [{ aparato: 'La licuadora', busquedas: [], te_buscan: [] }]);   // sin lo aprendido, no truena
});

test('lineasDe: los renglones que el radar agrega debajo de cada tema', () => {
  assert.deepEqual(r.lineasDe({ busquedas: ['como funciona la licuadora', 'licuadora oster'], te_buscan: [{ palabra: 'licuadora', vistas: 12, video: 'Batidora' }, { palabra: 'licuadoras', vistas: 4, video: 'Tostador' }] }),
    ['   - Así lo busca la gente en YouTube: «como funciona la licuadora», «licuadora oster».',
      '   - A tu canal ya llegó gente buscándolo: «licuadora» (12 vistas, llegaron a tu video «Batidora»), «licuadoras» (4 vistas, llegaron a tu video «Tostador»).']);
  assert.deepEqual(r.lineasDe({ busquedas: [], te_buscan: [] }), ['   - YouTube no sugiere búsquedas con ese nombre; puede que la gente lo llame de otra forma.']);
  assert.deepEqual(r.lineasDe({ busquedas: null, te_buscan: [] }), []);   // no se pudo leer: aquí no se dice nada, lo dice el aviso
  assert.deepEqual(r.lineasDe({}), []);
});

test('avisoDe: dice de cuántos temas no se pudo leer cómo se buscan; si se leyeron todos, nada', () => {
  assert.equal(r.avisoDe([{ busquedas: ['a'] }, { busquedas: [] }]), null);
  assert.equal(r.avisoDe([{ busquedas: ['a'] }, { busquedas: null }, { busquedas: null }]), 'De 2 de los 3 temas no se pudo leer cómo los busca la gente (YouTube no contestó).');
  assert.equal(r.avisoDe([{ busquedas: null }]), 'No se pudo leer cómo busca la gente este tema (YouTube no contestó).');
});
