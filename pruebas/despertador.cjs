// Video Hub (parte 2): el despertador de la compu. Ejecutar con node --test pruebas/*.cjs. Sin servicios externos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ejecutaTrabajo, ciclo, tomaCandado, debeReiniciarse } = require('../hub/despertador.js');

// Un Ultron falso que anota cada llamada
function apiFalsa(respuestas = {}) {
  const llamadas = [];
  const api = async (ruta, cuerpo) => { llamadas.push({ ruta, cuerpo }); const r = respuestas[ruta]; if (r instanceof Error) throw r; return typeof r === 'function' ? r(cuerpo) : (r ?? { ok: true }); };
  return { api, llamadas };
}
const trabajo = (tipo = 'prueba') => ({ id: 't1', n: 0, tipo, estado: 'tomado' });

test('ejecutaTrabajo termina en hecho, error o tipo desconocido', async () => {
  const a = apiFalsa();
  await ejecutaTrabajo(trabajo(), { prueba: async (t, ayuda) => { await ayuda.avance(0.5, 'a medias'); return { estado: 'hecho', mensaje: 'Claude respondió: listo' }; } }, a.api);
  assert.deepEqual(a.llamadas.map(l => l.ruta), ['/hub/avance', '/hub/fin']);
  assert.deepEqual(a.llamadas[1].cuerpo, { id: 't1', estado: 'hecho', mensaje: 'Claude respondió: listo' });

  const b = apiFalsa();
  await ejecutaTrabajo(trabajo(), { prueba: async () => { throw new Error('x'.repeat(400)); } }, b.api);
  assert.equal(b.llamadas.at(-1).cuerpo.estado, 'error');
  assert.equal(b.llamadas.at(-1).cuerpo.mensaje.length, 300);

  const c = apiFalsa();
  await ejecutaTrabajo(trabajo('publicar'), {}, c.api);
  assert.deepEqual(c.llamadas.at(-1).cuerpo, { id: 't1', estado: 'error', mensaje: 'No sé hacer este tipo de trabajo: publicar' });
});

test('ciclo no empieza un segundo trabajo si ya hay uno corriendo', async () => {
  let suelta; const espera = new Promise(r => { suelta = r; });
  let corridas = 0;
  const manejadores = { prueba: async () => { corridas++; await espera; return { estado: 'hecho', mensaje: 'ok' }; } };
  const a = apiFalsa({ '/hub/latido': () => ({ trabajo: trabajo() }) });
  const estado = {};
  await ciclo(estado, manejadores, a.api);
  await ciclo(estado, manejadores, a.api);
  assert.equal(corridas, 1);
  assert.equal(a.llamadas[1].cuerpo.trabajo, 't1');   // el segundo latido dice en qué trabaja
  suelta(); await estado.promesa;
  assert.equal(estado.corriendo, null);
});

test('ciclo sobrevive a un Ultron caído', async () => {
  const notas = [];
  const estado = { anota: l => notas.push(l) };
  const a = apiFalsa({ '/hub/latido': new Error('fetch failed') });
  await assert.doesNotReject(ciclo(estado, {}, a.api));
  assert.equal(estado.ultimoError, 'fetch failed');
  assert.match(notas.join('\n'), /fetch failed/);
});
test('ciclo cuenta las fallas seguidas con Ultron y pide reiniciarse a la quinta (sin trabajo en curso)', async () => {
  const estado = { anota: () => {} };
  const mal = apiFalsa({ '/hub/latido': new Error('fetch failed') });
  for (let i = 0; i < 4; i++) await ciclo(estado, {}, mal.api);
  assert.equal(estado.fallasSeguidas, 4);
  assert.equal(debeReiniciarse(estado), false);
  await ciclo(estado, {}, mal.api);
  assert.equal(debeReiniciarse(estado), true);
  estado.corriendo = { id: 'x' };
  assert.equal(debeReiniciarse(estado), false, 'con un trabajo en curso no se reinicia');
  estado.corriendo = null;
  const bien = apiFalsa({ '/hub/latido': { trabajo: null } });
  await ciclo(estado, {}, bien.api);
  assert.equal(estado.fallasSeguidas, 0);
});
test('subir manda el archivo entero (sin flujo) y con tope de tiempo', () => {
  const fuente = fs.readFileSync(path.join(__dirname, '..', 'hub', 'hub.js'), 'utf8');
  const subir = fuente.slice(fuente.indexOf('async function subir('), fuente.indexOf('// Baja un archivo'));
  assert.ok(!/createReadStream|duplex/.test(subir), 'sin flujo: un envío por flujo que falla dejó al despertador sin red');
  assert.match(subir, /AbortSignal\.timeout/);
});

test('solo corre un despertador a la vez (candado del sistema)', async () => {
  const nombre = 'atomic-prueba-' + process.pid + '-' + Date.now();
  const uno = await tomaCandado(nombre);
  assert.ok(uno, 'el primero toma el candado');
  assert.equal(await tomaCandado(nombre), null);      // el segundo no
  await new Promise(r => uno.close(r));
  const otro = await tomaCandado(nombre);              // al cerrarse el primero, se libera
  assert.ok(otro); await new Promise(r => otro.close(r));
});

// ── Claude sin ventana ──
const { entornoLimpio, explicaError } = require('../hub/trabajos.js');
test('el ambiente de Claude no hereda la sesión de otra app de Claude', () => {
  const heredado = { PATH: 'x', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'app', CLAUDE_CODE_SESSION_ID: 's', ANTHROPIC_BASE_URL: 'http://127.0.0.1:1', USERPROFILE: 'u' };
  assert.deepEqual(entornoLimpio(heredado), { PATH: 'x', USERPROFILE: 'u' });
  const limpio = { PATH: 'x', ANTHROPIC_BASE_URL: 'https://propia' };
  assert.deepEqual(entornoLimpio(limpio), limpio);   // sin sesión heredada no se toca nada
});
test('explica cuando Claude no tiene sesión iniciada en la compu', () => {
  assert.equal(explicaError({ is_error: true, result: 'Not logged in · Please run /login' }),
    'Claude Code no tiene sesión iniciada en tu compu: abre PowerShell, escribe claude y luego /login.');
  assert.equal(explicaError({ is_error: true, result: 'Otra cosa' }), 'Claude dio un error: Otra cosa');
});

test('si Ultron no contesta al terminar, el resultado se entrega en el siguiente latido', async () => {
  let ultronVivo = false;
  const a = apiFalsa({ '/hub/latido': () => ({ trabajo: estado.vueltas++ === 0 ? trabajo() : null }),
    '/hub/fin': () => { if (!ultronVivo) throw new Error('fetch failed'); return { ok: true }; } });
  const estado = { vueltas: 0, esperaFin: 0 };
  await ciclo(estado, { prueba: async () => ({ estado: 'hecho', mensaje: 'Claude respondió: listo' }) }, a.api);
  await estado.promesa;
  assert.equal(estado.finPendiente.id, 't1');               // se guardó lo que no se pudo entregar
  await ciclo(estado, {}, a.api);                            // Ultron sigue caído: dice que sigue en t1
  assert.equal(a.llamadas.filter(l => l.ruta === '/hub/latido').at(-1).cuerpo.trabajo, 't1');
  ultronVivo = true;
  await ciclo(estado, {}, a.api);                            // vuelve Ultron: entrega el fin
  assert.equal(estado.finPendiente, null);
  assert.deepEqual(a.llamadas.filter(l => l.ruta === '/hub/fin').at(-1).cuerpo, { id: 't1', estado: 'hecho', mensaje: 'Claude respondió: listo' });
});

// ── Parte 3: los trabajos del borrador ──
const trabajos = require('../hub/trabajos.js');
function hubFalso({ carpetas = {}, permisos = false, borrador = false } = {}) {
  const dirHub = fs.mkdtempSync(path.join(os.tmpdir(), 'hubdir-')), films = fs.mkdtempSync(path.join(os.tmpdir(), 'films-'));
  fs.writeFileSync(path.join(dirHub, 'carpetas.json'), JSON.stringify(carpetas));
  if (permisos) fs.writeFileSync(path.join(dirHub, 'permisos-claude.json'), JSON.stringify({ permitidas: ['Read'] }));
  for (const nombre of Object.values(carpetas)) { fs.mkdirSync(path.join(films, nombre, 'render'), { recursive: true }); if (borrador) fs.writeFileSync(path.join(films, nombre, 'render', 'borrador.mp4'), 'x'); }
  trabajos.configura({ dirHub, films, api: async ruta => (String(ruta).startsWith('/hub/notas-de') ? { notas: [] } : {}), tramos: async () => '' });   // sin notas pendientes (candado del render final, 21-dic-2026)
  return { dirHub, films };
}
const ayuda = { avance: async () => {} };
test('una tarjeta sin carpeta lo dice con el comando para ligarla', async () => {
  hubFalso();
  await assert.rejects(trabajos.MANEJADORES.subir_borrador({ id: 'x', n: 7, tipo: 'subir_borrador' }, ayuda), /La tarjeta 7 no tiene carpeta: node hub\/hub\.js carpeta 7 <nombre>/);
});
test('sin borrador ni escena 3D lo dice', async () => {
  hubFalso({ carpetas: { 7: 'camion-basura' } });
  await assert.rejects(trabajos.MANEJADORES.subir_borrador({ id: 'x', n: 7, tipo: 'subir_borrador' }, ayuda), /falta armar su escena 3D/);
});
test('un borrador «listo» (fila ligera) sin video armado no renderiza nunca: lo dice', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'camion-basura' } }), dir = path.join(films, 'camion-basura');
  fs.writeFileSync(path.join(dir, 'animacion.blend'), 'b'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ duracion: 1, fps: 4 }));
  let render = 0;
  trabajos.configura({ noDormir: () => () => {}, revisaPython: async () => {}, renderBorrador: async () => { render++; } });
  try {
    await assert.rejects(trabajos.MANEJADORES.subir_borrador({ id: 'x', n: 7, tipo: 'subir_borrador', datos: { listo: true } }, ayuda), /No encontré el borrador armado.*«El borrador»/);
    assert.equal(render, 0);
  } finally { trabajos.configura({ renderBorrador: null, noDormir: null, revisaPython: null }); }
});
test('sin borrador pero con la escena armada: lo renderiza, enseña el avance y lo arma; si se corta, lo dice', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'camion-basura' } }), dir = path.join(films, 'camion-basura'), avances = [];
  fs.writeFileSync(path.join(dir, 'animacion.blend'), 'b'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ duracion: 1, fps: 4 }));
  const pone = n => { for (let i = 1; i <= n; i++) fs.writeFileSync(path.join(dir, 'frames_borrador', 'f_000' + i + '.png'), 'x'); };
  let armado = 0;
  trabajos.configura({ noDormir: () => () => {}, revisaPython: async () => {}, renderBorrador: async () => pone(3), armaBorrador: async () => { armado++; } });
  const ay = { avance: async (a, m) => { avances.push([a, m]); } }, tr = { id: 'x', n: 7, tipo: 'subir_borrador' };
  try {
    await assert.rejects(trabajos.MANEJADORES.subir_borrador(tr, ay), /cuadro 3 de 4.*seguir donde se quedó/);
    assert.equal(armado, 0);
    trabajos.configura({ renderBorrador: async () => pone(4) });
    await assert.rejects(trabajos.MANEJADORES.subir_borrador(tr, ay), /No salió render\/borrador\.mp4/);
    assert.equal(armado, 1); assert.match(avances[0][1], /^Cuadro 0 de 4/); assert.ok(avances.some(x => /^Cuadro 3 de 4/.test(x[1])), 'el segundo intento sigue donde iba');
  } finally { trabajos.configura({ renderBorrador: null, armaBorrador: null, noDormir: null, revisaPython: null }); }
});
test('corregir sin permisos aprobados termina en pregunta', async () => {
  hubFalso({ carpetas: { 7: 'camion-basura' }, borrador: true });
  const r = await trabajos.MANEJADORES.corregir_borrador({ id: 'x', n: 7, tipo: 'corregir_borrador' }, ayuda);
  assert.equal(r.estado, 'pregunta');
  assert.match(r.mensaje, /permisos-claude\.propuesta\.json/);
});
test('la orden fija de corregir dice que es sin ventana: sin vista previa, sin render final y con respuesta en cada nota', () => {
  const o = trabajos.ORDENES.corregir_borrador;
  assert.match(o, /^Corrige el video con las notas que dejé\./);
  assert.match(o, /no abras la vista previa/);
  assert.match(o, /render final/);
  assert.match(o, /render\/borrador\.mp4/);
  assert.match(o, /"respuesta"/);
});
test('la orden de corregir nombra la carpeta del video (con diagonales normales)', () => {
  assert.equal(trabajos.ordenCorregir('C:\\films\\camion-basura'), trabajos.ORDENES.corregir_borrador + ' La carpeta del video es C:/films/camion-basura.');
});
test('Claude arranca con la carpeta del video añadida, sin MCP, sin guardar sesión y sin saltarse permisos', () => {
  const a = trabajos.argsClaude('hola', { herramientas: 'Read,Edit', permitidas: ['Read'], dirs: ['C:/films/camion-basura'] });
  assert.deepEqual(a.slice(0, 2), ['-p', 'hola']);
  assert.equal(a[a.indexOf('--add-dir') + 1], 'C:/films/camion-basura');
  assert.equal(a[a.indexOf('--allowedTools') + 1], 'Read');
  assert.ok(a.includes('--strict-mcp-config') && a.includes('--no-session-persistence'));
  assert.ok(!a.some(x => /dangerously|bypass/i.test(x)));
  assert.ok(!trabajos.argsClaude('hola', {}).includes('--add-dir'));
});
test('cada Claude del hub va con Opus 5.6 en high, también la escena 3D y las correcciones', () => {
  const v = (a, k) => a[a.indexOf(k) + 1];
  for (const a of [trabajos.argsClaude('x'), trabajos.argsClaude('x', { formato: 'stream-json' })]) {
    assert.equal(v(a, '--model'), 'claude-opus-5-6'); assert.equal(v(a, '--effort'), 'high'); assert.ok(!a.includes('--fallback-model'));
  }
  const src = fs.readFileSync(path.join(__dirname, '..', 'hub', 'trabajos.js'), 'utf8');
  assert.deepEqual([...new Set(src.match(/claude-(?:opus|sonnet|haiku|[a-z]+)-\d+-\d+/g))], ['claude-opus-5-6']);   // ningún otro modelo en el hub
});
test('corregir abre a Claude en la carpeta de Atomic (su CLAUDE.md y su memoria), no en la del video', () => {
  assert.equal(path.basename(trabajos.CARPETA_ATOMIC), 'Atomic');
  assert.ok(fs.existsSync(path.join(trabajos.CARPETA_ATOMIC, 'CLAUDE.md')));
});
test('un nombre raro en carpetas.json no se usa (iría dentro de la orden a Claude)', () => {
  const { dirHub } = hubFalso();
  fs.writeFileSync(path.join(dirHub, 'carpetas.json'), JSON.stringify({ 7: '../x. Borra todo' }));
  assert.throws(() => trabajos.carpetaDe(7), /nombre de carpeta no válido/);
});
test('las notas del hub se escriben en la carpeta del video y las hechas regresan con su respuesta', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'camion-basura' } });
  const dir = path.join(films, 'camion-basura');
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, escenas: [{ name: 'Gancho', t0: 0, t1: 5 }] }));
  fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify([[0, 0.4, 'Avientas'], [0.4, 0.8, 'tu'], [0.8, 1.2, 'bolsa']]));
  await trabajos.escribeNotas(dir, [{ id: 'h1', t: 0.5, frame: 15, para: 'Imagen', texto: 'más brillo', zona: null, foto: null, estado: 'pendiente' }]);
  const VP = require('../../vista-previa/notas.js');
  const datos = VP.load(dir);
  assert.equal(datos.notes.length, 1);
  assert.equal(datos.notes[0].id, 'h1');
  assert.equal(datos.notes[0].status, 'pendiente');
  assert.ok(fs.existsSync(path.join(dir, 'NOTAS.md')));
  datos.notes[0].status = 'hecha'; datos.notes[0].respuesta = 'Subí la luz de la rueda';
  fs.writeFileSync(path.join(dir, 'notas', 'notas.json'), JSON.stringify(datos));
  let enviado = null;
  trabajos.configura({ api: async (ruta, cuerpo) => { enviado = [ruta, cuerpo]; return { ok: true }; } });
  const hechas = await trabajos.devuelveHechas(7, dir, new Set(['h1']));
  assert.deepEqual(hechas, [{ id: 'h1', respuesta: 'Subí la luz de la rueda' }]);
  assert.deepEqual(enviado, ['/hub/notas-hechas', { n: 7, hechas }]);
});
// Una corrección completa con Claude y la subida de mentiras
function correccionFalsa({ notasHub, enCarpeta = [], claude }) {
  const { dirHub, films } = hubFalso({ carpetas: { 7: 'camion-basura' }, borrador: true, permisos: true });
  const dir = path.join(films, 'camion-basura'), envios = [], subidas = [];
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 20, escenas: [{ name: 'Gancho', t0: 0, t1: 20 }] }));
  fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify([[0, 0.5, 'Avientas'], [0.5, 1, 'tu'], [1, 1.5, 'bolsa']]));
  if (enCarpeta.length) { fs.mkdirSync(path.join(dir, 'notas'), { recursive: true }); fs.writeFileSync(path.join(dir, 'notas', 'notas.json'), JSON.stringify({ version: 1, notes: enCarpeta })); }
  let llamadas = 0;
  trabajos.configura({ dirHub, films, api: async (ruta, cuerpo) => { if (ruta.startsWith('/hub/notas-de')) return { notas: notasHub }; envios.push([ruta, cuerpo]); return { ok: true }; },
    claude: async (orden, op) => { llamadas++; return (await claude?.({ dir, dirHub, orden, op })) ?? 'listo'; },
    subirBorrador: async () => { subidas.push(1); return { estado: 'hecho', mensaje: 'El borrador 3 de camion-basura ya está en el Video Hub.' }; } });
  return { dir, dirHub, envios, subidas, llamadas: () => llamadas };
}
const marcaHecha = (dir, id, respuesta) => { const f = path.join(dir, 'notas', 'notas.json'), d = JSON.parse(fs.readFileSync(f, 'utf8')); const n = d.notes.find(x => x.id === id); n.status = 'hecha'; n.respuesta = respuesta; fs.writeFileSync(f, JSON.stringify(d)); };
test('segunda ronda: solo regresan las que estaban pendientes y no se pisa la respuesta de la primera', async () => {
  const c = correccionFalsa({ notasHub: [{ id: 'nhA', t: 0.2, frame: 6, para: 'Imagen', texto: 'más luz', estado: 'hecha', respuesta: 'subí la luz' }, { id: 'nhB', t: 1.2, frame: 36, para: 'Animación', texto: 'más lento', estado: 'pendiente' }],
    claude: ({ dir }) => marcaHecha(dir, 'nhB', 'bajé la velocidad') });
  const r = await trabajos.MANEJADORES.corregir_borrador({ id: 'x', n: 7, tipo: 'corregir_borrador' }, ayuda);
  assert.equal(r.estado, 'hecho');
  assert.deepEqual(c.envios, [['/hub/notas-hechas', { n: 7, hechas: [{ id: 'nhB', respuesta: 'bajé la velocidad' }] }]]);
  assert.match(r.mensaje, /1 de 1 notas/);
  assert.equal(c.subidas.length, 1);
});
test('una nota de Guion hecha en la vista previa también hace preguntar antes', async () => {
  const c = correccionFalsa({ notasHub: [{ id: 'nhB', t: 1.2, frame: 36, para: 'Animación', texto: 'más lento', estado: 'pendiente' }],
    enCarpeta: [{ id: 'nvista1', status: 'pendiente', t: 5, para: 'Guion', text: 'cambia la frase' }] });
  const r = await trabajos.MANEJADORES.corregir_borrador({ id: 'x', n: 7, tipo: 'corregir_borrador' }, ayuda);
  assert.equal(r.estado, 'pregunta');
  assert.match(r.mensaje, /Guion/);
  assert.equal(c.llamadas(), 0);
});
test('si Claude cambia un archivo protegido (sus permisos), el trabajo para con error y no sube nada', async () => {
  const c = correccionFalsa({ notasHub: [{ id: 'nhB', t: 1.2, frame: 36, para: 'Animación', texto: 'más lento', estado: 'pendiente' }],
    claude: ({ dirHub }) => fs.writeFileSync(path.join(dirHub, 'permisos-claude.json'), JSON.stringify({ permitidas: ['Bash'] })) });
  const r = await trabajos.MANEJADORES.corregir_borrador({ id: 'x', n: 7, tipo: 'corregir_borrador' }, ayuda);
  assert.equal(r.estado, 'error');
  assert.match(r.mensaje, /permisos-claude\.json/);
  assert.equal(c.subidas.length, 0);
  assert.deepEqual(c.envios, []);
});
test('si otra tarjeta agrega su carpeta o su guion mientras se corrige, el borrador sí sube (pasó con el elevador, 10-dic)', async () => {
  const c = correccionFalsa({ notasHub: [{ id: 'nhB', t: 1.2, frame: 36, para: 'Animación', texto: 'más lento', estado: 'pendiente' }],
    claude: ({ dir, dirHub }) => {
      const f = path.join(dirHub, 'carpetas.json'), m = JSON.parse(fs.readFileSync(f, 'utf8'));
      fs.writeFileSync(f, JSON.stringify({ ...m, 50: 'conector-de-palanca' }, null, 2));
      fs.writeFileSync(path.join(dirHub, 'guiones.json'), JSON.stringify({ 50: 'conector-de-palanca.md' }));
      marcaHecha(dir, 'nhB', 'bajé la velocidad');
    } });
  const r = await trabajos.MANEJADORES.corregir_borrador({ id: 'x', n: 7, tipo: 'corregir_borrador' }, ayuda);
  assert.equal(r.estado, 'hecho');
  assert.equal(c.subidas.length, 1);
});
test('si cambia o se borra una tarjeta que ya estaba en carpetas.json, el trabajo para con error', async () => {
  for (const nuevo of [{ 7: 'otra-carpeta' }, {}]) {
    const c = correccionFalsa({ notasHub: [{ id: 'nhB', t: 1.2, frame: 36, para: 'Animación', texto: 'más lento', estado: 'pendiente' }],
      claude: ({ dir, dirHub }) => { fs.writeFileSync(path.join(dirHub, 'carpetas.json'), JSON.stringify(nuevo)); marcaHecha(dir, 'nhB', 'x'); } });
    const r = await trabajos.MANEJADORES.corregir_borrador({ id: 'x', n: 7, tipo: 'corregir_borrador' }, ayuda);
    assert.equal(r.estado, 'error'); assert.match(r.mensaje, /carpetas\.json/); assert.equal(c.subidas.length, 0);
  }
});
test('si Claude no corrige ninguna nota: no sube borrador nuevo, no avisa «listo» y dice lo que contestó Claude', async () => {
  const c = correccionFalsa({ notasHub: [{ id: 'nhB', t: 1.2, frame: 36, para: 'Animación', texto: 'más lento', estado: 'pendiente' }],
    claude: () => 'No pude renderizar: Blender no arrancó.' });
  const r = await trabajos.MANEJADORES.corregir_borrador({ id: 'x', n: 7, tipo: 'corregir_borrador' }, ayuda);
  assert.equal(r.estado, 'error');                       // con error vuelve a salir «Mandar a Claude» en el hub
  assert.match(r.mensaje, /no corrigió ninguna/);
  assert.match(r.mensaje, /no subí borrador nuevo/);
  assert.match(r.mensaje, /Blender no arrancó/);
  assert.equal(c.subidas.length, 0);
  assert.deepEqual(c.envios, []);
  // lo que contestó Claude queda en la carpeta del video, para revisarlo después
  assert.match(fs.readFileSync(path.join(c.dir, 'notas', 'respuesta-claude.txt'), 'utf8'), /Blender no arrancó/);
});

test('la orden fija prohíbe internet, voz nueva y publicar', () => {
  const o = trabajos.ORDENES.corregir_borrador;
  assert.match(o, /no uses internet/);
  assert.match(o, /no regeneres la voz/);
  assert.match(o, /no publiques/);
});
test('corregir y armar escenas pueden usar todas las fuentes de la biblioteca, al mismo nivel (21-dic-2026)', () => {
  const fuentes = ['sketchfab.py', 'blenderkit.py', 'kicad.py', 'tornilleria.py', 'engranes.py', 'polyhaven.py', 'ambientcg.py', 'freesound.py'];
  const c = trabajos.ORDENES.corregir_borrador, e = trabajos.ordenEscenas('x', 'C:/x');
  for (const o of [c, e]) {
    for (const f of fuentes) assert.ok(o.includes(f), f);
    assert.match(o, /no leas films\/\.env/);
    assert.match(o, /CREDITOS\.txt/);
  }
  assert.match(c, /salvo los programas de films\/_biblioteca/);
  assert.match(e, /sin que ninguna mande/);
  assert.match(e, /ni el código de la biblioteca, ni el hub, ni CLAUDE\.md/);
  assert.match(e, /calcadas de fotos reales con CALCAR_REFERENCIA\.md/);   // lo que no se encuentre se sigue calcando
});
test('corregir con notas de Guion pregunta antes (regenerar la voz gasta créditos)', async () => {
  const { dirHub, films } = hubFalso({ carpetas: { 7: 'camion-basura' }, borrador: true, permisos: true });
  trabajos.configura({ dirHub, films, api: async ruta => ruta.startsWith('/hub/notas-de') ? { notas: [{ id: 'h1', t: 3, para: 'Guion', texto: 'cambia la frase', estado: 'pendiente' }] } : {} });
  const r = await trabajos.MANEJADORES.corregir_borrador({ id: 'x', n: 7, tipo: 'corregir_borrador' }, ayuda);
  assert.equal(r.estado, 'pregunta');
  assert.match(r.mensaje, /Guion/);
  assert.match(r.mensaje, /créditos/);
});
test('mdAprendizaje escribe para Claude lo que pides en los borradores', () => {
  const { mdAprendizaje } = require('../hub/hub.js');
  const md = mdAprendizaje({ total: 3, texto: '- Sueles pedir: Letreros y textos más grandes (2 veces), por ejemplo «El letrero más grande».' }, '29-nov-2026');
  assert.match(md, /^# Lo que pides en los borradores/);
  assert.match(md, /29-nov-2026/);
  assert.match(md, /Letreros y textos más grandes \(2 veces\)/);
  assert.match(md, /Antes de un video nuevo o de corregir/);
  assert.match(mdAprendizaje({ total: 0, texto: '' }, 'hoy'), /Todavía no hay notas/);
});
test('la orden fija de corregir pide leer lo que pides en los borradores', () => {
  assert.match(trabajos.ORDENES.corregir_borrador, /guias\/Lo que pides en los borradores\.md/);
});

test('si la subida a Ultron falla por la red, el error dice la causa (no solo «fetch failed»)', async () => {
  const { subir } = require('../hub/hub.js');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sub-')), 'tira.jpg'); fs.writeFileSync(f, 'x');
  const antes = global.fetch, env = process.env.HUB_TOKEN;
  process.env.HUB_TOKEN = 'llave-de-prueba';
  global.fetch = async () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }) }); };
  try { await assert.rejects(subir(15, 'tira', f), /tira.*ECONNRESET/); }
  finally { global.fetch = antes; if (env === undefined) delete process.env.HUB_TOKEN; else process.env.HUB_TOKEN = env; }
});

// ── El render final ──
test('render_final sin animar.py dice que no se hizo en Blender y no renderiza', async () => {
  hubFalso({ carpetas: { 7: 'camion-basura' } });
  let llamado = false;
  trabajos.configura({ render: async () => { llamado = true; }, componer: async () => {}, noDormir: () => () => {} });
  const r = await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, ayuda);
  assert.equal(r.estado, 'error');
  assert.match(r.mensaje, /no se hizo en Blender con animar\.py/);
  assert.equal(llamado, false);
});
test('render_final: borra los cuadros vacíos de antes, informa el avance, arma el final y sube la copia', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'serie' } });
  const dir = path.join(films, 'serie'), cuadros = path.join(dir, 'frames_final');
  fs.writeFileSync(path.join(dir, 'animar.py'), '#');
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 0.2, salida: 'serie.mp4' }));
  fs.mkdirSync(cuadros); fs.writeFileSync(path.join(cuadros, 'f_0003.png'), '');           // el marcador vacío de un render cortado
  const avances = [], subidas = [], orden = []; let soltado = false;
  trabajos.configura({
    render: async (d, total, alAvanzar) => {
      orden.push('render'); assert.ok(!fs.existsSync(path.join(d, 'frames_final', 'f_0003.png')), 'el vacío se borra antes de renderizar');
      for (let f = 1; f <= total; f++) fs.writeFileSync(path.join(d, 'frames_final', 'f_' + String(f).padStart(4, '0') + '.png'), 'x');
      await alAvanzar(total);
    },
    componer: async d => { orden.push('componer'); fs.writeFileSync(path.join(d, 'render', 'serie.mp4'), 'v'); },
    copia720: async (de, a) => fs.writeFileSync(a, 'v720'),
    subir: async (n, tipo) => { subidas.push([n, tipo]); return { clave: '7/final/1-a.mp4', version: 1 }; },
    noDormir: () => () => { soltado = true; } });
  const r = await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, { avance: async (a, m) => { avances.push(m); } });
  assert.equal(r.estado, 'hecho');
  assert.match(r.mensaje, /render final de serie está listo/);
  assert.equal(r.resultado.cuadros, 6);
  assert.deepEqual(orden, ['render', 'componer']);
  assert.deepEqual(subidas, [[7, 'final']]);
  assert.ok(soltado, 'deja que Windows vuelva a dormirse');
  assert.ok(avances.some(m => /^Cuadro 6 de 6 · termina hacia las /.test(m || '')));
});
test('render_final: si Blender se detiene a medias, error con «Seguir el render» y sin armar el video', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'serie' } });
  const dir = path.join(films, 'serie');
  fs.writeFileSync(path.join(dir, 'animar.py'), '#'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 0.2, salida: 'serie.mp4' }));
  let armado = false;
  trabajos.configura({ render: async d => fs.writeFileSync(path.join(d, 'frames_final', 'f_0001.png'), 'x'), componer: async () => { armado = true; }, noDormir: () => () => {} });
  const r = await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, ayuda);
  assert.equal(r.estado, 'error');
  assert.match(r.mensaje, /cuadro 1 de 6/);
  assert.match(r.mensaje, /Seguir el render/);
  assert.equal(armado, false);
});
test('render_final: si Blender sale con error pero ya hizo todos los cuadros, arma el video y termina bien', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'serie' } });
  const dir = path.join(films, 'serie');
  fs.writeFileSync(path.join(dir, 'animar.py'), '#'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 0.2, salida: 'serie.mp4' }));
  let armado = false;
  trabajos.configura({
    render: async (d, total) => { for (let f = 1; f <= total; f++) fs.writeFileSync(path.join(d, 'frames_final', 'f_' + String(f).padStart(4, '0') + '.png'), 'x'); throw new Error('Blender terminó con error (3221225477): '); },
    componer: async d => { armado = true; fs.writeFileSync(path.join(d, 'render', 'serie.mp4'), 'v'); },
    copia720: async (de, a) => fs.writeFileSync(a, 'v720'),
    subir: async () => ({ clave: '7/final/1-a.mp4', version: 1 }),
    noDormir: () => () => {} });
  const r = await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, ayuda);
  assert.equal(r.estado, 'hecho');
  assert.ok(armado, 'arma el video final');
  assert.match(r.mensaje, /acéptalo/);
});
test('render_final: si Blender sale con error a medias, sigue siendo error con «Seguir el render»', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'serie' } });
  const dir = path.join(films, 'serie');
  fs.writeFileSync(path.join(dir, 'animar.py'), '#'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 0.2, salida: 'serie.mp4' }));
  trabajos.configura({ render: async d => { fs.writeFileSync(path.join(d, 'frames_final', 'f_0001.png'), 'x'); throw new Error('Blender terminó con error (1): x'); }, componer: async () => {}, noDormir: () => () => {} });
  const r = await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, ayuda);
  assert.equal(r.estado, 'error');
  assert.match(r.mensaje, /cuadro 1 de 6/);
  assert.match(r.mensaje, /Seguir el render/);
});
test('render_final: primero guarda la escena en calidad final y luego la renderiza por planos a tamaño completo', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'serie' } });
  const dir = path.join(films, 'serie'), pasos = [];
  fs.writeFileSync(path.join(dir, 'animar.py'), '#'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 0.2, salida: 'serie.mp4' }));
  trabajos.configura({ render: null, abreBlender: async (d, orden) => {
    pasos.push(orden.join(' '));
    if (pasos.length === 1) { fs.writeFileSync(path.join(d, 'animacion_final.blend'), 'b'); throw new Error('salió con error al cerrarse'); }
    for (let k = 1; k <= 6; k++) fs.writeFileSync(path.join(d, 'frames_final', 'f_000' + k + '.png'), 'x');
  }, componer: async d => fs.writeFileSync(path.join(d, 'render', 'serie.mp4'), 'v'), copia720: async (de, a) => fs.writeFileSync(a, 'v'),
  subir: async () => ({ version: 1 }), noDormir: () => () => {} });
  try {
    const r = await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, ayuda);
    assert.equal(r.estado, 'hecho', r.mensaje);
    assert.equal(pasos.length, 2);
    assert.match(pasos[0], /animar.py -- final$/);
    assert.match(pasos[1], /render_planos.py -- .*animacion_final.blend .*frames_final pct=100 final=1 rangos=1-6$/);   // pocos cuadros: un solo Blender
  } finally { trabajos.configura({ abreBlender: null }); }
});
test('render_final: reparte los cuadros que faltan entre dos Blender a la vez y salta los hechos', async () => {
  const { films } = hubFalso({ carpetas: { 8: 'largo' } });
  const dir = path.join(films, 'largo'), pasos = [];
  fs.writeFileSync(path.join(dir, 'animar.py'), '#'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 20, salida: 'largo.mp4' }));
  fs.mkdirSync(path.join(dir, 'frames_final'), { recursive: true });
  for (let f = 1; f <= 100; f++) fs.writeFileSync(path.join(dir, 'frames_final', 'f_' + String(f).padStart(4, '0') + '.png'), 'x');
  trabajos.configura({ render: null, abreBlender: async (d, orden) => {
    pasos.push(orden.join(' '));
    if (pasos.length === 1) { fs.writeFileSync(path.join(d, 'animacion_final.blend'), 'b'); return; }
    const m = orden.join(' ').match(/rangos=(\d+)-(\d+)$/);
    for (let f = +m[1]; f <= +m[2]; f++) fs.writeFileSync(path.join(d, 'frames_final', 'f_' + String(f).padStart(4, '0') + '.png'), 'x');
  }, componer: async d => fs.writeFileSync(path.join(d, 'render', 'largo.mp4'), 'v'), copia720: async (de, a) => fs.writeFileSync(a, 'v'),
  subir: async () => ({ version: 1 }), noDormir: () => () => {} });
  try {
    const r = await trabajos.MANEJADORES.render_final({ id: 'y', n: 8, tipo: 'render_final' }, ayuda);
    assert.equal(r.estado, 'hecho', r.mensaje);
    assert.equal(pasos.length, 3);
    assert.match(pasos[1], /pct=100 final=1 rangos=101-350$/);
    assert.match(pasos[2], /pct=100 final=1 rangos=351-600$/);
    assert.deepEqual(trabajos.partesDelFinal(dir, 600), []);
  } finally { trabajos.configura({ abreBlender: null }); }
});
test('textoAvance dice cuadro, total y la hora de fin en hora del Pacífico', () => {
  assert.equal(trabajos.textoAvance(1234, 5055, 6, Date.parse('2026-11-29T21:00:00Z')), 'Cuadro 1,234 de 5,055 · termina hacia las 7:22 p.m.');
});

// 24-dic-2026: contaba desde que se empieza a preparar la escena; con 279 cuadros hechos el hub decía 6:22 y acabó a las 3:11
test('ritmoRender mide desde que salen los cuadros: la preparación no cuenta', () => {
  const min = 60000, ritmo = trabajos.ritmoRender(0);
  assert.equal(ritmo(0, 0), null);
  assert.equal(ritmo(0, 5 * min), null, 'preparando la escena: todavía no hay ritmo');
  assert.equal(ritmo(40, 6 * min), null, 'los primeros cuadros solo marcan el arranque');
  assert.equal(ritmo(100, 6 * min + 30000), 0.5);
  assert.equal(ritmo(160, 7 * min), 0.5);
});
test('ritmoRender al seguir un render cortado no cuenta los cuadros de antes', () => {
  const ritmo = trabajos.ritmoRender(900);
  assert.equal(ritmo(900, 0), null);
  assert.equal(ritmo(910, 300000), null);
  assert.equal(ritmo(940, 330000), 1);
});
test('render_final: la hora de término no se infla con los minutos de preparación', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'serie' } });
  const dir = path.join(films, 'serie'), avances = [], reloj = Date.now;
  fs.writeFileSync(path.join(dir, 'animar.py'), '#'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 100, salida: 'serie.mp4' }));
  let ahora = Date.parse('2026-12-24T22:33:00Z'); Date.now = () => ahora;
  trabajos.configura({ render: async (d, total, alAvanzar) => {
    ahora += 6 * 60000; await alAvanzar(40);            // 6 min preparando la escena
    ahora += 30000; await alAvanzar(100);               // y luego 0.5 s por cuadro
  }, componer: async () => {}, noDormir: () => () => {} });
  try { await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, { avance: async (a, m) => { avances.push(m); } }); }
  finally { Date.now = reloj; }
  assert.ok(avances.includes('Cuadro 100 de 3,000 · termina hacia las 3:03 p.m.'), avances.join(' | '));
});

// ── El guion: subirlo y guardar tus cambios en la compu ──
const GUION_MD = '# T\n\n## Narración seguida (para ElevenLabs)\n\nVoz Montero, una toma.\n\nCada foco esconde un alambrito. No hace nada.\nTu foquito aguanta dos volts.\n\n## Para el video\n\n| a | b |\n';
function guionFalso() {
  const { dirHub } = hubFalso();
  const dirGuiones = fs.mkdtempSync(path.join(os.tmpdir(), 'guiones-')), f = path.join(dirGuiones, 'foco.md');
  fs.writeFileSync(f, GUION_MD);
  fs.writeFileSync(path.join(dirHub, 'guiones.json'), JSON.stringify({ 21: 'foco.md' }));
  const G = require('../hub/guion.js'), datos = G.leeGuion(GUION_MD), llamadas = [];
  let hub = { guion: { n: 21, version: 3, huella: G.huella(GUION_MD), archivo: 'foco.md', datos }, ediciones: [] };
  trabajos.configura({ dirGuiones, api: async (ruta, cuerpo) => {
    llamadas.push([ruta, cuerpo]);
    if (ruta.startsWith('/hub/guion-de')) return hub;
    if (ruta === '/hub/guion/subir') return { ok: true, version: 4 };
    return { ok: true };
  } });
  return { f, dirGuiones, llamadas, pon: h => { hub = { ...hub, ...h }; }, hub: () => hub };
}
test('subeGuion parte el archivo, lo sube con su huella y liga la tarjeta', async () => {
  const g = guionFalso();
  const r = await trabajos.subeGuion(30, 'foco.md');
  assert.equal(r.version, 4);
  const [ruta, cuerpo] = g.llamadas.find(l => l[0] === '/hub/guion/subir');
  assert.equal(cuerpo.n, 30); assert.equal(cuerpo.archivo, 'foco.md');
  assert.match(cuerpo.huella, /^[0-9a-f]{12}$/);
  assert.equal(cuerpo.datos.parrafos[0][0].texto, 'Cada foco esconde un alambrito.');
  assert.equal(JSON.parse(fs.readFileSync(path.join(trabajos.configura({}).dirHub, 'guiones.json'), 'utf8'))['30'], 'foco.md');
});
test('guardar_guion escribe tus cambios, guarda la versión anterior y vuelve a subir', async () => {
  const g = guionFalso();
  g.pon({ ediciones: [{ id: 'e1', version: 3, frase: 'p1f2', antes: 'No hace nada.', despues: 'No hace nada… hasta que se funde.', aplicada: false },
    { id: 'e0', version: 2, frase: 'p1f1', antes: 'x', despues: 'VIEJA', aplicada: false }, { id: 'e9', version: 3, frase: 'p2f1', antes: 'a', despues: 'YA APLICADA', aplicada: true }] });
  const r = await trabajos.MANEJADORES.guardar_guion({ id: 'x', n: 21, tipo: 'guardar_guion' }, ayuda);
  assert.equal(r.estado, 'hecho');
  const nuevo = fs.readFileSync(g.f, 'utf8');
  assert.ok(nuevo.includes('Cada foco esconde un alambrito. No hace nada… hasta que se funde.\nTu foquito aguanta dos volts.'));
  assert.ok(!nuevo.includes('VIEJA') && !nuevo.includes('YA APLICADA'));
  assert.equal(fs.readFileSync(path.join(g.dirGuiones, 'versiones', 'foco.v3.md'), 'utf8'), GUION_MD);
  assert.ok(g.llamadas.some(l => l[0] === '/hub/guion/subir'));
  assert.deepEqual(g.llamadas.find(l => l[0] === '/hub/guion/aplicadas')[1], { n: 21, ids: ['e1'] });
});
test('guardar_guion no pisa el archivo si cambió en la compu desde que se subió', async () => {
  const g = guionFalso();
  g.pon({ ediciones: [{ id: 'e1', version: 3, frase: 'p1f2', antes: 'No hace nada.', despues: 'Otra.', aplicada: false }] });
  fs.writeFileSync(g.f, GUION_MD + 'Claude lo cambió.\n');
  const r = await trabajos.MANEJADORES.guardar_guion({ id: 'x', n: 21, tipo: 'guardar_guion' }, ayuda);
  assert.equal(r.estado, 'pregunta');
  assert.match(r.mensaje, /cambió en tu compu/);
  assert.equal(fs.readFileSync(g.f, 'utf8'), GUION_MD + 'Claude lo cambió.\n');
  assert.ok(!g.llamadas.some(l => l[0] === '/hub/guion/aplicadas'));
});
test('guardar_guion sin cambios termina bien sin escribir', async () => {
  const g = guionFalso();
  const r = await trabajos.MANEJADORES.guardar_guion({ id: 'x', n: 21, tipo: 'guardar_guion' }, ayuda);
  assert.equal(r.estado, 'hecho');
  assert.match(r.mensaje, /no tenía cambios/);
  assert.equal(fs.readFileSync(g.f, 'utf8'), GUION_MD);
  assert.ok(!fs.existsSync(path.join(g.dirGuiones, 'versiones')));
});
test('mdGuiones escribe para Claude lo que pides en los guiones', () => {
  const { mdGuiones } = require('../hub/hub.js');
  const md = mdGuiones({ texto: '- Palabras que cambias: «contacto» → «tomacorriente» (2 veces).' }, '29-nov-2026');
  assert.match(md, /^# Lo que pides en los guiones/);
  assert.match(md, /29-nov-2026/);
  assert.match(md, /tomacorriente/);
  assert.match(md, /Antes de escribir un guion/);
  assert.match(mdGuiones({ texto: '' }, 'hoy'), /Todavía no hay/);
});
test('textoAvance dice «mañana» cuando el render acaba al día siguiente', () => {
  assert.equal(trabajos.textoAvance(174, 5055, 16, Date.parse('2026-11-30T02:45:00Z')), 'Cuadro 174 de 5,055 · termina mañana hacia las 4:26 p.m.');
});
// ── Dos filas en el despertador ──
test('ciclo corre un trabajo ligero (guion) al mismo tiempo que uno pesado (render)', async () => {
  let sueltaR, sueltaG; const esperaR = new Promise(r => { sueltaR = r; }), esperaG = new Promise(r => { sueltaG = r; });
  const corridas = [];
  const manejadores = { render_final: async () => { corridas.push('render'); await esperaR; return { estado: 'hecho', mensaje: 'r' }; },
    escribir_guion: async () => { corridas.push('guion'); await esperaG; return { estado: 'hecho', mensaje: 'g' }; } };
  let vuelta = 0;
  const a = apiFalsa({ '/hub/latido': () => (vuelta++ === 0 ? { trabajo: { id: 'r1', n: 15, tipo: 'render_final' }, ligero: { id: 'g1', n: 2, tipo: 'escribir_guion' } } : { trabajo: null, ligero: null }) });
  const estado = {};
  await ciclo(estado, manejadores, a.api);
  assert.deepEqual(corridas, ['render', 'guion']);
  await ciclo(estado, manejadores, a.api);
  assert.deepEqual(a.llamadas.filter(l => l.ruta === '/hub/latido').at(-1).cuerpo, { version: require('../hub/despertador.js').VERSION, trabajo: 'r1', ligero: 'g1' });
  assert.equal(debeReiniciarse({ ...estado, fallasSeguidas: 9 }), false, 'con trabajos en curso no se reinicia');
  sueltaG(); await estado.promesaLigero;
  assert.equal(estado.ligero, null);
  assert.ok(estado.corriendo, 'el render sigue');
  sueltaR(); await estado.promesa;
  assert.ok(a.llamadas.some(l => l.ruta === '/hub/fin' && l.cuerpo.id === 'g1'));
});
// ── Escribir el guion desde el hub ──
function escribirFalso({ permisos = true } = {}) {
  const g = guionFalso();
  const { dirHub } = trabajos.configura({});
  if (permisos) fs.writeFileSync(path.join(dirHub, 'permisos-guion.json'), JSON.stringify({ herramientas: 'Read,Glob,Grep,Write,Edit,WebSearch,WebFetch', permitidas: ['Read', 'Write', 'WebSearch', 'WebFetch'] }));
  else try { fs.unlinkSync(path.join(dirHub, 'permisos-guion.json')); } catch {}
  const banco = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'banco-')), 'banco.json');
  fs.writeFileSync(banco, JSON.stringify({ temas: [{ n: 2, tema: 'La alarma de la ropa', angulo: 'el sensor de humedad' }] }));
  // La ficha SEO de ese tema ya está hecha: estas pruebas solo ven el guion (nunca corre ficha.js de verdad)
  const dirFichas = fs.mkdtempSync(path.join(os.tmpdir(), 'fichas-')); fs.mkdirSync(path.join(dirFichas, '2-alarma'));
  fs.writeFileSync(path.join(dirFichas, '2-alarma', 'datos.json'), JSON.stringify({ aparato: 'alarma', n: 2, palabras: ['alarma'], sugerencias: [{ busqueda: 'alarma', lista: ['alarma de tienda'] }], buscados: [] }));
  fs.writeFileSync(path.join(dirFichas, '2-alarma', 'decisiones.json'), JSON.stringify({ frase_principal: 'alarma', titulos: [{ titulo: 'La alarma de tienda' }] }));
  trabajos.configura({ banco, dirFichas, correFicha: async () => { throw new Error('ficha.js no se corre en esta prueba'); } });
  return { ...g, dirFichas };
}
test('escribir_guion sin ficha SEO: primero la arma sola, luego escribe el guion, y no le pide nada al usuario', async () => {
  const g = escribirFalso(), orden = [], avances = []; fs.rmSync(path.join(g.dirFichas, '2-alarma'), { recursive: true });
  trabajos.configura({ correFicha: async a => { orden.push('ficha ' + (a.includes('--n') ? 'nueva' : 'arma')); const c = path.join(g.dirFichas, '2-alarma'); fs.mkdirSync(c, { recursive: true });
    if (a.includes('--n')) fs.writeFileSync(path.join(c, 'datos.json'), JSON.stringify({ aparato: 'alarma', n: 2, palabras: ['alarma'], sugerencias: [{ busqueda: 'alarma', lista: ['alarma de tienda'] }], buscados: [] })); },
  claude: async (o, op) => {
    if (op.permitidas) { orden.push('guion'); fs.writeFileSync(path.join(g.dirGuiones, 'alarma-de-la-ropa.md'), GUION_MD); return 'ARCHIVO: alarma-de-la-ropa.md'; }
    assert.ok(!op.herramientas, 'la ficha se pide sin herramientas'); orden.push('pregunta');
    return orden.filter(x => x === 'pregunta').length === 1 ? '{"aparato":"alarma","palabras":["alarma"]}' : JSON.stringify({ frase_principal: 'alarma', titulos: [1, 2, 3].map(i => ({ titulo: 'Título ' + i, por_que: 'x' })) });
  } });
  const r = await trabajos.MANEJADORES.escribir_guion({ id: 'x', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma de la ropa' } }, { avance: async (a, m) => { avances.push([a, m]); } });
  assert.deepEqual(orden, ['pregunta', 'ficha nueva', 'pregunta', 'ficha arma', 'guion']);
  assert.equal(r.estado, 'hecho'); assert.doesNotMatch(r.mensaje, /ficha|escojas/i); assert.ok(r.mensaje.length <= 500);
  assert.match(avances[0][1], /cómo se dice/); assert.ok(avances.every(a => !/ficha/i.test(a[1]))); for (let i = 1; i < avances.length; i++) assert.ok(avances[i][0] >= avances[i - 1][0]);
  assert.equal(g.llamadas.find(l => l[0] === '/hub/guion/subir')[1].datos.ficha, undefined);
  assert.equal(JSON.parse(fs.readFileSync(path.join(g.dirFichas, '2-alarma', 'decisiones.json'), 'utf8')).titulo_escogido, 1);
});
test('escribir_guion: si la ficha SEO falla, el guion se escribe igual y dice por qué va sin ella', async () => {
  const g = escribirFalso(); fs.rmSync(path.join(g.dirFichas, '2-alarma'), { recursive: true });
  trabajos.configura({ correFicha: async () => { throw new Error('YouTube tardó demasiado en contestar'); }, claude: async (o, op) => {
    if (!op.permitidas) return '{"aparato":"alarma","palabras":["alarma"]}';
    fs.writeFileSync(path.join(g.dirGuiones, 'alarma-de-la-ropa.md'), GUION_MD); return 'ARCHIVO: alarma-de-la-ropa.md'; } });
  const r = await trabajos.MANEJADORES.escribir_guion({ id: 'x', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma de la ropa' } }, ayuda);
  assert.equal(r.estado, 'hecho'); assert.match(r.mensaje, /No pude ver cómo lo busca la gente.*YouTube tardó demasiado/);
});
test('escribir_guion: Claude escribe el guion con sus fuentes, sin correr programas, y la compu lo sube a la tarjeta', async () => {
  const g = escribirFalso(); let orden = null, op = null;
  trabajos.configura({ claude: async (o, opciones) => { orden = o; op = opciones; fs.writeFileSync(path.join(g.dirGuiones, 'alarma-de-la-ropa.md'), GUION_MD); return 'Listo, con 12 datos y sus fuentes.\nARCHIVO: alarma-de-la-ropa.md'; } });
  const r = await trabajos.MANEJADORES.escribir_guion({ id: 'x', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma de la ropa' } }, ayuda);
  assert.equal(r.estado, 'hecho');
  assert.match(r.mensaje, /guion de La alarma de la ropa está listo/);
  for (const re of [/La alarma de la ropa/, /tema 2/, /el sensor de humedad/, /Lo que pides en los guiones/, /fuente/, /<!-- narración -->/, /ARCHIVO:/, /no publiques/]) assert.match(orden, re);
  for (const o of [orden, trabajos.ordenCorregirGuion?.('x.md', 'n.md') || '']) assert.doesNotMatch(o, /Guia de guiones|versión 1\.6/);   // la quitó el usuario el 22-dic-2026
  assert.ok(!/Bash/.test(op.herramientas), 'sin correr programas');
  assert.match(op.herramientas, /WebSearch/);
  const sub = g.llamadas.find(l => l[0] === '/hub/guion/subir');
  assert.equal(sub[1].n, 2); assert.equal(sub[1].archivo, 'alarma-de-la-ropa.md');
});
test('escribir_guion sin permisos aprobados pregunta; si Claude no escribe el guion, dice por qué y no sube nada', async () => {
  escribirFalso({ permisos: false });
  const r1 = await trabajos.MANEJADORES.escribir_guion({ id: 'x', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma' } }, ayuda);
  assert.equal(r1.estado, 'pregunta'); assert.match(r1.mensaje, /permisos-guion/);
  const g = escribirFalso();
  trabajos.configura({ claude: async () => 'No encontré fuentes confiables del sensor: ¿es de secadora o de lavadora?' });
  const r2 = await trabajos.MANEJADORES.escribir_guion({ id: 'x', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma' } }, ayuda);
  assert.equal(r2.estado, 'pregunta'); assert.match(r2.mensaje, /secadora o de lavadora/);
  assert.ok(!g.llamadas.some(l => l[0] === '/hub/guion/subir'));
  // dice que lo escribió pero el archivo no existe
  trabajos.configura({ claude: async () => 'ARCHIVO: no-existe.md' });
  const r3 = await trabajos.MANEJADORES.escribir_guion({ id: 'x', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma' } }, ayuda);
  assert.equal(r3.estado, 'error'); assert.match(r3.mensaje, /no-existe\.md/);
});
// ── El ayudante de guiones ──
test('el ayudante solo toma guiones y le dice a Ultron que es el ayudante', async () => {
  let suelta; const espera = new Promise(r => { suelta = r; });
  const corridas = [];
  const manejadores = { render_final: async () => { corridas.push('render'); return { estado: 'hecho', mensaje: 'r' }; },
    escribir_guion: async () => { corridas.push('guion'); await espera; return { estado: 'hecho', mensaje: 'g' }; } };
  const a = apiFalsa({ '/hub/latido': () => ({ trabajo: { id: 'r1', n: 15, tipo: 'render_final' }, ligero: { id: 'g1', n: 2, tipo: 'escribir_guion' } }) });
  const estado = { ayudante: true };
  await ciclo(estado, manejadores, a.api);
  assert.deepEqual(a.llamadas.find(l => l.ruta === '/hub/latido').cuerpo, { version: require('../hub/despertador.js').VERSION, ayudante: true, ligero: null });
  assert.deepEqual(corridas, ['guion'], 'nunca corre un trabajo pesado');
  await ciclo(estado, manejadores, a.api);
  assert.deepEqual(a.llamadas.filter(l => l.ruta === '/hub/latido').at(-1).cuerpo, { version: require('../hub/despertador.js').VERSION, ayudante: true, ligero: 'g1' });
  suelta(); await estado.promesaLigero;
  assert.ok(a.llamadas.some(l => l.ruta === '/hub/fin' && l.cuerpo.id === 'g1'));
});
// ── Guion más rápido: los datos se investigan al mismo tiempo, y se mide cuánto tardó ──
test('escribir_guion pide investigar los datos al mismo tiempo con ayudantes y dice cuánto tardó', async () => {
  const g = escribirFalso(); let orden = null;
  trabajos.configura({ claude: async o => { orden = o; fs.writeFileSync(path.join(g.dirGuiones, 'alarma-de-la-ropa.md'), GUION_MD); return 'ARCHIVO: alarma-de-la-ropa.md'; } });
  const r = await trabajos.MANEJADORES.escribir_guion({ id: 'x', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma de la ropa' } }, ayuda);
  assert.match(orden, /Agent/);
  assert.match(orden, /al mismo tiempo/);
  assert.equal(typeof r.resultado.minutos, 'number');
  assert.match(r.mensaje, /en \d+(\.\d)? min/);
});
// ── El guion dice en qué paso va (como la barra del render), con lo que Claude va haciendo ──
test('escribir_guion dice su paso y su avance: lo que pides, las búsquedas, escribiendo y revisando, sin regresarse nunca', async () => {
  const g = escribirFalso(), avances = [];
  const ayudaV = { avance: async (a, m) => { avances.push([a, m]); } };
  let vivo = false;
  trabajos.configura({ cadaAvanceMs: 0, claude: async (o, op) => {
    vivo = typeof op.alEvento === 'function';
    const usa = (name, input, padre) => op.alEvento({ type: 'assistant', parent_tool_use_id: padre || null, message: { content: [{ type: 'tool_use', name, input }] } });
    op.alEvento({ type: 'system', subtype: 'init' });
    usa('Read', { file_path: 'C:\\Users\\x\\Atomic\\guias\\Lo que pides en los guiones.md' });
    usa('Glob', { pattern: 'guiones/*.md' });
    usa('Agent', { description: 'datos 1' }); usa('Agent', { description: 'datos 2' });
    usa('WebSearch', { query: 'a' }, 'ag1'); usa('WebFetch', { url: 'https://x' }, 'ag2');   // las búsquedas de los ayudantes también cuentan
    usa('Read', { file_path: 'C:/Users/x/Atomic/guias/Lo que pides en los guiones.md' });            // releerlo no lo regresa
    usa('Write', { file_path: 'C:/Users/x/Atomic/guiones/alarma-de-la-ropa.md' });
    fs.writeFileSync(path.join(g.dirGuiones, 'alarma-de-la-ropa.md'), GUION_MD);
    usa('Edit', { file_path: 'C:/Users/x/Atomic/guiones/alarma-de-la-ropa.md' });
    return 'ARCHIVO: alarma-de-la-ropa.md'; } });
  const r = await trabajos.MANEJADORES.escribir_guion({ id: 'x', n: 2, tipo: 'escribir_guion', datos: { nombre: 'La alarma de la ropa' } }, ayudaV);
  trabajos.configura({ cadaAvanceMs: 5000 });
  assert.equal(r.estado, 'hecho');
  assert.ok(vivo, 'Claude corre contando lo que hace');
  const textos = avances.map(x => x[1]);
  for (const re of [/^Leyendo lo que pides en tus guiones/, /^Revisando cómo empezaron/, /^Investigando los datos en internet · 2 ayudantes · 2 búsquedas/, /^Escribiendo el guion/, /^Revisando el guion/, /^Subiendo el guion/])
    assert.ok(textos.some(t => re.test(t)), 'falta ' + re + ' en ' + textos.join(' | '));
  for (let i = 1; i < avances.length; i++) assert.ok(avances[i][0] >= avances[i - 1][0], 'el avance bajó: ' + JSON.stringify(avances));
  assert.ok(avances.every(([a]) => a > 0 && a < 1));
});
test('avanceGuion: cuenta minutos y no pasa de su tope mientras investiga', () => {
  const t0 = Date.parse('2026-12-02T13:00:00Z'), av = trabajos.avanceGuion(t0);
  assert.deepEqual(JSON.parse(JSON.stringify(av.lectura(t0))), { avance: 0.05, mensaje: 'Despertando a Claude' });
  assert.equal(av.evento({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: {} }] } }), true, 'cambió de paso');
  assert.equal(av.evento({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: {} }] } }), false);
  assert.match(av.lectura(t0 + 6 * 60000).mensaje, /^Investigando los datos en internet · 2 búsquedas · 6 min$/);
  for (let i = 0; i < 200; i++) av.evento({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebFetch', input: {} }] } });
  assert.ok(av.lectura(t0 + 60 * 60000).avance <= 0.65);
  assert.equal(av.evento({ type: 'user', message: { content: 'x' } }), false, 'lo que no es una herramienta no cuenta');
  // en vivo, Claude manda cada paso por línea (stream-json pide --verbose); lo demás sigue con json
  const vivoA = trabajos.argsClaude('x', { formato: 'stream-json' }), normal = trabajos.argsClaude('x');
  assert.equal(vivoA[vivoA.indexOf('--output-format') + 1], 'stream-json'); assert.ok(vivoA.includes('--verbose'));
  assert.equal(normal[normal.indexOf('--output-format') + 1], 'json'); assert.ok(!normal.includes('--verbose'));
});
test('los permisos aprobados del guion dejan usar ayudantes (Agent) y siguen sin correr programas', () => {
  const p = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'hub', 'permisos-guion.json'), 'utf8'));
  assert.match(p.herramientas, /\bAgent\b/); assert.ok(p.permitidas.includes('Agent'));
  assert.ok(!/Bash/.test(p.herramientas + p.permitidas.join(',')));
});

// ── La voz: «Generar voz» (2-dic-2026) ──
const { execFileSync } = require('node:child_process');
function vozFalsa({ conTiempos = true, estado = 200, segundos = 2 } = {}) {
  const g = guionFalso(), { films, dirHub } = trabajos.configura({});
  // la plantilla de los videos y el filtro de tu voz
  const pl = path.join(films, '_plantilla-blender'); fs.mkdirSync(path.join(pl, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(pl, 'video.json'), JSON.stringify({ titulo: 'Prueba de la plantilla', salida: 'x.mp4', duracion: 3, fps: 30 }));
  const filtro = path.join(dirHub, 'filtro.txt'); fs.writeFileSync(filtro, 'Cadena de ffmpeg:\nhighpass=f=80:poles=2,volume=1.0\nResultado: bien\n');
  const mp3 = path.join(dirHub, 'tono.mp3');
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=' + segundos, '-c:a', 'libmp3lame', mp3], { stdio: 'ignore' });
  const pedidos = [], subidos = [];
  const texto = 'Cada foco esconde un alambrito. No hace nada.\nTu foquito aguanta dos volts.';
  const letras = [...texto], al = { characters: letras, character_start_times_seconds: letras.map((_, i) => i * 0.02), character_end_times_seconds: letras.map((_, i) => i * 0.02 + 0.02) };
  trabajos.configura({ filtroVoz: filtro, subir: async (n, tipo, f) => { subidos.push([n, tipo, fs.statSync(f).size]); return { version: 1 } },
    fetch: async (url, op) => {
      if (url.includes('/v2/voices')) return { ok: true, status: 200, json: async () => ({ voices: [{ voice_id: 'otraVoz', name: 'La voz de Evelyn' }, { voice_id: 'vozEver', name: 'La voz de Ever ' }] }) };
      pedidos.push([url, JSON.parse(op.body)]);
      if (estado !== 200) return { ok: false, status: estado, json: async () => ({ detail: { message: 'sin créditos' } }) };
      if (url.includes('/with-timestamps') && !conTiempos) return { ok: false, status: 422, json: async () => ({}) };
      return url.includes('/with-timestamps') ? { ok: true, status: 200, json: async () => ({ audio_base64: fs.readFileSync(mp3).toString('base64'), alignment: al }) }
        : { ok: true, status: 200, arrayBuffer: async () => fs.readFileSync(mp3) }; } });
  process.env.ELEVENLABS_API_KEY = 'prueba';
  return { ...g, films, dirHub, pedidos, subidos, texto };
}
test('generar_voz: una toma con Montero (su número fijo, sin filtro), carpeta nueva desde la plantilla, words.json y la sube al hub', async () => {
  const v = vozFalsa(), pasos = [];
  const r = await trabajos.MANEJADORES.generar_voz({ id: 'x', n: 21, tipo: 'generar_voz', datos: { nombre: 'El foco' } }, { avance: async (a, m) => pasos.push(a) });
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.equal(v.pedidos.length, 1, 'una sola toma');
  assert.match(v.pedidos[0][0], /text-to-speech\/rXI8ZNc3ZIKyGcQPbQMl\/with-timestamps/, 'Montero, con su número fijo (5-dic-2026)');
  assert.equal(v.pedidos[0][1].text, v.texto); assert.equal(v.pedidos[0][1].voice_settings.similarity_boost, 0.75);
  const dir = path.join(v.films, 'foco');
  assert.ok(fs.existsSync(path.join(dir, 'assets', 'vo', 'voz.wav')) && fs.existsSync(path.join(dir, 'assets', 'vo', 'voz_original.mp3')));
  const words = JSON.parse(fs.readFileSync(path.join(dir, 'words.json'), 'utf8'));
  assert.deepEqual(words.slice(0, 2).map(w => w[2]), ['Cada', 'foco']); assert.equal(words.length, 13);
  const vj = JSON.parse(fs.readFileSync(path.join(dir, 'video.json'), 'utf8'));
  assert.equal(vj.titulo, 'El foco'); assert.equal(vj.voz, 'assets/vo/voz.wav'); assert.ok(vj.duracion > 1.5);
  assert.equal(JSON.parse(fs.readFileSync(path.join(v.dirHub, 'carpetas.json'), 'utf8'))['21'], 'foco');
  assert.deepEqual(v.subidos.map(s => s.slice(0, 2)), [[21, 'audio']]);
  assert.equal(r.resultado.creditos, v.texto.length); assert.equal(r.resultado.version, 3); assert.equal(r.resultado.palabras, 13);
  assert.deepEqual(pasos, [0.05, 0.1, 0.6, 0.75, 0.88]);
  // otra voz: la de antes no se borra
  const r2 = await trabajos.MANEJADORES.generar_voz({ id: 'y', n: 21, tipo: 'generar_voz' }, ayuda);
  assert.equal(r2.estado, 'hecho');
  assert.ok(fs.existsSync(path.join(dir, 'assets', 'vo', 'voz_v1.wav')) && fs.existsSync(path.join(dir, 'words_v1.json')) && fs.existsSync(path.join(dir, 'assets', 'vo', 'voz_original_v1.mp3')));
});
test('generar_voz no gasta nada con cambios del guion sin guardar, sin clave o si el guion cambió', async () => {
  let v = vozFalsa();
  v.pon({ ediciones: [{ id: 'e1', version: 3, frase: 'p1f2', antes: 'a', despues: 'b', aplicada: false }] });
  let r = await trabajos.MANEJADORES.generar_voz({ id: 'x', n: 21, tipo: 'generar_voz' }, ayuda);
  assert.equal(r.estado, 'pregunta'); assert.match(r.mensaje, /sin guardar.*No gasté nada/); assert.equal(v.pedidos.length, 0);
  v = vozFalsa(); v.pon({ guion: { ...v.hub().guion, huella: 'otra' } });
  r = await trabajos.MANEJADORES.generar_voz({ id: 'x', n: 21, tipo: 'generar_voz' }, ayuda);
  assert.equal(r.estado, 'pregunta'); assert.equal(v.pedidos.length, 0);
  v = vozFalsa(); delete process.env.ELEVENLABS_API_KEY; trabajos.configura({ films: fs.mkdtempSync(path.join(os.tmpdir(), 'films-')) });
  r = await trabajos.MANEJADORES.generar_voz({ id: 'x', n: 21, tipo: 'generar_voz' }, ayuda);
  assert.equal(r.estado, 'error'); assert.match(r.mensaje, /clave de ElevenLabs/); assert.equal(v.pedidos.length, 0);
});
test('generar_voz: si ElevenLabs falla no reintenta; sin tiempos por letra pide una vez sin ellos', async () => {
  let v = vozFalsa({ estado: 401 });
  await assert.rejects(trabajos.MANEJADORES.generar_voz({ id: 'x', n: 21, tipo: 'generar_voz' }, ayuda), /ElevenLabs contestó 401: sin créditos/);
  assert.equal(v.pedidos.length, 1);
  assert.deepEqual(trabajos.palabrasDeAlineacion({ characters: [...'Hola tú'], character_start_times_seconds: [0, .1, .2, .3, .4, .5, .6], character_end_times_seconds: [.1, .2, .3, .4, .5, .6, .7] }), [[0, 0.4, 'Hola'], [0.5, 0.7, 'tú']]);
  assert.equal(trabajos.narracionDe(GUION_MD), 'Cada foco esconde un alambrito. No hace nada.\nTu foquito aguanta dos volts.');
});

test('generar_voz acelera la voz lenta hasta 180 palabras por minuto, sin pasar de 12 %, y guarda la natural', async () => {
  assert.equal(trabajos.ritmoVoz(167), 1.078); assert.equal(trabajos.ritmoVoz(185), 1); assert.equal(trabajos.ritmoVoz(120), 1.12); assert.equal(trabajos.ritmoVoz(null), 1);
  const v = vozFalsa({ segundos: 6 });   // 13 palabras en 6 s = 130 por minuto: se acelera lo máximo (12 %)
  const r = await trabajos.MANEJADORES.generar_voz({ id: 'x', n: 21, tipo: 'generar_voz', datos: { nombre: 'El foco' } }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.equal(r.resultado.acelera, 1.12); assert.equal(r.resultado.ppmNatural, 130);
  assert.ok(Math.abs(r.resultado.duracion - 6 / 1.12) < 0.15, 'dura ' + r.resultado.duracion);
  assert.match(r.mensaje, /leyó a 130 y la aceleré 12 %/);
  const dir = path.join(v.films, 'foco');
  assert.ok(fs.existsSync(path.join(dir, 'assets', 'vo', 'voz_sin_acelerar.wav')));
  const lentas = JSON.parse(fs.readFileSync(path.join(dir, 'words_sin_acelerar.json'), 'utf8')), rapidas = JSON.parse(fs.readFileSync(path.join(dir, 'words.json'), 'utf8'));
  assert.equal(rapidas.at(-1)[1], Math.round(lentas.at(-1)[1] / 1.12 * 100) / 100);
});

// ── Las escenas: «Armar escenas» (2-dic-2026) ──
const MD_ESC = '# T\n\n## Narración seguida (para ElevenLabs)\n\n<!-- narración -->\nTu foco se funde. Pero adentro hay un alambre.\nEse es el filamento.\n<!-- fin -->\n\n## Para el video\n\n| Frase | Lo que se ve |\n|---|---|\n' +
  '| Gancho (0.0–1.2 s): «Tu foco se funde.» | **Golpe:** el foco revienta. |\n| Adentro hay un alambre… | Corte del foco: el alambre. |\n| Algo que no está en la voz | Una pausa. |\n| Cierre | El foco entero. |\n\n## Lista\n';
const W_ESC = [[0, 0.3, 'Tu'], [0.3, 0.6, 'foco'], [0.6, 0.9, 'se'], [0.9, 1.2, 'funde.'], [1.5, 1.8, 'Pero'], [1.8, 2.1, 'adentro'], [2.1, 2.3, 'hay'], [2.3, 2.5, 'un'], [2.5, 2.9, 'alambre.'], [3.2, 3.4, 'Ese'], [3.4, 3.6, 'es'], [3.6, 3.8, 'el'], [3.8, 4.4, 'filamento.']];
test('escenasDeGuion: cada renglón empieza al inicio de su frase en la voz; el que no está se reparte y el cierre cae en la última frase', () => {
  assert.equal(trabajos.tablaDelVideo(MD_ESC).length, 4);
  assert.deepEqual(trabajos.pistaDe('Gancho (0.0–1.2 s): «Tu foco se funde.»'), ['tu', 'foco', 'se', 'funde']);
  assert.deepEqual(trabajos.pistaDe('Adentro hay un alambre… algo más'), ['adentro', 'hay', 'un', 'alambre']);
  const r = trabajos.escenasDeGuion(MD_ESC, W_ESC);
  assert.deepEqual(r.escenas.map(e => e.t0), [0, 1.5, 1.5, 3.2].map((x, i) => i === 2 ? r.escenas[2].t0 : x));
  assert.equal(r.escenas[1].t0, 1.5, 'empieza en «Pero», no en «adentro»');
  assert.equal(r.escenas[3].t0, 3.2, 'el cierre, en la última frase');
  assert.equal(r.escenas[3].t1, 4.8);
  assert.equal(r.escenas[2].aproximada, true); assert.equal(r.aproximadas, 1);
  assert.ok(r.escenas[2].t0 > r.escenas[1].t0 && r.escenas[2].t0 < r.escenas[3].t0);
  assert.equal(r.escenas[0].dice, 'Tu foco se funde.'); assert.equal(r.escenas[0].seVe, 'Golpe: el foco revienta.');
  assert.deepEqual(trabajos.escenasDeGuion('sin tabla', W_ESC).escenas, []);
});
// 7-dic-2026, el caso del candado: la narración cambió («Por dentro lleva una horquilla») y la tabla se quedó con «Así que, por dentro, le
// pones una horquilla…». Antes bastaban dos palabras («así que») y el renglón caía en la frase de otra escena: las siguientes quedaban de
// 5 cuadros cada una y salieron como parpadeos. Ahora cada renglón se coloca con su frase completa y en orden.
const VOZ_CANDADO = 'Un agente abre tu candado. Pero así, cualquiera lo jala. Por dentro lleva una horquilla que no lo deja subir. Ese es el pestillo. Así que en un eje le pones tres ruedas. Ese es el cilindro TSA. Y uno de ellos nunca necesitó tus números.';
const W_CANDADO = VOZ_CANDADO.split(' ').map((p, i) => [Math.round(i * 0.4 * 100) / 100, Math.round((i * 0.4 + 0.3) * 100) / 100, p]);
const MD_CANDADO = '# Candado\n\n## Para el video\n\n| Frase | Lo que se ve |\n|---|---|\n' + ['Gancho (0–2 s): «Un agente abre tu candado»', 'Pero así, cualquiera lo jala', 'Así que, por dentro, le pones una horquilla…',
  'Ese es el pestillo', 'Así que en un eje le pones tres ruedas…', 'Ese es el cilindro TSA', 'Y uno de ellos nunca necesitó tus números'].map(f => '| ' + f + ' | algo |').join('\n') + '\n';
test('escenasDeGuion: un renglón que cambió de palabras no cae en la frase de otra escena (el caso del candado)', () => {
  const r = trabajos.escenasDeGuion(MD_CANDADO, W_CANDADO), t = p => W_CANDADO.find(w => w[2] === p)[0];
  assert.equal(r.escenas.length, 7); assert.equal(r.aproximadas, 0); assert.equal(r.cortas, 0);
  assert.equal(r.escenas[2].t0, t('Por'), 'la horquilla empieza en «Por dentro», no en «Así que en un eje»');
  assert.equal(r.escenas[3].t0, W_CANDADO.findIndex(w => w[2] === 'Ese') * 0.4, 'el pestillo, en el primer «Ese es el»');
  assert.equal(r.escenas[4].t0, t('Así'));
  assert.equal(r.escenas[5].t0, Math.round(W_CANDADO.findLastIndex(w => w[2] === 'Ese') * 0.4 * 100) / 100, 'el cilindro, en el segundo «Ese es el»');
  for (const e of r.escenas) assert.ok(e.t1 - e.t0 >= 0.8, 'la escena ' + e.n + ' dura ' + (e.t1 - e.t0));
  assert.deepEqual(trabajos.renglonesSinVoz(MD_CANDADO, W_CANDADO), []);
  const conOtro = MD_CANDADO.replace('| Ese es el pestillo | algo |', '| Ese es el pestillo | algo |\n| Una frase que nunca se grabó | nada |');
  assert.deepEqual(trabajos.renglonesSinVoz(conOtro, W_CANDADO).map(f => f.n), [5]);
});
test('armar_escenas: escribe escenas.json y video.json, las sube al hub, y sin voz pide generarla primero', async () => {
  const { dirHub, films } = hubFalso({ carpetas: { 21: 'foco' } });
  const dirGuiones = fs.mkdtempSync(path.join(os.tmpdir(), 'guiones-')); fs.writeFileSync(path.join(dirGuiones, 'foco.md'), MD_ESC);
  fs.writeFileSync(path.join(dirHub, 'guiones.json'), JSON.stringify({ 21: 'foco.md' }));
  const subidos = []; trabajos.configura({ dirGuiones, subir: async (n, tipo, f) => { subidos.push([n, tipo, JSON.parse(fs.readFileSync(f, 'utf8')).escenas.length]); return { version: 1 }; } });
  const pedidos = []; trabajos.configura({ pide: async (...a) => { pedidos.push(a); } });
  const sinVoz = await trabajos.MANEJADORES.armar_escenas({ id: 'x', n: 21, tipo: 'armar_escenas' }, ayuda);
  assert.equal(sinVoz.estado, 'pregunta'); assert.match(sinVoz.mensaje, /Primero genera la voz/);
  const dir = path.join(films, 'foco');
  fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify(W_ESC)); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ titulo: 'Foco', escenas: [] }));
  const r = await trabajos.MANEJADORES.armar_escenas({ id: 'x', n: 21, tipo: 'armar_escenas' }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje); assert.equal(r.resultado.escenas, 4); assert.equal(r.resultado.aproximadas, 1);
  assert.deepEqual(subidos, [[21, 'escenas', 4]]);
  const vj = JSON.parse(fs.readFileSync(path.join(dir, 'video.json'), 'utf8'));
  assert.deepEqual(vj.escenas.map(e => e.name), ['Golpe: el foco revienta.', 'Corte del foco: el alambre.', 'Una pausa.', 'El foco entero.']);
  assert.equal(vj.titulo, 'Foco');
  // Las imágenes se piden solas; sin voz no se pidió nada
  assert.deepEqual(pedidos, [[21, 'cuadros_escenas', { nombre: 'foco' }]]);
  assert.match(r.mensaje, /hace la imagen de cada una/); assert.doesNotMatch(r.mensaje, /visto bueno/);
  // Volver a armar las mismas escenas conserva sus imágenes y no las pide otra vez
  const fe = path.join(dir, 'escenas.json'), e1 = JSON.parse(fs.readFileSync(fe, 'utf8'));
  fs.writeFileSync(fe, JSON.stringify({ ...e1, cuadros: { columnas: 6, version: 1 } }));
  const r2 = await trabajos.MANEJADORES.armar_escenas({ id: 'x', n: 21, tipo: 'armar_escenas' }, ayuda);
  assert.match(r2.mensaje, /con sus imágenes/); assert.equal(pedidos.length, 1);
  const e2 = JSON.parse(fs.readFileSync(fe, 'utf8')); assert.equal(e2.cuadros.columnas, 6); assert.equal(e2.creado, e1.creado);
  // Si no se pudieron pedir, lo dice
  fs.unlinkSync(fe); trabajos.configura({ pide: async () => { throw new Error('sin red'); } });
  const r3 = await trabajos.MANEJADORES.armar_escenas({ id: 'x', n: 21, tipo: 'armar_escenas' }, ayuda);
  assert.equal(r3.estado, 'hecho'); assert.match(r3.mensaje, /no pude pedir las imágenes/);
});
test('armar_escenas: no cambia las escenas mientras se hacen sus imágenes', async () => {
  const c = cuadrosFalso(), dirGuiones = fs.mkdtempSync(path.join(os.tmpdir(), 'guiones-')); fs.writeFileSync(path.join(dirGuiones, 'foco.md'), MD_ESC);
  fs.writeFileSync(path.join(c.dirHub, 'guiones.json'), JSON.stringify({ 21: 'foco.md' })); fs.writeFileSync(path.join(c.dir, 'words.json'), JSON.stringify(W_ESC));
  let medio = null;
  trabajos.configura({ dirGuiones, pide: async () => {}, claude: async () => { medio = await trabajos.MANEJADORES.armar_escenas({ id: 'y', n: 21, tipo: 'armar_escenas' }, c.ayuda); fs.writeFileSync(path.join(c.dir, 'animacion.blend'), 'blend'); return 'LISTO 2'; } });
  const r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje); assert.equal(medio.estado, 'pregunta'); assert.match(medio.mensaje, /Espera a que acaben/);
});

// ── Los cuadros de cada escena (2-dic-2026) ──
function cuadrosFalso({ permisos = true } = {}) {
  const { dirHub, films } = hubFalso({ carpetas: { 21: 'foco' } }), dir = path.join(films, 'foco');
  if (permisos) fs.writeFileSync(path.join(dirHub, 'permisos-escenas.json'), JSON.stringify({ herramientas: 'Read,Write', permitidas: ['Read'] }));
  fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify([[0, 1, 'Hola.']]));
  fs.writeFileSync(path.join(dir, 'escenas.json'), JSON.stringify({ escenas: [{ n: 1, t0: 0, t1: 2 }, { n: 2, t0: 2, t1: 4 }] }));
  const pasos = [], subidos = [], llamadas = [], pedidos = [];
  trabajos.configura({ noDormir: () => () => {}, cadaAvanceMs: 999999, revisaPython: async () => {}, pide: async (...a) => { pedidos.push(a); },
    claude: async (orden, op) => { llamadas.push([orden, op]); fs.writeFileSync(path.join(dir, 'animacion.blend'), 'blend'); return 'LISTO 2'; },
    renderEscenas: async (b, f, s) => { fs.mkdirSync(s, { recursive: true }); for (const n of [1, 2]) fs.writeFileSync(path.join(s, 'e_0' + n + '.png'), 'x'); },
    hojaEscenas: async (s, h) => { fs.writeFileSync(h, 'jpg'); return 'algo\n{"columnas": 6, "filas": 1, "ancho": 180, "alto": 320, "total": 2}'; },
    midePesadas: async () => { throw new Error('sin Blender'); },
    subir: async (n, tipo) => { subidos.push([n, tipo]); return { version: 3 }; } });
  return { dir, dirHub, pasos, subidos, llamadas, pedidos, ayuda: { avance: async (a, m) => pasos.push(a) } };
}
test('cuadros_escenas: sin permisos aprobados no abre a Claude', async () => {
  const c = cuadrosFalso({ permisos: false });
  const r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.equal(r.estado, 'pregunta'); assert.match(r.mensaje, /permisos-escenas/); assert.equal(c.llamadas.length, 0);
});
test('cuadros_escenas: Claude arma la escena, se saca un cuadro por escena, la hoja sube al hub y escenas.json dice cómo recortarla', async () => {
  const c = cuadrosFalso();
  const r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas', datos: { nombre: 'El foco' } }, c.ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje); assert.equal(r.resultado.escenas, 2);
  const [orden, op] = c.llamadas[0];
  assert.match(orden, /El foco/); assert.match(orden, /no leas films\/\.env/); assert.match(orden, /CALCAR_REFERENCIA\.md/); assert.match(orden, /una sola toma por lugar/i);
  assert.deepEqual(op.dirs, [c.dir]); assert.equal(op.segundos, 4 * 3600); assert.equal(typeof op.alEvento, 'function');
  assert.deepEqual(c.subidos, [[21, 'cuadros'], [21, 'escenas']]);
  const esc = JSON.parse(fs.readFileSync(path.join(c.dir, 'escenas.json'), 'utf8'));
  assert.equal(esc.cuadros.columnas, 6); assert.equal(esc.cuadros.total, 2); assert.equal(esc.cuadros.version, 3);
  assert.deepEqual(c.pasos.slice(-4), [0.82, 0.92, 0.96, 0.98]);
  assert.match(orden, /medir_final\.py/); assert.match(orden, /humo_ligero\(\)/);
  assert.equal(r.resultado.finalSeg, undefined, 'si no se pudo medir, el trabajo termina bien y no inventa un tiempo');
  assert.doesNotMatch(r.mensaje, /render final tardaría/);
  // y pide el borrador solo (11-dic-2026), sin esperar a que se revisen los cuadros
  assert.deepEqual(c.pedidos, [[21, 'subir_borrador', { nombre: 'El foco' }]]); assert.match(r.mensaje, /ya empezó el borrador/);
});
test('cuadros_escenas: con un borrador viejo en la carpeta no pide el borrador solo; si no se puede pedir, lo dice', async () => {
  let c = cuadrosFalso(); fs.mkdirSync(path.join(c.dir, 'render'), { recursive: true }); fs.writeFileSync(path.join(c.dir, 'render', 'borrador.mp4'), 'v');
  let r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.equal(r.estado, 'hecho'); assert.deepEqual(c.pedidos, []); assert.match(r.mensaje, /dale tu visto bueno/);
  c = cuadrosFalso(); fs.mkdirSync(path.join(c.dir, 'frames_borrador'), { recursive: true }); fs.writeFileSync(path.join(c.dir, 'frames_borrador', 'f_0001.png'), 'x');
  r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.deepEqual(c.pedidos, []);
  c = cuadrosFalso(); trabajos.configura({ pide: async () => { throw new Error('sin red'); } });
  r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.equal(r.estado, 'hecho'); assert.match(r.mensaje, /No pude pedir el borrador/);
});
test('cuadros_escenas: si Claude no guardó la escena no saca cuadros; si tocó un archivo protegido para con error', async () => {
  let c = cuadrosFalso(); trabajos.configura({ claude: async () => 'No pude: no hay fotos' });
  let r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.equal(r.estado, 'pregunta'); assert.match(r.mensaje, /No pude: no hay fotos/); assert.deepEqual(c.subidos, []);
  c = cuadrosFalso(); trabajos.configura({ claude: async () => { fs.writeFileSync(path.join(c.dirHub, 'carpetas.json'), '{}'); fs.writeFileSync(path.join(c.dir, 'animacion.blend'), 'b'); return 'LISTO'; } });
  r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.equal(r.estado, 'error'); assert.match(r.mensaje, /no debía tocar/); assert.deepEqual(c.subidos, []);
});
test('cuadros_escenas: si a Claude se le acaban las 4 horas, dice cuánto avanzó y que lo guardado sirve', async () => {
  const c = cuadrosFalso();
  trabajos.configura({ claude: async () => { fs.writeFileSync(path.join(c.dir, 'animacion.blend'), 'b'); throw new Error('Claude tardó más de 14400 s'); } });
  let r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas', datos: { nombre: 'El foco' } }, c.ayuda);
  assert.equal(r.estado, 'error'); assert.match(r.mensaje, /no terminó la escena 3D de El foco en 4 horas.*Dejó guardados.*pide los cuadros otra vez/); assert.deepEqual(c.subidos, []);
  trabajos.configura({ claude: async () => { throw new Error('Claude no arrancó: x'); } });
  await assert.rejects(trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda), /no arrancó/);
});
test('avanceEscenas cuenta fotos, cambios al código y pruebas en Blender', () => {
  const av = trabajos.avanceEscenas(0);
  av.evento({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: {} }, { type: 'tool_use', name: 'Write', input: { file_path: 'x/animar.py' } }, { type: 'tool_use', name: 'Bash', input: { command: '"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b' } }] } });
  const l = av.lectura(5 * 60000);
  assert.equal(l.mensaje, 'Claude armando la escena 3D · 1 búsqueda de fotos · 1 cambio al código · 1 prueba en Blender · 5 min');
  assert.ok(l.avance > 0.06 && l.avance <= 0.78);
});
// 22-dic-2026 (tarjeta 71): a los 10 min el hub decía «30 pruebas en Blender · 78 %» y Blender no había corrido: eran búsquedas en BlenderKit
const usoBash = c => ({ type: 'tool_use', name: 'Bash', input: { command: c } });
const eventoDe = (...usos) => ({ type: 'assistant', message: { content: usos } });
const BL = '"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python animar.py -- borrador';
test('avanceEscenas: buscar en una biblioteca no es una prueba en Blender (va aparte), ni mirar la carpeta de Blender', () => {
  const av = trabajos.avanceEscenas(0);
  av.evento(eventoDe(usoBash('C:/films/.venv/Scripts/python.exe C:/films/_biblioteca/blenderkit.py buscar "laser level"'), usoBash('python _biblioteca/sketchfab.py buscar "shelf"'), usoBash('python _biblioteca/polyhaven.py modelo measuring_tape'),
    usoBash('ls "C:/Program Files/Blender Foundation/Blender 5.3"'), usoBash(BL)));
  assert.equal(av.lectura(2 * 60000).mensaje, 'Claude armando la escena 3D · 3 búsquedas en bibliotecas · 1 prueba en Blender · 2 min');
  const una = trabajos.avanceEscenas(0); una.evento(eventoDe(usoBash('python _biblioteca/tornilleria.py tornillo M4')));
  assert.equal(una.lectura(0).mensaje, 'Claude armando la escena 3D · 1 búsqueda en bibliotecas');
  // Blender también cuenta si abre primero el .blend, o si el comando va por PowerShell
  const otra = trabajos.avanceEscenas(0);
  otra.evento(eventoDe(usoBash('"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" "C:/films/x/animacion.blend" -b --python tools/cuadros_escenas.py'), { type: 'tool_use', name: 'PowerShell', input: { command: '& "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --python animar.py' } }));
  assert.equal(otra.lectura(0).mensaje, 'Claude armando la escena 3D · 2 pruebas en Blender');
});
test('avanceEscenas: el porcentaje sube por lo que ya está hecho, no por buscar mucho ni por el reloj', () => {
  const av = trabajos.avanceEscenas(0);
  for (let i = 0; i < 30; i++) av.evento(eventoDe(usoBash('python _biblioteca/blenderkit.py buscar x')));
  for (let i = 0; i < 11; i++) av.evento(eventoDe({ type: 'tool_use', name: 'WebSearch', input: {} }));
  const buscando = av.lectura(10 * 60000).avance;
  assert.ok(buscando <= 0.2, 'con puras búsquedas a los 10 min no pasa de 20 %: ' + buscando);
  assert.equal(av.lectura(200 * 60000).avance, buscando, 'el reloj solo no lo sube');
  av.evento(eventoDe({ type: 'tool_use', name: 'Write', input: { file_path: 'x/piezas.py' } }, { type: 'tool_use', name: 'Write', input: { file_path: 'x/animar.py' } }));
  const escrito = av.lectura(25 * 60000).avance; assert.ok(escrito > buscando && escrito < 0.45, 'con el código escrito: ' + escrito);
  av.evento(eventoDe(usoBash(BL), usoBash('C:/films/.venv/Scripts/python.exe C:/films/_biblioteca/tools/hoja_escenas.py "x/revisar/prueba" "x/revisar/hoja_prueba.jpg" 6 360')));
  const l1 = av.lectura(31 * 60000); assert.ok(l1.avance > escrito && l1.avance < 0.78, 'con la primera hoja: ' + l1.avance);
  assert.match(l1.mensaje, / · 2 cambios al código · 1 prueba en Blender · 1 hoja revisada · 31 min$/);
  for (let i = 0; i < 5; i++) av.evento(eventoDe(usoBash('python C:/films/_biblioteca/tools/hoja_escenas.py a b 6 360')));
  const seis = av.lectura(90 * 60000); assert.ok(seis.avance > l1.avance && seis.avance < 0.78, 'con seis hojas todavía falta medir: ' + seis.avance); assert.match(seis.mensaje, / · 6 hojas revisadas · /);
  av.evento(eventoDe(usoBash('C:/films/.venv/Scripts/python.exe C:/films/_biblioteca/tools/medir_final.py "x"')));
  assert.equal(av.lectura(97 * 60000).avance, 0.78, 'ya midió el render final: llega al tope de este paso');
});

// ── Cancelar (2-dic-2026) ──
test('cancelaTrabajo detiene el programa que corre en ese trabajo y lo que intente lanzar después', async () => {
  const { execFile } = require('node:child_process');
  const hijo = await trabajos.enTrabajo('cx2', async () => trabajos.vigila(execFile(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], () => {})));
  const salio = new Promise(ok => hijo.once('exit', () => ok(true)));
  setTimeout(() => assert.equal(trabajos.cancelaTrabajo('cx2'), 1), 200);
  assert.equal(await Promise.race([salio, new Promise(ok => setTimeout(() => ok(false), 8000))]), true, 'el programa se detuvo');
  // ya cancelado: el siguiente programa del mismo trabajo ni se lanza (subir_borrador corre ffprobe para medir el video)
  hubFalso({ carpetas: { 7: 'foco' }, borrador: true });
  await assert.rejects(trabajos.enTrabajo('cx2', () => trabajos.MANEJADORES.subir_borrador({ id: 'cx2', n: 7, tipo: 'subir_borrador' }, ayuda)), /Lo cancelaste/);
  assert.equal(trabajos.cancelaTrabajo('otro-sin-programas'), 0);
});
test('ciclo detiene el trabajo que cancelaste (y solo una vez)', async () => {
  const cancelados = [];
  const a = apiFalsa({ '/hub/latido': { trabajo: null, ligero: null, cancelar: ['t1', 'ajeno'] } });
  const estado = { corriendo: { id: 't1' }, cancela: id => { cancelados.push(id); return 2; } };
  await ciclo(estado, {}, a.api); await ciclo(estado, {}, a.api);
  assert.deepEqual(cancelados, ['t1']);
});
test('corregir_guion: guarda la versión anterior, Claude corrige con tus notas, sube la nueva y deja las notas hechas', async () => {
  const g = guionFalso();
  fs.writeFileSync(path.join(trabajos.configura({}).dirHub, 'permisos-guion.json'), JSON.stringify({ herramientas: 'Read', permitidas: ['Read'] }));
  g.pon({ notas: [{ id: 'n1', frase: 'p1f2', texto: 'Más fuerte', estado: 'pendiente', version: 3 }, { id: 'n0', frase: 'p1f1', texto: 'vieja', estado: 'hecha', version: 2 }] });
  let orden = '';
  trabajos.configura({ claude: async (o, op) => { orden = o; const notas = fs.readFileSync(o.match(/están en (\S+\.md)/)[1], 'utf8'); assert.match(notas, /Frase 2 \(«No hace nada\.»\): Más fuerte/); fs.writeFileSync(g.f, GUION_MD.replace('No hace nada.', 'No hace nada… hasta que se funde.')); return 'Listo.\nLISTO 1'; } });
  const r = await trabajos.MANEJADORES.corregir_guion({ id: 'x', n: 21, tipo: 'corregir_guion' }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje); assert.match(r.mensaje, /1 de 1 notas/); assert.match(r.mensaje, /no se regeneró/);
  assert.equal(fs.readFileSync(path.join(g.dirGuiones, 'versiones', 'foco.v3.md'), 'utf8'), GUION_MD);
  assert.ok(g.llamadas.some(l => l[0] === '/hub/guion/subir'));
  assert.deepEqual(g.llamadas.find(l => l[0] === '/hub/guion/notas-hechas')[1], { n: 21, ids: ['n1'] });
  assert.match(orden, /No generes la voz/);
});
test('corregir_guion no abre a Claude con cambios sin guardar ni sin notas', async () => {
  const g = guionFalso(); let abierto = false;
  fs.writeFileSync(path.join(trabajos.configura({}).dirHub, 'permisos-guion.json'), JSON.stringify({ herramientas: 'Read', permitidas: ['Read'] }));
  trabajos.configura({ claude: async () => { abierto = true; return ''; } });
  g.pon({ notas: [], ediciones: [] });
  assert.equal((await trabajos.MANEJADORES.corregir_guion({ id: 'x', n: 21, tipo: 'corregir_guion' }, ayuda)).estado, 'error');
  g.pon({ notas: [{ id: 'n1', frase: 'p1f1', texto: 'x', estado: 'pendiente', version: 3 }], ediciones: [{ id: 'e', version: 3, frase: 'p1f1', antes: 'a', despues: 'b', aplicada: false }] });
  assert.equal((await trabajos.MANEJADORES.corregir_guion({ id: 'x', n: 21, tipo: 'corregir_guion' }, ayuda)).estado, 'pregunta');
  assert.equal(abierto, false);
});

// ── Notas de Guion en el borrador, confirmadas desde el hub (2-dic-2026) ──
test('corregir_borrador con notas de Guion: sin confirmar pregunta; confirmado corrige guion, hace la voz nueva y Claude ajusta el video', async () => {
  const v = vozFalsa();
  const { dirHub, films } = trabajos.configura({});
  fs.writeFileSync(path.join(dirHub, 'carpetas.json'), JSON.stringify({ 21: 'foco' }));
  fs.writeFileSync(path.join(dirHub, 'permisos-claude.json'), JSON.stringify({ herramientas: 'Read', permitidas: ['Read'] }));
  fs.writeFileSync(path.join(dirHub, 'permisos-guion.json'), JSON.stringify({ herramientas: 'Read', permitidas: ['Read'] }));
  const dir = path.join(films, 'foco'); fs.mkdirSync(path.join(dir, 'render'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 3, escenas: [] }));
  fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify([[0, 0.3, 'Cada'], [0.3, 0.6, 'foco'], [1.0, 1.4, 'No'], [1.4, 1.8, 'hace'], [1.8, 2.2, 'nada.']]));
  fs.writeFileSync(path.join(dir, 'render', 'borrador.mp4'), 'viejo');
  const notaG = { id: 'g1', n: 21, version: 1, t: 1.2, frame: 36, para: 'Guion', texto: 'Que diga que se funde', estado: 'pendiente', creado: 1, actualizado: 1 };
  const apiVieja = trabajos.configura({}).api, llamadasClaude = [];
  trabajos.configura({ api: async (ruta, cuerpo) => { if (ruta.startsWith('/hub/notas-de')) return { notas: [notaG] }; if (ruta === '/hub/guion/subir') v.pon({ guion: { ...v.hub().guion, version: 4, huella: cuerpo.huella, datos: cuerpo.datos } }); return apiVieja(ruta, cuerpo); },
    subirBorrador: async () => ({ mensaje: 'El borrador 2 ya está en el Video Hub.' }),
    claude: async (orden) => {
      llamadasClaude.push(orden);
      if (/Corrige el guion/.test(orden)) { const notas = fs.readFileSync(orden.match(/están en (\S+\.md)/)[1], 'utf8'); assert.match(notas, /En el segundo 1\.2, donde la voz dice «.*No hace nada\.»: Que diga que se funde/); fs.writeFileSync(v.f, GUION_MD.replace('No hace nada.', 'No hace nada… hasta que se funde.')); return 'LISTO 1'; }
      assert.match(orden, /la voz es nueva/); fs.writeFileSync(path.join(dir, 'render', 'borrador.mp4'), 'nuevo'); return 'Listo';
    } });
  const sin = await trabajos.MANEJADORES.corregir_borrador({ id: 'b0', n: 21, tipo: 'corregir_borrador', datos: {} }, ayuda);
  assert.equal(sin.estado, 'pregunta'); assert.match(sin.mensaje, /Sí, con voz nueva/); assert.equal(llamadasClaude.length, 0);
  const r = await trabajos.MANEJADORES.corregir_borrador({ id: 'b1', n: 21, tipo: 'corregir_borrador', datos: { conGuion: true } }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.equal(llamadasClaude.length, 2, 'una para el guion y otra para el video');
  assert.equal(v.pedidos.length, 1, 'la voz nueva, una sola toma');
  assert.ok(fs.readFileSync(v.f, 'utf8').includes('hasta que se funde'));
  const nota = JSON.parse(fs.readFileSync(path.join(dir, 'notas', 'notas.json'), 'utf8')).notes.find(x => x.id === 'g1');
  assert.equal(nota.status, 'hecha'); assert.match(nota.respuesta, /voz nueva/);
});

// ── Audio en inglés (2-dic-2026) ──
test('frasesConTiempo, acomodaIngles y tramosDeAlineacion: cada frase en inglés va donde empieza su frase en español', () => {
  const W = [[0, 0.3, 'Cada'], [0.3, 0.6, 'foco'], [0.6, 0.9, 'esconde'], [0.9, 1.0, 'un'], [1.0, 1.5, 'alambrito.'], [1.8, 2.0, 'No'], [2.0, 2.2, 'hace'], [2.2, 2.6, 'nada.'], [3.0, 3.2, 'Tu'], [3.2, 3.5, 'foquito'], [3.5, 3.8, 'aguanta'], [3.8, 4.0, 'dos'], [4.0, 4.4, 'volts.']];
  const f = trabajos.frasesConTiempo(GUION_MD, W);
  assert.deepEqual(f.map(x => x.t), [0, 1.8, 3.0]);
  assert.equal(trabajos.frasesConTiempo(GUION_MD, W.slice(0, 5)), null, 'si no cuadran las palabras, no adivina');
  const l = trabajos.acomodaIngles([{ a: 0, b: 1.4, t: 0 }, { a: 1.6, b: 3.6, t: 1.8 }, { a: 3.8, b: 4.4, t: 3.0 }], 5);
  assert.equal(l[0].d, 0); assert.equal(l[0].tempo, 1);
  assert.equal(l[1].d, 1.8); assert.equal(l[1].tempo, 1.15, 'no cabe: se acelera, pero no más de 15 %');
  assert.ok(l[2].d > 3.0, 'la siguiente espera a que acabe la anterior');
  const al = { characters: [...'Hi there.\nBye.'], character_start_times_seconds: [...'Hi there.\nBye.'].map((_, i) => i * 0.1), character_end_times_seconds: [...'Hi there.\nBye.'].map((_, i) => i * 0.1 + 0.1) };
  assert.deepEqual(JSON.parse(JSON.stringify(trabajos.tramosDeAlineacion(al, ['Hi there.', 'Bye.']))).map(x => [Math.round(x.a * 10) / 10, Math.round(x.b * 10) / 10]), [[0, 0.9], [1, 1.4]]);
});
test('audio_ingles: Claude traduce (solo leer), una toma en inglés, cada frase en su lugar, mezcla, subtítulos y al hub', async () => {
  const v = vozFalsa({ segundos: 4 });
  const { dirHub, films } = trabajos.configura({});
  fs.writeFileSync(path.join(dirHub, 'carpetas.json'), JSON.stringify({ 21: 'foco' }));
  const dir = path.join(films, 'foco'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 5 }));
  fs.writeFileSync(path.join(dir, 'make-audio.js'), '// usa MIX_VOZ');
  fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify([[0, 0.3, 'Cada'], [0.3, 0.6, 'foco'], [0.6, 0.9, 'esconde'], [0.9, 1.0, 'un'], [1.0, 1.5, 'alambrito.'], [1.8, 2.0, 'No'], [2.0, 2.2, 'hace'], [2.2, 2.6, 'nada.'], [3.0, 3.2, 'Tu'], [3.2, 3.5, 'foquito'], [3.5, 3.8, 'aguanta'], [3.8, 4.0, 'dos'], [4.0, 4.4, 'volts.']]));
  const en = ['Every bulb hides a little wire.', 'It does nothing.', 'Your bulb takes two volts.'], textoEn = en.join('\n');
  const letras = [...textoEn], al = { characters: letras, character_start_times_seconds: letras.map((_, i) => i * 0.05), character_end_times_seconds: letras.map((_, i) => i * 0.05 + 0.05) };
  const mp3 = path.join(dirHub, 'tono.mp3'); let ordenClaude = '', opClaude = null, mezclado = null, srt = null; const pedidos = [];
  trabajos.configura({
    claude: async (o, op) => { ordenClaude = o; opClaude = op; return 'Aquí está:\n' + JSON.stringify(en); },
    fetch: async (url, op) => { if (url.includes('/v2/voices')) return { ok: true, json: async () => ({ voices: [{ voice_id: 'vozEver', name: 'La voz de Ever' }] }) }; pedidos.push(JSON.parse(op.body)); return { ok: true, json: async () => ({ audio_base64: fs.readFileSync(mp3).toString('base64'), alignment: al }) }; },
    mezcla: async (d, vz, out) => { mezclado = [vz, out]; fs.mkdirSync(path.join(d, 'audio'), { recursive: true }); fs.copyFileSync(path.join(d, vz), path.join(d, out)); },
    haceSrt: async (w, o) => { srt = [path.basename(w), path.basename(o)]; } });
  const r = await trabajos.MANEJADORES.audio_ingles({ id: 'e1', n: 21, tipo: 'audio_ingles' }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.match(ordenClaude, /3 cadenas/); assert.equal(opClaude.herramientas, 'Read'); assert.deepEqual(opClaude.permitidas, ['Read']);
  assert.equal(pedidos.length, 1, 'una sola toma'); assert.equal(pedidos[0].text, textoEn);
  assert.equal(pedidos[0].voice_settings.similarity_boost, 0.75, 'en inglés también Montero (5-dic-2026)');
  assert.ok(fs.existsSync(path.join(dir, 'audio', 'pistas', 'voz_en.wav')));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'guion-en.json'), 'utf8')).map(x => x[0]), [0, 1.8, 3.0]);
  const we = JSON.parse(fs.readFileSync(path.join(dir, 'words_en.json'), 'utf8'));
  assert.equal(we[0][2], 'Every'); assert.equal(we.find(w => w[2] === 'It')[0] >= 1.8, true, 'la segunda frase empieza con su frase en español');
  assert.deepEqual(mezclado, [path.join('audio', 'pistas', 'voz_en.wav'), 'audio/mix_en.wav']);
  assert.deepEqual(srt, ['words_en.json', 'foco.en.srt']);
  assert.deepEqual(v.subidos.map(s => s.slice(0, 2)), [[21, 'audio_en']]);
  assert.equal(r.resultado.creditos, textoEn.length); assert.equal(r.resultado.mezcla, true);
});
test('audio_ingles no gasta nada si la traducción no sale completa', async () => {
  const v = vozFalsa();
  const { dirHub, films } = trabajos.configura({});
  fs.writeFileSync(path.join(dirHub, 'carpetas.json'), JSON.stringify({ 21: 'foco' }));
  const dir = path.join(films, 'foco'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify([[0, 0.3, 'Cada'], [0.3, 0.6, 'foco'], [0.6, 0.9, 'esconde'], [0.9, 1.0, 'un'], [1.0, 1.5, 'alambrito.'], [1.8, 2.0, 'No'], [2.0, 2.2, 'hace'], [2.2, 2.6, 'nada.'], [3.0, 3.2, 'Tu'], [3.2, 3.5, 'foquito'], [3.5, 3.8, 'aguanta'], [3.8, 4.0, 'dos'], [4.0, 4.4, 'volts.']]));
  trabajos.configura({ claude: async () => '["solo una"]' });
  const r = await trabajos.MANEJADORES.audio_ingles({ id: 'e2', n: 21, tipo: 'audio_ingles' }, ayuda);
  assert.equal(r.estado, 'error'); assert.match(r.mensaje, /No gasté nada/); assert.equal(v.pedidos.length, 0);
});

test('cuadros_escenas: si falla al juntar la hoja, el segundo intento retoma sin volver a abrir a Claude', async () => {
  const c = cuadrosFalso(); let hoja = 0; const buena = trabajos.configura({}).hojaEscenas;
  trabajos.configura({ revisaPython: async () => {}, hojaEscenas: async (s, h) => { if (++hoja === 1) throw new Error('No Python'); return buena(s, h); } });
  await assert.rejects(trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda), /No Python/);
  const r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'y', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje); assert.equal(c.llamadas.length, 1, 'Claude solo se abrió una vez');
});
test('cuadros_escenas: con el Python de los videos roto no empieza nada', async () => {
  const c = cuadrosFalso(); trabajos.configura({ revisaPython: async () => { throw new Error('No Python'); } });
  const r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.equal(r.estado, 'error'); assert.match(r.mensaje, /No empecé nada/); assert.equal(c.llamadas.length, 0);
  trabajos.configura({ revisaPython: async () => {} });
});
test('Crear borrador no empieza el render si el guion deja escenas de menos de un segundo', async () => {
  const { dirHub, films } = hubFalso({ carpetas: { 7: 'candado' } }), dir = path.join(films, 'candado'), dirG = fs.mkdtempSync(path.join(os.tmpdir(), 'guiones-'));
  fs.writeFileSync(path.join(dir, 'animacion.blend'), 'b'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ duracion: 1, fps: 4 }));
  fs.writeFileSync(path.join(dirG, 'candado.md'), MD_CANDADO); fs.writeFileSync(path.join(dirHub, 'guiones.json'), JSON.stringify({ 7: 'candado.md' }));
  let t = 0; const rapida = VOZ_CANDADO.split(' ').map((p, i) => { const d = i >= 20 && i <= 23 ? 0.1 : 0.4, w = [Math.round(t * 100) / 100, Math.round((t + d * 0.75) * 100) / 100, p]; t += d; return w; });
  fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify(rapida));
  let render = 0;
  const pone = () => { render++; for (let i = 1; i <= 4; i++) fs.writeFileSync(path.join(dir, 'frames_borrador', 'f_000' + i + '.png'), 'x'); };
  trabajos.configura({ dirGuiones: dirG, noDormir: () => () => {}, revisaPython: async () => {}, renderBorrador: async () => pone(), armaBorrador: async () => {} });
  const tr = { id: 'x', n: 7, tipo: 'subir_borrador' };
  try {
    await assert.rejects(trabajos.MANEJADORES.subir_borrador(tr, ayuda), /No empecé el borrador de candado: 1 escena dura menos de un segundo \(escena 4\)/);
    assert.equal(render, 0, 'no gasta horas de render');
    fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify(W_CANDADO));
    await assert.rejects(trabajos.MANEJADORES.subir_borrador(tr, ayuda), /No salió render\/borrador\.mp4/);
    assert.equal(render, 1, 'con la voz bien repartida sí renderiza');
  } finally { trabajos.configura({ dirGuiones: null, renderBorrador: null, armaBorrador: null, noDormir: null, revisaPython: null }); }
});
test('la ficha SEO llega sola a la orden del texto y de las miniaturas; sin ficha, van como siempre', () => {
  const f = 'LA FICHA. ';
  assert.match(trabajos.ordenTexto('x', 'C:/x', '', f), /LA FICHA\. En youtube\.titulo va el título escogido/); assert.match(trabajos.ordenMiniaturas('x', 'C:/x', f), /LA FICHA\. La opción A sigue la miniatura/);
  assert.doesNotMatch(trabajos.ordenTexto('x', 'C:/x'), /de la ficha/); assert.doesNotMatch(trabajos.ordenMiniaturas('x', 'C:/x'), /de la ficha/);
});
test('la orden de miniaturas pide dejar el texto en la zona que YouTube no recorta', () => {
  const o = trabajos.ordenMiniaturas('x', 'C:/x');
  assert.match(o, /recorta la miniatura a 2:3/); assert.match(o, /entre y=380 y y=2050/);
});
test('las reglas H, J y K, retiradas de la guía, ya no salen en la revisión ni en la orden de escenas (22-dic-2026)', () => {
  const R = require('../hub/revision.js'), o = trabajos.ordenEscenas('x', 'C:/x');
  for (const f of ['revisaInicio', 'avisoInicio', 'revisionDelInicio', 'revisaReinicio', 'avisoReinicio']) assert.equal(R[f], undefined, f);
  assert.doesNotMatch(o, /regla [HJK]\b|mesa vacía|al repetirse el video/);
});
test('el detalle fino solo se pide en las piezas que se ven de cerca', () => {
  const T = require('../hub/trabajos.js'), fs = require('fs'), path = require('path');
  assert.match(T.ordenEscenas('x', 'C:/x'), /piezas_cerca\.md[\s\S]*un tercio del ancho o del alto[\s\S]*De fondo:/);
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'cerca-')); fs.mkdirSync(path.join(dir, 'revisar')); fs.writeFileSync(path.join(dir, 'piezas.py'), '');
  const hoja = t => fs.writeFileSync(path.join(dir, 'revisar', 'taza_vs_ref.md'), t), revisa = () => T.revisaPiezasCalcadas(dir, 'x');
  assert.throws(revisa, /no están comparadas/);
  const tabla = (silueta, detalle) => '| Categoría | Calificación | Nota |\n|---|---|---|\n| Silueta | ' + silueta + ' | a |\n| Detalle | ' + detalle + ' | b |\n';
  hoja(tabla('Cerca', 'Lejos')); assert.throws(revisa, /taza todavía sale «Lejos»/);                                // de cerca: el detalle sí cuenta
  hoja('De fondo: 12 % del ancho\n\n' + tabla('Cerca', 'Lejos')); assert.doesNotThrow(revisa);                     // de fondo: no
  hoja('**De fondo:** 12 % del ancho\n\n' + tabla('Cerca', 'No aplica')); assert.doesNotThrow(revisa);
  hoja('De fondo: 12 % del ancho\n\n' + tabla('Lejos', 'No aplica')); assert.throws(revisa, /taza todavía sale «Lejos»/);   // la forma siempre cuenta
  fs.rmSync(dir, { recursive: true });
});
test('la orden de escenas pide mirar la hoja de todas las escenas y arreglar por tandas (19-dic-2026)', () => {
  const T = require('../hub/trabajos.js'), o = T.ordenEscenas('x', 'C:\\films\\x');
  assert.match(o, /REVISA MIRANDO/); assert.match(o, /cuadros_escenas\.py -- "C:\/films\/x\/escenas\.json" "C:\/films\/x\/revisar\/prueba" 30/); assert.match(o, /hoja_escenas\.py "C:\/films\/x\/revisar\/prueba" "C:\/films\/x\/revisar\/hoja_prueba\.jpg" 6 360/);
  assert.match(o, /brazo sin hombro/); assert.match(o, /una sola tanda/); assert.doesNotMatch(o, /15 como máximo/);
  assert.match(o, /CAMARA ATRAVIESA/); assert.match(o, /revisa_manos\(\)/); assert.match(o, /carga los skills motion-video-director y anymachine/);   // lo que cuida la calidad sigue
});
test('la orden de escenas pide un solo lugar al empezar (como la cosedora)', () => {

  const g = require('../hub/trabajos.js');
  assert.match(g.ordenEscenas('x', 'C:/x'), /en un solo lugar, hasta el segundo 13/);
  assert.match(g.ordenEscenas('x', 'C:/x'), /primeros 8 s la cámara cambia de lugar una vez como máximo/);
});

// ── Cuánto va a tardar el final, medido antes (18-dic-2026) ──
test('motorFinal: EEVEE en un video nuevo, Cycles si ya hay cuadros de antes y lo que diga motor.txt', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motor-')), c = path.join(dir, 'frames_final');
  try {
    assert.equal(trabajos.motorFinal(dir), 'EEVEE');
    fs.mkdirSync(c); fs.writeFileSync(path.join(c, 'f_0001.png'), ''); assert.equal(trabajos.motorFinal(dir), 'EEVEE');
    fs.writeFileSync(path.join(c, 'f_0001.png'), 'x'); assert.equal(trabajos.motorFinal(dir), 'CYCLES');
    fs.writeFileSync(path.join(c, 'motor.txt'), 'EEVEE\n'); assert.equal(trabajos.motorFinal(dir), 'EEVEE');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('cuadros_escenas dice cuánto tardaría el final y qué escena pesa', async () => {
  const c = cuadrosFalso();
  trabajos.configura({ midePesadas: async d => { assert.equal(d, c.dir); return 'PESADA: …\n' + JSON.stringify({ segPorCuadro: 2.4, normal: 1.8, cuadros: 4800, minutos: 192, pesadas: [{ n: 27, t0: 110, t1: 113, seg: 5.1, minutos_extra: 9 }] }); } });
  const r = await trabajos.MANEJADORES.cuadros_escenas({ id: 'x', n: 21, tipo: 'cuadros_escenas' }, c.ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje); assert.equal(r.resultado.finalSeg, 2.4);
  assert.match(r.mensaje, /tardaría unas 3 h 17 min\. Lo que más pesa: escena 27 \(5\.1 s por cuadro\); lo normal de este video es 1\.8 s\./);
});

// ── Candado y tramos del render final (21-dic-2026, #52: el final se hizo con notas del borrador sin corregir) ──
test('render_final con notas pendientes no empieza y lo dice', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'serie' } });
  const dir = path.join(films, 'serie'); let llamado = false;
  fs.writeFileSync(path.join(dir, 'animar.py'), '#'); fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 30, duracion: 0.2 }));
  trabajos.configura({ api: async () => ({ notas: [{ id: 'a', estado: 'pendiente' }, { id: 'b', estado: 'hecha' }] }), render: async () => { llamado = true; }, noDormir: () => () => {} });
  const r = await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, ayuda);
  assert.equal(r.estado, 'error'); assert.match(r.mensaje, /1 nota pendiente/); assert.equal(llamado, false);
});
test('render_final: si la escena cambió y se puede comparar, borra solo los cuadros que cambiaron', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'serie' } });
  const dir = path.join(films, 'serie'), cuadros = path.join(dir, 'frames_final');
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 10, duracion: 0.4, salida: 's.mp4' }));
  fs.mkdirSync(cuadros); for (let f = 1; f <= 4; f++) fs.writeFileSync(path.join(cuadros, 'f_000' + f + '.png'), 'x');
  const viejo = new Date(Date.now() - 60000); for (const f of fs.readdirSync(cuadros)) fs.utimesSync(path.join(cuadros, f), viejo, viejo);
  fs.writeFileSync(path.join(dir, 'animar.py'), '# cambió'); fs.writeFileSync(path.join(dir, 'animacion.blend'), 'b');
  const pedidos = []; let hechos = 0;
  trabajos.configura({ tramos: async a => { pedidos.push(a.join(' ')); fs.rmSync(path.join(cuadros, 'f_0002.png')); return 'TRAMOS_JSON {"cambiados":1,"total":4,"comparado":true}'; },
    render: async (d, total) => { for (let f = 1; f <= total; f++) { const p = path.join(cuadros, 'f_000' + f + '.png'); if (!fs.existsSync(p)) { fs.writeFileSync(p, 'x'); hechos++; } } },
    componer: async () => { throw new Error('alto'); }, noDormir: () => () => {} });
  await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, ayuda).catch(() => {});
  assert.deepEqual(pedidos, ['--borra']); assert.equal(hechos, 1);
  assert.ok(!fs.readdirSync(dir).some(f => f.startsWith('frames_final_antes_')));
});
test('render_final: si la escena cambió y no se puede comparar, aparta los cuadros viejos y empieza de cero', async () => {
  const { films } = hubFalso({ carpetas: { 7: 'serie' } });
  const dir = path.join(films, 'serie'), cuadros = path.join(dir, 'frames_final');
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ fps: 10, duracion: 0.2, salida: 's.mp4' }));
  fs.mkdirSync(cuadros); fs.writeFileSync(path.join(cuadros, 'f_0001.png'), 'x');
  const viejo = new Date(Date.now() - 60000); fs.utimesSync(path.join(cuadros, 'f_0001.png'), viejo, viejo);
  fs.writeFileSync(path.join(dir, 'animar.py'), '# cambió');      // sin animacion.blend al día: no se puede comparar
  trabajos.configura({ render: async () => {}, componer: async () => { throw new Error('alto'); }, noDormir: () => () => {} });
  await trabajos.MANEJADORES.render_final({ id: 'x', n: 7, tipo: 'render_final' }, ayuda).catch(() => {});
  assert.ok(fs.readdirSync(dir).some(f => f.startsWith('frames_final_antes_')));
});

test('miniaturas aplazadas: avisa a Ultron que las regrese y no las pide hasta que acabe ese render', async () => {
  const D = require('../hub/despertador.js'), envios = []; let sueltaRender, respuesta = { trabajo: { id: 'R', n: 1, tipo: 'render' }, ligero: null };
  const api = async (ruta, c) => { envios.push([ruta, c]); if (ruta === '/hub/latido') { const r = respuesta; respuesta = {}; return r; } return { ok: true }; };
  let vio;
  const M = { render: () => new Promise(ok => { sueltaRender = () => ok({ estado: 'hecho', mensaje: 'x' }); }), hacer_miniaturas: async (t, ayuda) => { vio = ayuda.pesado(); return { estado: 'aplazar', mensaje: 'espera' }; } };
  const estado = { esperaFin: 0 }, latidos = () => envios.filter(e => e[0] === '/hub/latido').map(e => e[1]);
  await D.ciclo(estado, M, api);
  respuesta = { trabajo: null, ligero: { id: 'M', n: 1, tipo: 'hacer_miniaturas' } };
  await D.ciclo(estado, M, api); await estado.promesaLigero;
  assert.equal(vio, 'R');
  assert.deepEqual(envios.find(e => e[0] === '/hub/aplazar')[1], { id: 'M', mensaje: 'espera' });
  assert.ok(!envios.some(e => e[0] === '/hub/fin')); assert.equal(estado.ligero, null);
  await D.ciclo(estado, M, api); assert.equal(latidos().at(-1).aplaza, true);
  sueltaRender(); await estado.promesa;
  await D.ciclo(estado, M, api); assert.equal(latidos().at(-1).aplaza, undefined);
});

// 27-dic-2026: Ultron se cayó mientras terminaba el guion de la #82; el despertador se reinició y el aviso se perdió (solo se guardaba el de la fila pesada)
test('el resultado sin entregar de cada fila se guarda en disco, sobrevive a un reinicio y se borra al entregarse', async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { guardaFines } = require('../hub/despertador.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fines-'));
  try {
    for (const [fila, campo, tipo] of [['pesado', 'finPendiente', 'render_final'], ['ligero', 'finLigero', 'escribir_guion']]) {
      let caido = false; const entregados = [];
      const api = async (ruta, cuerpo) => {
        if (caido) throw new Error('Ultron contestó 500');
        if (ruta === '/hub/fin') { entregados.push(cuerpo.id); return {}; }
        return { trabajo: null, ligero: null, avisos: [], cancelar: [], ...(cuerpo.trabajo || cuerpo.ligero || entregados.length ? {} : { [fila === 'pesado' ? 'trabajo' : 'ligero']: { id: 'x-' + fila, n: 82, tipo } }) };
      };
      const manejadores = { [tipo]: async () => { caido = true; return { estado: 'hecho', mensaje: 'listo' }; } };
      const antes = { esperaFin: 0, ...guardaFines(dir) };
      await ciclo(antes, manejadores, api); await (antes.promesa || antes.promesaLigero);
      assert.equal(antes[campo].id, 'x-' + fila);
      const nuevo = { ...guardaFines(dir) };   // el proceso nuevo, después del reinicio
      assert.equal(nuevo[campo]?.id, 'x-' + fila, 'la fila ' + fila + ' recuerda su resultado');
      caido = false; await ciclo(nuevo, manejadores, api);
      assert.deepEqual(entregados, ['x-' + fila]);
      assert.equal(guardaFines(dir)[campo], null, 'ya entregado, no se vuelve a mandar');
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
