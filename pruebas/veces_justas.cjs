// Las «veces» justas (veces_justas.js), la regla para recomendar un video de otro canal. Todos los datos son inventados.
// 24-dic-2026. El Studio recomendó videos de 2 mil vistas de un canal que normalmente hace 35 por video («52 veces lo normal de su
// canal»). El usuario: «no puedes recomendar este tipo de videos que no son virales… están peores que los míos». Dos mínimos
// atados a su canal después, pidió: «no sigas mis reglas y propónme lo que es correcto». Lo correcto: lo normal de un canal nunca
// cuenta como menos de 10,000 vistas, y se recomienda desde 5 veces. Así ningún recomendado tiene menos de 50,000 vistas.
const test = require('node:test');
const assert = require('node:assert/strict');
const j = require('../veces_justas.js');

test('vecesJustas: lo normal de un canal nunca cuenta como menos de 10,000 vistas', () => {
  assert.equal(j.NORMAL_MINIMO, 10000);
  assert.equal(j.vecesJustas(131000, 3742.9), 13.1);   // un canal que hace 35 por video: no son 3,743 veces, son 13
  assert.equal(j.vecesJustas(1800, 51.4), 0.1);         // el video que molestó al usuario (0.18: el número se corta, no se redondea)
  assert.equal(j.vecesJustas(60000, 30), 6);            // un canal de 2,000: se cuenta como si hiciera 10,000
  assert.equal(j.vecesJustas(60000, 6), 6);             // un canal de 10,000 justos
  assert.equal(j.vecesJustas(900000, 5.4), 5.4);        // un canal grande: sus veces de siempre
  assert.equal(j.vecesJustas(900000, 2.6), 2.6);
});
test('vecesJustas: nunca se redondea hacia arriba, para que 49,999 vistas no pasen por 5 veces', () => {
  assert.equal(j.vecesJustas(49999, 900), 4.9);
  assert.equal(j.vecesJustas(50000, 900), 5);
  assert.equal(j.vecesJustas(99999, 900), 9.9);
  for (let d = 1; d <= 999; d++) assert.equal(j.vecesJustas(90000000, d / 10), d / 10, 'un número de un decimal queda igual: ' + d / 10);
});
test('vecesJustas: sin vistas o sin veces no hay número (y no se inventa)', () => {
  for (const [vistas, veces] of [[null, 50], [undefined, 50], [90000, null], [90000, undefined], [NaN, 5], [90000, NaN], ['muchas', 5]])
    assert.equal(j.vecesJustas(vistas, veces), null);
  assert.equal(j.vecesJustas(0, 0), 0);
});
test('vecesJustas: aplicarla sobre un número ya justo lo deja igual', () => {
  for (const [vistas, veces] of [[131000, 3742.9], [1800, 51.4], [900000, 5.4], [52345, 77.7]]) {
    const una = j.vecesJustas(vistas, veces);
    assert.equal(j.vecesJustas(vistas, una), una);
  }
});
test('valeRecomendar: desde 5 veces justas; es decir, nunca con menos de 50,000 vistas', () => {
  assert.equal(j.VECES_PARA_RECOMENDAR, 5);
  assert.equal(j.valeRecomendar({ vistas: 1800, outlier: 52 }), false);
  assert.equal(j.valeRecomendar({ vistas: 49999, veces: 900 }), false);
  assert.equal(j.valeRecomendar({ vistas: 50000, veces: 900 }), true);
  assert.equal(j.valeRecomendar({ vistas: 131000, outlier: 3743 }), true);
  assert.equal(j.valeRecomendar({ vistas: 5000000, outlier: 4.9 }), false);   // muchas vistas, pero es lo normal de ese canal
  assert.equal(j.valeRecomendar({ vistas: null, outlier: 50 }), false);
  assert.equal(j.valeRecomendar({ vistas: 90000 }), false);                    // sin saber cuántas veces
  assert.equal(j.valeRecomendar(null), false);
});
test('rivalesJustos: las veces justas en lo que subieron, en los virales y en el catálogo; los virales, solo desde 5 y en su orden nuevo', () => {
  const rv = { leido: '2026-12-24T10:00:00Z', canales: [{ nombre: 'Canal chico inventado', mediana: 35 }, { nombre: 'Canal grande inventado', mediana: 300000 }],
    recientes: [{ id: 'r1', vistas: 1800, outlier: 51.4, por_hora: 90 }, { id: 'r2', vistas: 2400000, outlier: 8, por_hora: 60000 }, { id: 'r3', vistas: 500, outlier: null, por_hora: 5 }],
    virales: [{ id: 'v1', vistas: 131000, outlier: 3742.9 }, { id: 'v2', vistas: 37000, outlier: 1057.1 }, { id: 'v3', vistas: 6000000, outlier: 20 }],
    catalogo: [{ c: 0, id: 'r1', t: 'Uno', p: '2026-12-23', v: 1800, o: 51.4 }, { c: 1, id: 'r2', t: 'Dos', p: '2026-12-22', v: 2400000, o: 8 }, { c: 0, id: 'x', t: 'Tres', p: '2026-12-20', v: 40, o: null }] };
  const copia = JSON.parse(JSON.stringify(rv)), s = j.rivalesJustos(rv);
  assert.deepEqual(rv, copia, 'no cambia lo que recibe: la estadística de temas lee el archivo tal cual');
  assert.deepEqual(s.recientes.map(x => [x.id, x.outlier]), [['r1', 0.1], ['r2', 8], ['r3', null]], 'lo que subieron sigue en su orden (por hora)');
  assert.equal(s.recientes[1].por_hora, 60000);
  assert.deepEqual(s.virales.map(x => [x.id, x.outlier]), [['v3', 20], ['v1', 13.1]], 'el de 37 mil vistas ya no es viral, y el canal grande va primero');
  assert.deepEqual(s.catalogo.map(x => x.o), [0.1, 8, null]);
  assert.equal(s.catalogo[0].t, 'Uno');
  assert.equal(s.leido, rv.leido);
  assert.deepEqual(s.canales, rv.canales);
});
test('rivalesJustos: sin datos, o sin alguna de sus listas, no truena', () => {
  assert.equal(j.rivalesJustos(null), null);
  assert.deepEqual(j.rivalesJustos({ leido: 'x' }), { leido: 'x', recientes: [], virales: [] });
});
test('globalJusto: las veces justas en el radar de todo YouTube, del que más al que menos', () => {
  const g = { leido: '2026-12-24T10:00:00Z', dias: 7, videos: [{ id: 'a', vistas: 25000, veces: 400 }, { id: 'b', vistas: 800000, veces: 90 }, { id: 'c', vistas: 3000000, veces: 12 }, { id: 'd', vistas: 70000, veces: null }] };
  const copia = JSON.parse(JSON.stringify(g)), s = j.globalJusto(g);
  assert.deepEqual(g, copia);
  assert.deepEqual(s.videos.map(x => [x.id, x.veces]), [['b', 80], ['c', 12], ['a', 2.5], ['d', null]]);
  assert.equal(s.dias, 7);
  assert.equal(j.globalJusto(null), null);
  assert.deepEqual(j.globalJusto({ dias: 7 }), { dias: 7, videos: [] });
});

// Quién usa la regla. Estos programas piden datos a YouTube o arman la página entera y no se pueden correr aquí: se revisa en su
// texto que sigan pasando por veces_justas.js. Si alguien quita la llamada, los números inflados vuelven sin que nada más falle.
const fs = require('node:fs'), path = require('node:path');
const codigo = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
test('rivales.js guarda las veces justas en lo que subieron y en los virales, y el número sin ajustar en el catálogo', () => {
  const s = codigo('rivales.js');
  assert.match(s, /require\('\.\/veces_justas\.js'\)/);
  assert.match(s, /outlier: vecesJustas\(v\.vistas, deSuCanal\)/);
  assert.match(s, /catalogo\.push\(\{[^}]*\bo: deSuCanal \}\)/);
});
test('tablero.js manda a la página y a los avisos los rivales y el radar de todo YouTube con sus veces justas', () => {
  const s = codigo('tablero.js');
  assert.equal((s.match(/rivalesJustos\(JSON\.parse\(fs\.readFileSync\(path\.join\(DATOS, 'rivales\.json'\)/g) || []).length, 2, 'la página y los avisos');
  assert.match(s, /globalJusto\(JSON\.parse\(fs\.readFileSync\(path\.join\(DATOS, 'radar_global\.json'\)/);
});
test('radar_semanal.js escoge sus candidatos con las veces justas y desde las veces para recomendar', () => {
  const s = codigo('radar_semanal.js');
  assert.equal((s.match(/veces: justas\.vecesJustas\(x\.vistas, x\.(outlier|veces)\)/g) || []).length, 2, 'los de rivales y los de todo YouTube');
  assert.match(s, /x\.veces >= justas\.VECES_PARA_RECOMENDAR/);
  assert.doesNotMatch(s, /pisoDeVistas|conResultados/);
});
