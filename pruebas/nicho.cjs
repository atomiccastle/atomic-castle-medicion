// El nicho, canal por canal (nicho.js). Todo con canales inventados.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const nicho = require('../nicho.js');

const id = letra => 'UC' + letra.repeat(22);
const L = { mano: [id('a'), id('b'), id('f')], descubiertos: [id('c'), id('d'), id('e'), id('b'), id('g')],
  revision: { [id('c')]: 'si', [id('d')]: 'no', [id('b')]: 'no', [id('z')]: 'si', [id('f')]: 'comparar', [id('g')]: 'comparar' } };

test('estadoDe: tu lista es tu nicho; lo que halló solo el radar, solo si ya se revisó y pasó', () => {
  assert.equal(nicho.estadoDe(id('a'), L), 'nicho');
  assert.equal(nicho.estadoDe(id('c'), L), 'nicho', 'lo halló el radar y la revisión dijo que sí');
  assert.equal(nicho.estadoDe(id('d'), L), 'fuera', 'lo halló el radar y la revisión dijo que no');
  assert.equal(nicho.estadoDe(id('e'), L), 'sin_revisar', 'lo halló el radar y nadie lo ha revisado');
  assert.equal(nicho.estadoDe(id('x'), L), 'desconocido', 'no está en ninguna lista');
  assert.equal(nicho.estadoDe(id('z'), L), 'nicho', 'revisado y aceptado, aunque ya no esté en la lista de hallados');
});
test('estadoDe: un canal de tu lista escrita a mano no lo saca ninguna revisión', () => {
  assert.equal(nicho.estadoDe(id('b'), L), 'nicho');
});
test('estadoDe: «comparar» es un canal que se mide para compararte, pero cuyos temas no son los de tu público', () => {
  assert.equal(nicho.estadoDe(id('f'), L), 'comparar', 'aunque esté en tu lista escrita a mano: lo decidiste tú');
  assert.equal(nicho.estadoDe(id('g'), L), 'comparar', 'o lo haya hallado el radar');
  assert.equal(nicho.delNicho(id('f'), L), false, 'sus videos no se recomiendan');
  assert.equal(nicho.delNicho(id('g'), L), false);
});
test('seVigila: se siguen los canales de tu nicho y los que se miden para comparar; no los que quedaron fuera ni los que faltan de revisar', () => {
  assert.equal(nicho.seVigila(id('a'), L), true);
  assert.equal(nicho.seVigila(id('c'), L), true);
  assert.equal(nicho.seVigila(id('f'), L), true, 'se mide para comparar: sus cuentas de otras redes se siguen');
  assert.equal(nicho.seVigila(id('d'), L), false, 'quedó fuera');
  assert.equal(nicho.seVigila(id('e'), L), false, 'todavía no se revisa: no se le buscan cuentas');
  assert.equal(nicho.seVigila(id('x'), L), false);
  assert.equal(nicho.seVigila(undefined, L), false);
});
test('estadoDe y delNicho: sin canal o sin listas, no es del nicho', () => {
  assert.equal(nicho.estadoDe(undefined, L), 'desconocido');
  assert.equal(nicho.estadoDe(id('a'), null), 'desconocido');
  assert.equal(nicho.delNicho(null, L), false);
  assert.equal(nicho.delNicho(id('a'), L), true);
  assert.equal(nicho.delNicho(id('e'), L), false);
  assert.equal(nicho.delNicho(id('d'), L), false);
});

test('leeNicho: lee las cuatro listas y la revisión; las líneas con # al inicio no cuentan', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nicho-'));
  try {
    fs.writeFileSync(path.join(dir, 'canales.txt'), '# Canales del nicho\n' + id('a') + '   # Canal A\n# ' + id('q') + '   # quitado a mano\n');
    fs.writeFileSync(path.join(dir, 'canales-ingles.txt'), id('b') + '   # Canal B\r\n');
    fs.writeFileSync(path.join(dir, 'canales-descubiertos.txt'), '# cabecera\n' + id('c') + '   # Canal C (2026-01-01 · 9× su normal)\n');
    fs.writeFileSync(path.join(dir, 'canales-descubiertos-ingles.txt'), id('d') + '   # Canal D\n' + id('e') + '\n');
    fs.writeFileSync(path.join(dir, 'canales-revisados.txt'), '# Revisión de nicho\n' + id('c') + '   si   # Canal C (explica motores)\n' + id('d') + '   no   # Canal D (clips sin explicar)\n' + id('e') + '   quizá   # no vale\n# ' + id('f') + '   no\n' + id('b') + '   comparar   # Canal B (se mide, pero no es tu público)\n');
    const l = nicho.leeNicho(dir);
    assert.deepEqual(l.mano, [id('a'), id('b')]);
    assert.deepEqual(l.descubiertos, [id('c'), id('d'), id('e')]);
    assert.deepEqual(l.revision, { [id('c')]: 'si', [id('d')]: 'no', [id('b')]: 'comparar' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('leeNicho: sin archivos no truena; nada es del nicho', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nicho-'));
  try {
    const l = nicho.leeNicho(dir);
    assert.deepEqual(l, { mano: [], descubiertos: [], revision: {} });
    assert.equal(nicho.delNicho(id('a'), l), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const fila = (letra, o) => ({ id: 'v-' + letra, canal: 'Canal ' + letra, canal_id: id(letra), titulo: 'Título', vistas: 900000, outlier: 20, ...o });
test('rivalesDelNicho: lo que subieron se queda marcado; en los virales solo quedan los de tu nicho', () => {
  const rv = { leido: 'hoy', canales: [{ id: id('a') }, { id: id('e') }], recientes: [fila('a'), fila('e'), fila('d'), fila('x'), { id: 'sin-canal', vistas: 5 }, fila('f')],
    virales: [fila('a'), fila('c'), fila('e'), fila('d'), fila('f')], catalogo: [{ c: 0, id: 'v-a', o: 3 }] };
  const antes = JSON.stringify(rv), r = nicho.rivalesDelNicho(rv, L);
  assert.equal(JSON.stringify(rv), antes, 'no cambia lo que recibe');
  assert.deepEqual(r.recientes.map(x => [x.id, x.fuera_de_nicho ?? null]), [['v-a', null], ['v-e', 'sin_revisar'], ['v-d', 'fuera'], ['v-x', 'desconocido'], ['sin-canal', 'desconocido'], ['v-f', 'comparar']],
    'la marca dice por qué: la página le pone a cada uno su etiqueta');
  assert.equal('fuera_de_nicho' in r.recientes[0], false, 'los de tu nicho van como venían');
  assert.deepEqual(r.virales.map(x => x.id), ['v-a', 'v-c']);
  assert.equal(r.leido, 'hoy'); assert.deepEqual(r.catalogo, rv.catalogo); assert.deepEqual(r.canales, rv.canales);
  assert.equal(nicho.rivalesDelNicho(null, L), null);
  assert.deepEqual(nicho.rivalesDelNicho({}, L), { recientes: [], virales: [] });
});
test('sinPase: un canal que halló el radar y que la revisión dejó fuera o todavía no revisa', () => {
  assert.equal(nicho.sinPase(id('d'), L), true);
  assert.equal(nicho.sinPase(id('e'), L), true);
  assert.equal(nicho.sinPase(id('f'), L), true, 'ni uno que se mide solo para comparar');
  assert.equal(nicho.sinPase(id('a'), L), false);
  assert.equal(nicho.sinPase(id('c'), L), false);
  assert.equal(nicho.sinPase(id('x'), L), false, 'uno que no está en ninguna lista no ha pasado por la revisión');
  assert.equal(nicho.sinPase(undefined, L), false);
});
test('globalDelNicho: marca los de canales que la revisión dejó fuera o no ha revisado; los de canales que nadie conoce siguen igual', () => {
  const g = { leido: 'hoy', videos: [fila('a', { veces: 30 }), fila('x', { veces: 80 }), fila('e', { veces: 12 }), fila('d', { veces: 40 }), { id: 'sin-canal', veces: 9 }, fila('g', { veces: 50 })] };
  const antes = JSON.stringify(g), r = nicho.globalDelNicho(g, L);
  assert.equal(JSON.stringify(g), antes);
  assert.deepEqual(r.videos.map(x => [x.id, x.fuera_de_nicho ?? null]), [['v-a', null], ['v-x', null], ['v-e', 'sin_revisar'], ['v-d', 'fuera'], ['sin-canal', null], ['v-g', 'comparar']],
    'el radar en todo YouTube existe para hallar lo de afuera: un canal desconocido no se castiga');
  assert.equal(r.leido, 'hoy');
  assert.equal(nicho.globalDelNicho(null, L), null);
});

test('conVeredicto: agrega la línea del canal o cambia la que ya tenía, sin tocar las demás', () => {
  const t0 = nicho.conVeredicto('', id('c'), 'si', 'Canal C (explica motores)');
  assert.match(t0, /^# /, 'un archivo nuevo empieza con su explicación');
  assert.ok(t0.endsWith(id('c') + '   si   # Canal C (explica motores)\n'));
  const t1 = nicho.conVeredicto(t0, id('d'), 'no', 'Canal D');
  const t2 = nicho.conVeredicto(t1, id('c'), 'no', 'Canal C (cambió de tema)\ncon salto');
  assert.equal(t2.split('\n').filter(l => l.startsWith(id('c'))).length, 1);
  assert.ok(t2.includes(id('c') + '   no   # Canal C (cambió de tema) con salto\n'));
  assert.ok(t2.includes(id('d') + '   no   # Canal D\n'));
  assert.equal(t2.split('\n').filter(l => l.startsWith('#')).length, t0.split('\n').filter(l => l.startsWith('#')).length, 'la explicación no se repite');
  assert.ok(nicho.conVeredicto(t2, id('d'), 'comparar', 'Canal D (se mide, no es tu público)').includes(id('d') + '   comparar   # Canal D (se mide, no es tu público)\n'));
  assert.throws(() => nicho.conVeredicto(t2, id('c'), 'tal vez', 'x'));
  assert.throws(() => nicho.conVeredicto(t2, 'no-es-canal', 'si', 'x'));
});
test('conVeredicto: lo que escribe lo vuelve a leer leeNicho', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nicho-'));
  try {
    fs.writeFileSync(path.join(dir, 'canales-revisados.txt'), nicho.conVeredicto(nicho.conVeredicto('', id('c'), 'si', 'Canal C'), id('d'), 'no', 'Canal D'));
    assert.deepEqual(nicho.leeNicho(dir).revision, { [id('c')]: 'si', [id('d')]: 'no' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('pendientes: los canales que halló el radar y nadie ha revisado, con sus últimos títulos', () => {
  const rv = { canales: [{ id: id('a'), nombre: 'A' }, { id: id('e'), nombre: 'Canal E', idioma: 'en', subs: 5000 }],
    catalogo: [{ c: 1, id: 'v1', t: 'Uno', p: '2026-01-02', v: 10 }, { c: 1, id: 'v2', t: 'Dos', p: '2026-01-03', v: 20 }, { c: 0, id: 'v3', t: 'Tres', p: '2026-01-01', v: 5 }] };
  assert.deepEqual(nicho.pendientes(L, rv), [{ id: id('e'), nombre: 'Canal E', idioma: 'en', subs: 5000, titulos: ['Dos', 'Uno'] }]);
  assert.deepEqual(nicho.pendientes(L, null), [{ id: id('e'), nombre: null, idioma: null, subs: null, titulos: [] }]);
});

// Quién usa la regla. Estos programas piden datos a YouTube o arman la página entera y no se pueden correr aquí: se revisa en su
// texto que sigan pasando por nicho.js. Si alguien quita la llamada, vuelven las recomendaciones de canales que no son del nicho.
const codigo = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
test('rivales.js no mide los canales que la revisión dejó fuera del nicho', () => {
  const s = codigo('rivales.js');
  assert.match(s, /require\('\.\/nicho\.js'\)/);
  assert.match(s, /\.filter\(c => nicho\.estadoDe\(c\.id, LISTAS\) !== 'fuera'\)/);
});
test('descubre_canales.js no vuelve a meter un canal que la revisión dejó fuera', () => {
  const s = codigo('descubre_canales.js');
  assert.match(s, /require\('\.\/nicho\.js'\)/);
  assert.match(s, /yaVigilados = new Set\(\[[^\]]*\.\.\.fueraDelNicho\]\)/);
  assert.match(s, /fueraDelNicho = Object\.entries\(nicho\.leeNicho\(RIV\)\.revision\)\.filter\(\(\[, v\]\) => v === 'no'\)\.map\(\(\[id\]\) => id\)/);
});
test('tablero.js manda a la página y a los avisos solo recomendaciones de tu nicho', () => {
  const s = codigo('tablero.js');
  assert.equal((s.match(/nicho\.rivalesDelNicho\(require\('\.\/veces_justas\.js'\)\.rivalesJustos\(/g) || []).length, 2, 'la página y los avisos');
  assert.match(s, /nicho\.globalDelNicho\(require\('\.\/veces_justas\.js'\)\.globalJusto\(/);
  assert.match(s, /\(rv\.recientes \|\| \[\]\)\.filter\(x => !x\.fuera_de_nicho && \(x\.outlier \|\| 0\) >= 20/, 'un video de un canal que no es del nicho no avisa al teléfono');
});
test('radar_semanal.js solo cuenta videos de canales de tu nicho', () => {
  const s = codigo('radar_semanal.js');
  assert.match(s, /require\('\.\/nicho\.js'\)/);
  assert.match(s, /for \(const x of rivales\.virales \|\| \[\]\) if \(nicho\.delNicho\(x\.canal_id, LISTAS\)\)/, 'de tus rivales, solo canales del nicho');
  assert.match(s, /for \(const x of global\.videos \|\| \[\]\) if \(!nicho\.sinPase\(x\.canal_id, LISTAS\) && !vistos\.has\(x\.id\)\)/, 'de todo YouTube, todos menos los de canales que la revisión dejó fuera o no ha revisado');
});
test('las cuentas de otras redes solo se buscan para los canales que se vigilan', () => {
  const comun = codigo('nicho_comun.js'), ig = codigo('nicho_instagram.js');
  assert.match(comun, /require\('\.\/nicho\.js'\)/); assert.match(ig, /require\('\.\/nicho\.js'\)/);
  assert.match(comun, /if \(m && !idioma\.has\(m\[1\]\) && nicho\.seVigila\(m\[1\], listas\)\) idioma\.set\(m\[1\], i\)/, 'Facebook y TikTok (canalesRivales)');
  assert.match(ig, /if \(m && nicho\.seVigila\(m\[1\], listas\)\) ids\.push\(m\[1\]\)/, 'Instagram (descubre)');
});
test('nicho.js sube solo la revisión, con las mismas comprobaciones que la copia diaria', () => {
  const s = codigo('nicho.js');
  assert.match(s, /require\('\.\/seo_diario\.js'\)\.subeDatos\(git, hoy, \['rivales\/canales-revisados\.txt'\], 'Nicho: revisión de canales del ' \+ hoy\)/);
  assert.ok(!/'pull'|'stash'|'reset'|--force|'-f'/.test(s), 'no trae, no esconde y no fuerza nada');
});
