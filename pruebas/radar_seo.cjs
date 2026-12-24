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

// ---------- 24-dic-2026, segunda vuelta: el nombre tal cual y el nombre más corto ----------
// En el primer radar con búsquedas, 4 de 12 temas salieron «YouTube no sugiere búsquedas con ese nombre». En uno no era
// cierto (YouTube contestaba ese mismo nombre) y en otro YouTube sugería el nombre recortado por el final.
const sinAcentos = q => q.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

test('talCual: YouTube contestó el mismo nombre del aparato (sin fijarse en acentos ni mayúsculas)', () => {
  assert.equal(r.talCual('El cohete de agua con paracaídas', [['cohete de agua con paracaidas'], null]), true);
  assert.equal(r.talCual('El cohete de agua con paracaídas', [null, ['Cohete de Agua con Paracaídas']]), true);
  assert.equal(r.talCual('El cohete de agua con paracaídas', [['cohete de agua'], ['cohete de agua con paracaidas casero']]), false);
  assert.equal(r.talCual('El cohete', null), false); assert.equal(r.talCual('', [['']]), false);
});

test('masCorto: el nombre recortado por el final que sugiere YouTube, si conserva más de la mitad de las palabras con contenido (el más largo)', () => {
  assert.equal(r.masCorto('La máquina peladora de papas de feria', [['maquina peladora', 'Máquina peladora de papas', 'maquinas de feria antiguas'], null, []]), 'Máquina peladora de papas');
  assert.equal(r.masCorto('La máquina peladora de papas de feria', [['maquina peladora', 'papas de feria', 'peladora de papas de feria']]), null);   // la mitad o menos, o no empieza igual
  assert.equal(r.masCorto('El asador', [['asador']]), null);            // el nombre entero no es «más corto»
  assert.equal(r.masCorto('El cohete de agua', [['cohete']]), null);    // una sola palabra con contenido no basta
  assert.equal(r.masCorto('El cohete de agua', null), null);
});

test('leeTemas: si con el nombre completo no sale nada y YouTube sugiere el nombre recortado, vuelve a preguntar con ese', async () => {
  const pedidas = [];
  const pide = async q => { pedidas.push(q); return ({
    'maquina peladora de papas de feria': ['maquina peladora de papas', 'ferias de pueblo'],
    'maquina peladora de papas': ['maquina peladora de papas', 'maquina peladora de papas casera'],
    'maquina peladora de papas ': ['maquina peladora de papas industrial'],
    'como funciona la maquina peladora de papas': ['como funciona la maquina peladora de papas'],
  })[sinAcentos(q)] || []; };
  const t = await r.leeTemas(['La máquina peladora de papas de feria'], { pide, espera: async () => {} });
  assert.deepEqual(t, { 'La máquina peladora de papas de feria': { busquedas: ['como funciona la maquina peladora de papas', 'maquina peladora de papas casera', 'maquina peladora de papas industrial'], tal_cual: false, mas_corto: 'maquina peladora de papas' } });
  assert.deepEqual(pedidas.map(sinAcentos), ['maquina peladora de papas de feria', 'maquina peladora de papas de feria ', 'como funciona la maquina peladora de papas de feria',
    'maquina peladora de papas', 'maquina peladora de papas ', 'como funciona la maquina peladora de papas']);
});

test('leeTemas: si YouTube contesta solo el mismo nombre queda dicho (tal_cual) y no se pregunta con otro; lo normal no pide de más', async () => {
  const pedidas = [];
  const pide = async q => { pedidas.push(q); return q === 'cohete de agua con paracaidas' ? ['cohete de agua con paracaidas', 'cohete de agua'] : q === 'licuadora' ? ['licuadora', 'licuadora oster'] : []; };
  const t = await r.leeTemas(['El cohete de agua con paracaidas', 'La licuadora', 'El elevador'], { pide, espera: async () => {} });
  assert.deepEqual(t, { 'El cohete de agua con paracaidas': { busquedas: [], tal_cual: true, mas_corto: null },
    'La licuadora': { busquedas: ['licuadora oster'], tal_cual: true, mas_corto: null }, 'El elevador': { busquedas: [], tal_cual: false, mas_corto: null } });
  assert.equal(pedidas.length, 9);
});

test('leeTemas: lo que no contestó YouTube queda sin leer (null); si la segunda vuelta falla, vale el nombre más corto que ya había sugerido', async () => {
  const pide = async q => { if (/asador/.test(q) || q.startsWith('maquina peladora de papas') && !q.includes('feria') || q.startsWith('como funciona la maquina peladora de papas') && !q.includes('feria')) throw new Error('HTTP 429');
    return q === 'maquina peladora de papas de feria' ? ['maquina peladora de papas'] : []; };
  const t = await r.leeTemas(['El asador', 'La maquina peladora de papas de feria'], { pide, espera: async () => {} });
  assert.deepEqual(t, { 'El asador': null, 'La maquina peladora de papas de feria': { busquedas: [], tal_cual: false, mas_corto: 'maquina peladora de papas' } });
});

test('conSeo: el nombre tal cual y el más corto se anotan en el tema solo cuando los hay', async () => {
  const temas = [{ aparato: 'El cohete de agua con paracaidas' }, { aparato: 'La maquina peladora de papas de feria' }, { aparato: 'La licuadora' }];
  const pide = async q => q === 'cohete de agua con paracaidas' ? ['cohete de agua con paracaidas'] : q === 'maquina peladora de papas de feria' ? ['maquina peladora de papas'] : q === 'maquina peladora de papas ' ? ['maquina peladora de papas casera'] : q === 'licuadora' ? ['licuadora', 'licuadora oster'] : [];
  await r.conSeo(temas, { pide, espera: async () => {} });
  assert.deepEqual(temas, [{ aparato: 'El cohete de agua con paracaidas', busquedas: [], tal_cual: true, te_buscan: [] },
    { aparato: 'La maquina peladora de papas de feria', busquedas: ['maquina peladora de papas casera'], mas_corto: 'maquina peladora de papas', te_buscan: [] },
    { aparato: 'La licuadora', busquedas: ['licuadora oster'], te_buscan: [] }]);
});

test('lineasDe: dice cuando la gente lo busca con ese mismo nombre y cuando lo busca con uno más corto', () => {
  assert.deepEqual(r.lineasDe({ busquedas: [], tal_cual: true }), ['   - Así lo busca la gente en YouTube: con ese mismo nombre. YouTube no sugiere ninguna otra frase con él.']);
  assert.deepEqual(r.lineasDe({ busquedas: ['licuadora oster'], tal_cual: true }), ['   - Así lo busca la gente en YouTube: «licuadora oster».']);   // con otras frases, el nombre solo no dice nada nuevo
  assert.deepEqual(r.lineasDe({ busquedas: ['maquina peladora de papas casera'], mas_corto: 'maquina peladora de papas' }),
    ['   - Así lo busca la gente en YouTube, con un nombre más corto: «maquina peladora de papas», «maquina peladora de papas casera».']);
  assert.deepEqual(r.lineasDe({ busquedas: [], mas_corto: 'maquina peladora de papas' }), ['   - Así lo busca la gente en YouTube, con un nombre más corto: «maquina peladora de papas».']);
});

// El piso de vistas (24-dic-2026): el radar metió solos al banco dos temas por videos de 2 y 3 mil vistas de un canal que
// normalmente hace 35 por video. Un video solo cuenta si tiene al menos las vistas que hacen normalmente los videos propios.
test('pisoDeVistas: la mitad de lo normal de los videos propios en YouTube, según la tabla de posiciones; sin ese dato, un piso fijo', () => {
  const pos = { redes: { youtube: { tabla: [{ nombre: 'Canal grande', normal: 400000 }, { nombre: 'El canal propio', normal: 28350.4, yo: true }, { nombre: 'Canal chico', normal: 35.5 }] },
    facebook: { tabla: [{ nombre: 'El canal propio', normal: 900, yo: true }] } } };
  assert.equal(r.pisoDeVistas(pos), 14175);
  for (const p of [null, {}, { redes: {} }, { redes: { youtube: {} } }, { redes: { youtube: { tabla: [{ nombre: 'Otro', normal: 5 }] } } }, { redes: { youtube: { tabla: [{ nombre: 'El canal propio', normal: 0, yo: true }] } } }])
    assert.equal(r.pisoDeVistas(p), r.PISO_SIN_DATO);
  assert.equal(r.PISO_SIN_DATO, 10000);
});
test('conResultados: deja fuera los videos con menos vistas que el piso, por muchas veces que le ganen a su canal', () => {
  const videos = [{ id: 'a', vistas: 1800, veces: 52 }, { id: 'b', vistas: 300000, veces: 210 }, { id: 'c', vistas: 28350, veces: 6 }, { id: 'd', vistas: null, veces: 900 }, { id: 'e', vistas: 28349, veces: 800 }];
  assert.deepEqual(r.conResultados(videos, 28350).map(v => v.id), ['b', 'c']);
  assert.deepEqual(r.conResultados(null, 28350), []);
});
