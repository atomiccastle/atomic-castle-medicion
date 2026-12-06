// El guion en el Video Hub: partir el .md en frases y escribir de vuelta solo la narración. Ejecutar con node --test pruebas/*.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../hub/guion.js');

const MD = [
  '# Prueba: el foco',
  '**Duración:** 0:10',
  '',
  '## Títulos',
  '',
  '1. Uno',
  '',
  '## Narración seguida (para ElevenLabs)',
  '',
  '> 29-nov: nota de un cambio.',
  '',
  'Voz Montero, una sola toma (`generations_count` 1).',
  '',
  'Cada foco esconde un alambrito. No hace nada… hasta que se funde.',
  'Tu foquito aguanta dos volts. ¿Y el tomacorriente? Da ciento veinte.',
  '',
  '## Para el video',
  '',
  '| Frase | Lo que se ve |',
  '|---|---|',
  '| Gancho | El árbol |',
  ''].join('\n');

test('cortaFrases corta en punto, pregunta o puntos suspensivos seguidos de mayúscula (no antes de minúscula)', () => {
  assert.deepEqual(G.cortaFrases('Cada foco esconde un alambrito. No hace nada… hasta que se funde.'), ['Cada foco esconde un alambrito.', 'No hace nada… hasta que se funde.']);
  assert.deepEqual(G.cortaFrases('Aguanta dos volts. ¿Y el tomacorriente? «Da» ciento veinte.'), ['Aguanta dos volts.', '¿Y el tomacorriente?', '«Da» ciento veinte.']);
});

test('leeGuion saca la narración en párrafos y frases con su id, sin la nota ni la línea de la voz', () => {
  const g = G.leeGuion(MD);
  assert.equal(g.titulo, 'Prueba: el foco');
  assert.deepEqual(g.parrafos, [
    [{ id: 'p1f1', texto: 'Cada foco esconde un alambrito.' }, { id: 'p1f2', texto: 'No hace nada… hasta que se funde.' }],
    [{ id: 'p2f1', texto: 'Tu foquito aguanta dos volts.' }, { id: 'p2f2', texto: '¿Y el tomacorriente?' }, { id: 'p2f3', texto: 'Da ciento veinte.' }]]);
  assert.deepEqual(g.otras.map(x => x.titulo), ['Títulos', 'Para el video']);
  assert.match(g.otras[1].md, /\| Gancho \| El árbol \|/);
});

test('escribeNarracion cambia solo las líneas de la narración (una frase cambiada y una borrada)', () => {
  const g = G.leeGuion(MD);
  g.parrafos[0][1].texto = 'No hace nada.';
  g.parrafos[1][1].texto = '';
  const nuevo = G.escribeNarracion(MD, g.parrafos);
  const esperado = MD.replace('Cada foco esconde un alambrito. No hace nada… hasta que se funde.', 'Cada foco esconde un alambrito. No hace nada.')
    .replace('Tu foquito aguanta dos volts. ¿Y el tomacorriente? Da ciento veinte.', 'Tu foquito aguanta dos volts. Da ciento veinte.');
  assert.equal(nuevo, esperado);
  // con saltos de Windows los respeta
  assert.equal(G.escribeNarracion(MD.replace(/\n/g, '\r\n'), g.parrafos), esperado.replace(/\n/g, '\r\n'));
});

test('un párrafo que queda vacío se quita con su línea', () => {
  const g = G.leeGuion(MD);
  g.parrafos[1] = g.parrafos[1].map(f => ({ ...f, texto: '' }));
  const nuevo = G.escribeNarracion(MD, g.parrafos);
  assert.ok(!nuevo.includes('Tu foquito'));
  assert.ok(nuevo.includes('Cada foco esconde un alambrito. No hace nada… hasta que se funde.\n\n## Para el video'));
});

test('con las marcas de narración usa solo lo de adentro', () => {
  const md = '# T\n\n## Narración seguida (para ElevenLabs)\n\nInstrucciones para la voz.\n\n<!-- narración -->\nUna frase. Otra frase.\n<!-- fin -->\n\nNota al final.\n';
  const g = G.leeGuion(md);
  assert.deepEqual(g.parrafos.map(p => p.map(f => f.texto)), [['Una frase.', 'Otra frase.']]);
});

test('sin la sección de narración lo dice', () => {
  assert.throws(() => G.leeGuion('# T\n\n## Títulos\n\nUno\n'), /No encontré la narración/);
});

test('huella da 12 letras hexadecimales y cambia si cambia el texto', () => {
  assert.match(G.huella(MD), /^[0-9a-f]{12}$/);
  assert.notEqual(G.huella(MD), G.huella(MD + ' '));
});

test('corpusGuiones junta el gancho de cada guion con cómo le fue a su video (mejores, peores) y los últimos ganchos', () => {
  const md = g => '# T\n\n## Narración seguida (para ElevenLabs)\n\n' + g + ' Otra frase.\n';
  const archivos = [{ nombre: 'maquina.md', md: md('A la moneda con hilo, la máquina le corta el hilo.'), mtime: 5 }, { nombre: 'lata.md', md: md('El hoyito de tu lata no es para el popote.'), mtime: 9 },
    { nombre: 'pavo.md', md: md('El botón de tu pavo salta solo.'), mtime: 7 }, { nombre: 'nuevo.md', md: md('Cada foco esconde un alambrito.'), mtime: 10 }, { nombre: 'roto.md', md: '# sin narración', mtime: 1 }];
  const mapa = { 'maquina.md': 'Máquina expendedora', 'lata.md': 'Lata', 'pavo.md': 'Pavo', 'camion.md': 'Tu bolsa no cae' };
  const videos = [{ nombre: 'Máquina expendedora', total: { estado: 'evaluado', veces: 294.3 } }, { nombre: 'Lata', total: { estado: 'evaluado', veces: 0.1 } },
    { nombre: 'Pavo', total: { estado: 'evaluado', veces: 12.8 } }, { nombre: 'Tu bolsa no cae en una caja vacía', total: { estado: 'pendiente' } }];
  const c = G.corpusGuiones(archivos, mapa, videos);
  assert.deepEqual(c.mejores.map(x => [x.guion, x.veces]), [['maquina.md', 294.3], ['pavo.md', 12.8]]);   // solo los que pasaron de lo normal
  assert.equal(c.mejores[0].gancho, 'A la moneda con hilo, la máquina le corta el hilo.');
  assert.deepEqual(c.peores.map(x => x.guion), ['lata.md']);              // solo los de menos de 1× lo normal
  assert.deepEqual(c.ultimos, ['Cada foco esconde un alambrito.', 'El hoyito de tu lata no es para el popote.', 'El botón de tu pavo salta solo.', 'A la moneda con hilo, la máquina le corta el hilo.']);
  assert.equal(c.ultimosDe[0].gancho, 'Cada foco esconde un alambrito.'); assert.match(c.ultimosDe[0].guion, /.md$/, 'con su archivo, para no compararse consigo mismo');
  assert.equal(c.guiones, 4);
});
