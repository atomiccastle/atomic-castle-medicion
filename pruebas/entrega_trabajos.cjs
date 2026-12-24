// Video Hub (parte 5): los trabajos de la entrega en la compu (texto, miniaturas). Ejecutar con node --test pruebas/*.cjs.
// Sin servicios externos: Claude y Ultron son falsos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const trabajos = require('../hub/trabajos.js');
const E = require('../hub/entrega.js');

const ayuda = { avance: async () => {} };
const SRT = '1\n00:00:00,000 --> 00:00:01,000\nHola\n\n2\n00:00:01,000 --> 00:00:02,000\nmundo\n';
const textoBueno = () => ({
  youtube: { titulo: '¿Qué pasa si se funde una luz?', descripcion: 'Por dentro. #Shorts #navidad' },
  meta: { texto: 'Cada foco de tu serie de Navidad esconde un alambrito que salva a los demás cuando uno se funde 🎄 #navidad #focos #seriedeluces' },
  tiktok: { texto: 'Cada foco esconde un alambrito #navidad' },
});
// Un hub y una carpeta de video de mentiras; envios: lo que la compu le manda a Ultron
function entregaFalsa({ permisosTexto = true, permisosClaude = true, srt = true, entrega = null } = {}) {
  const dirHub = fs.mkdtempSync(path.join(os.tmpdir(), 'hubdir-')), films = fs.mkdtempSync(path.join(os.tmpdir(), 'films-'));
  fs.writeFileSync(path.join(dirHub, 'carpetas.json'), JSON.stringify({ 15: 'serie' }));
  if (permisosTexto) fs.writeFileSync(path.join(dirHub, 'permisos-texto.json'), JSON.stringify({ herramientas: 'Read,Write,Skill', permitidas: ['Read', 'Write', 'Skill'] }));
  if (permisosClaude) fs.writeFileSync(path.join(dirHub, 'permisos-claude.json'), JSON.stringify({ herramientas: 'Read,Bash', permitidas: ['Read'] }));
  const dir = path.join(films, 'serie'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ titulo: '¿Qué pasa si se funde una luz?', salida: 'serie.mp4', duracion: 10, fps: 30 }));
  if (srt) fs.writeFileSync(path.join(dir, 'serie.es.srt'), SRT);
  const envios = [], subidas = [];
  trabajos.configura({ dirHub, films, memLibre: () => 8 * 1024 ** 3, esperaMemoria: async () => {}, hayBlender: async () => true, claude: null, reducir: null,
    api: async (ruta, cuerpo) => { envios.push([ruta, cuerpo]); if (ruta.startsWith('/hub/entrega-de')) return typeof entrega === 'function' ? entrega() : { entrega, notas: [] }; if (ruta === '/hub/califica-miniatura') return { puntos: 4, de: 5 }; return { ok: true, version: 1 }; },
    subir: async (n, tipo, f) => { subidas.push([n, tipo, path.basename(f)]); return { clave: n + '/' + tipo + '/' + path.basename(f), version: subidas.length }; } });
  return { dirHub, films, dir, envios, subidas };
}
const escribe = (dir, t) => fs.writeFileSync(path.join(dir, 'texto.json'), JSON.stringify(t, null, 2));

// ── El texto ──
test('escribir_texto sin sus permisos aprobados pregunta y no abre a Claude', async () => {
  entregaFalsa({ permisosTexto: false });
  let abierto = false; trabajos.configura({ claude: async () => { abierto = true; return ''; } });
  const r = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto' }, ayuda);
  assert.equal(r.estado, 'pregunta');
  assert.match(r.mensaje, /permisos-texto\.propuesta\.json/);
  assert.equal(abierto, false);
});

test('escribir_texto: Claude escribe texto.json con las reglas del canal y la compu lo sube con su huella y el .srt', async () => {
  const h = entregaFalsa();
  let orden, op;
  trabajos.configura({ claude: async (o, opciones) => { orden = o; op = opciones; escribe(h.dir, textoBueno()); return 'Listo'; } });
  const r = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto', datos: { nombre: 'La serie' } }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.match(r.mensaje, /Tu texto de La serie está listo en el hub/);
  for (const regla of ['texto.json', 'crecimiento-canal', 'máximo 5 hashtags', 'de 100 a 200 caracteres', 'solo en español', 'nada en inglés', 'No publiques']) assert.ok(orden.includes(regla), 'la orden dice: ' + regla);
  assert.equal(op.cwd, trabajos.CARPETA_ATOMIC);
  assert.deepEqual(op.dirs, [h.dir]);
  const [ruta, cuerpo] = h.envios.find(e => e[0] === '/hub/entrega/texto');
  assert.equal(ruta, '/hub/entrega/texto');
  assert.equal(cuerpo.huella, E.huellaTexto(fs.readFileSync(path.join(h.dir, 'texto.json'), 'utf8')));
  assert.deepEqual(cuerpo.srt, { archivo: 'serie.es.srt', lineas: 2 });
  assert.deepEqual(cuerpo.datos, textoBueno());
});

test('escribir_texto: TikTok también corto (21-dic-2026): con más de 200 caracteres no se sube', async () => {
  for (const [largo, sale] of [[200, 'hecho'], [201, 'error']]) {
    const h = entregaFalsa();
    trabajos.configura({ claude: async () => { const t = textoBueno(); t.tiktok.texto = 'a'.repeat(largo - 9) + ' #navidad'; escribe(h.dir, t); return 'Listo'; } });
    const r = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto', datos: { nombre: 'La serie' } }, ayuda);
    assert.equal(r.estado, sale, 'con ' + largo + ' caracteres: ' + r.mensaje);
    if (sale === 'error') { assert.match(r.mensaje, /TikTok: 201 caracteres/); assert.ok(!h.envios.some(e => e[0] === '/hub/entrega/texto'), 'no se subió'); }
  }
});

test('escribir_texto: prueba de texto corto en Facebook e Instagram (9-dic-2026): fuera de 100 a 200 caracteres no se sube', async () => {
  for (const largo of [99, 201]) {
    const h = entregaFalsa();
    trabajos.configura({ claude: async () => { const t = textoBueno(); t.meta.texto = 'a'.repeat(largo - 9) + ' #navidad'; escribe(h.dir, t); return 'Listo'; } });
    const r = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto', datos: { nombre: 'La serie' } }, ayuda);
    assert.equal(r.estado, 'error', 'con ' + largo + ' caracteres');
    assert.match(r.mensaje, new RegExp(largo + ' caracteres, y la prueba pide de 100 a 200'));
    assert.ok(!h.envios.some(e => e[0] === '/hub/entrega/texto'), 'no se subió');
  }
});

test('otro texto, solo el título: guarda copia, le pasa el pedido a Claude y deja igual las descripciones', async () => {
  const h = entregaFalsa(); escribe(h.dir, textoBueno());
  let orden;
  trabajos.configura({ claude: async o => { orden = o; const t = textoBueno(); t.youtube.titulo = 'Así se funde un foco'; t.meta.texto = 'Cambiado sin permiso #navidad'; escribe(h.dir, t); return 'Listo'; } });
  const r = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto', datos: { nombre: 'La serie', parte: 'titulo', pide: 'más corto' } }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.match(orden, /SOLO el título/); assert.match(orden, /«más corto»/);
  const nuevo = JSON.parse(fs.readFileSync(path.join(h.dir, 'texto.json'), 'utf8'));
  assert.equal(nuevo.youtube.titulo, 'Así se funde un foco');
  assert.equal(nuevo.meta.texto, textoBueno().meta.texto);
  assert.equal(fs.readdirSync(h.dir).filter(x => x.startsWith('texto.antes-')).length, 1);
  const [, cuerpo] = h.envios.find(e => e[0] === '/hub/entrega/texto');
  assert.equal(cuerpo.datos.youtube.titulo, 'Así se funde un foco');
  assert.equal(cuerpo.huella, E.huellaTexto(fs.readFileSync(path.join(h.dir, 'texto.json'), 'utf8')));
});

test('el texto trae opciones de título: suben las que caben, sin repetir', async () => {
  const h = entregaFalsa();
  let orden;
  trabajos.configura({ claude: async o => { orden = o; escribe(h.dir, { ...textoBueno(), titulos: ['Uno', 'Dos', 'Uno', 'x'.repeat(101)] }); return 'Listo'; } });
  const r = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto' }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.match(orden, /5 opciones distintas en "titulos"/);
  const [, cuerpo] = h.envios.find(e => e[0] === '/hub/entrega/texto');
  assert.deepEqual(cuerpo.datos.titulos, ['Uno', 'Dos']);
});

test('otro título: las opciones nuevas reemplazan a las anteriores; otras descripciones las dejan igual', async () => {
  const h = entregaFalsa(); escribe(h.dir, { ...textoBueno(), titulos: ['Viejo 1', 'Viejo 2'] });
  trabajos.configura({ claude: async () => { const t = textoBueno(); t.youtube.titulo = 'Nuevo'; escribe(h.dir, { ...t, titulos: ['Nuevo', 'Otro nuevo'] }); return 'Listo'; } });
  await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto', datos: { parte: 'titulo' } }, ayuda);
  assert.deepEqual(h.envios.find(e => e[0] === '/hub/entrega/texto')[1].datos.titulos, ['Nuevo', 'Otro nuevo']);
  const h2 = entregaFalsa(); escribe(h2.dir, { ...textoBueno(), titulos: ['Viejo 1', 'Viejo 2'] });
  trabajos.configura({ claude: async () => { const t = textoBueno(); t.tiktok.texto = 'Otro #navidad'; escribe(h2.dir, { ...t, titulos: ['Cambiado'] }); return 'Listo'; } });
  await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto', datos: { parte: 'descripciones' } }, ayuda);
  assert.deepEqual(h2.envios.find(e => e[0] === '/hub/entrega/texto')[1].datos.titulos, ['Viejo 1', 'Viejo 2']);
});

test('otro texto: si Claude deja igual lo que se pidió cambiar, pregunta y no sube nada', async () => {
  const h = entregaFalsa(); escribe(h.dir, textoBueno());
  trabajos.configura({ claude: async () => { escribe(h.dir, textoBueno()); return 'Listo'; } });
  const r = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto', datos: { parte: 'descripciones' } }, ayuda);
  assert.equal(r.estado, 'pregunta');
  assert.ok(!h.envios.some(e => e[0] === '/hub/entrega/texto'));
});

test('escribir_texto rechaza un texto con hashtags de más y no lo sube', async () => {
  const h = entregaFalsa();
  trabajos.configura({ claude: async () => { const t = textoBueno(); t.tiktok.texto = 'x #a #b #c #d #e #f'; escribe(h.dir, t); return 'Listo'; } });
  const r = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto' }, ayuda);
  assert.equal(r.estado, 'error');
  assert.match(r.mensaje, /TikTok lleva 6 hashtags: máximo 5/);
  assert.ok(!h.envios.some(e => e[0] === '/hub/entrega/texto'));
});

test('escribir_texto sin .es.srt o sin texto.json lo dice', async () => {
  const h = entregaFalsa({ srt: false });
  trabajos.configura({ claude: async () => { escribe(h.dir, textoBueno()); return 'Listo'; } });
  const r = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto' }, ayuda);
  assert.equal(r.estado, 'error');
  assert.match(r.mensaje, /Falta el \.es\.srt/);
  entregaFalsa();
  trabajos.configura({ claude: async () => 'No encontré el guion de este video.' });
  const r2 = await trabajos.MANEJADORES.escribir_texto({ id: 'x', n: 15, tipo: 'escribir_texto' }, ayuda);
  assert.equal(r2.estado, 'pregunta');
  assert.match(r2.mensaje, /No encontré el guion de este video/);
});

test('guardar_texto no pisa un texto.json que cambió en la compu', async () => {
  const h = entregaFalsa({ entrega: { texto: { version: 1, huella: '000000000000', datos: textoBueno() }, ediciones: [{ id: 'e1', campo: 'youtube.titulo', despues: 'Nuevo', aplicada: false }] } });
  escribe(h.dir, textoBueno()); const antes = fs.readFileSync(path.join(h.dir, 'texto.json'), 'utf8');
  const r = await trabajos.MANEJADORES.guardar_texto({ id: 'x', n: 15, tipo: 'guardar_texto' }, ayuda);
  assert.equal(r.estado, 'pregunta');
  assert.match(r.mensaje, /cambió en tu compu/);
  assert.equal(fs.readFileSync(path.join(h.dir, 'texto.json'), 'utf8'), antes);
});

test('guardar_texto escribe tus cambios, guarda la versión anterior y lo sube aprobado', async () => {
  let h; const ent = () => ({ entrega: { texto: { version: 1, huella: E.huellaTexto(fs.readFileSync(path.join(h.dir, 'texto.json'), 'utf8')), datos: textoBueno() }, ediciones: [{ id: 'e1', campo: 'youtube.titulo', despues: 'Nuevo título', aplicada: false }, { id: 'e0', campo: 'meta.texto', despues: 'viejo', aplicada: true }] }, notas: [] });
  h = entregaFalsa({ entrega: ent });
  escribe(h.dir, textoBueno()); const antes = fs.readFileSync(path.join(h.dir, 'texto.json'), 'utf8');
  const r = await trabajos.MANEJADORES.guardar_texto({ id: 'x', n: 15, tipo: 'guardar_texto' }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.equal(fs.readFileSync(path.join(h.dir, 'texto.v1.json'), 'utf8'), antes);
  const nuevo = JSON.parse(fs.readFileSync(path.join(h.dir, 'texto.json'), 'utf8'));
  assert.equal(nuevo.youtube.titulo, 'Nuevo título');
  assert.equal(nuevo.meta.texto, textoBueno().meta.texto, 'la edición ya aplicada no se vuelve a escribir');
  const [, cuerpo] = h.envios.find(e => e[0] === '/hub/entrega/texto');
  assert.deepEqual(cuerpo.ids, ['e1']);
  assert.equal(cuerpo.aprobar, true);
});

// ── Las miniaturas ──
const ponMinis = (dir, letras = ['A', 'B', 'C'], { sinIngles = [] } = {}) => {
  fs.mkdirSync(path.join(dir, 'miniaturas'), { recursive: true });
  const nombres = { A: 'por dentro', B: 'el foco', C: 'la chispa' };
  for (const l of letras) {
    fs.writeFileSync(path.join(dir, 'miniaturas', 'miniatura ' + l + ' - ' + nombres[l] + '.jpg'), 'jpg' + l);
    if (!sinIngles.includes(l)) fs.writeFileSync(path.join(dir, 'miniaturas', 'miniatura ' + l + ' - ' + nombres[l] + ' (ingles).jpg'), 'jpg' + l + 'en');
  }
};
test('buscaMiniaturas encuentra A, B y C (la de inglés ya no hace falta) y dice cuáles faltan', () => {
  const h = entregaFalsa();
  ponMinis(h.dir);
  const r = trabajos.buscaMiniaturas(h.dir);
  assert.deepEqual(r.faltan, []);
  assert.deepEqual(r.opciones.map(o => [o.id, o.nombre]), [['A', 'por dentro'], ['B', 'el foco'], ['C', 'la chispa']]);
  assert.match(r.opciones[0].en, /miniatura A - por dentro \(ingles\)\.jpg$/);
  const h2 = entregaFalsa(); ponMinis(h2.dir, ['A', 'B', 'C'], { sinIngles: ['C'] });
  const r2 = trabajos.buscaMiniaturas(h2.dir);
  assert.deepEqual(r2.faltan, []);
  assert.equal(r2.opciones[2].en, null);
  const h3 = entregaFalsa(); ponMinis(h3.dir, ['A']);
  assert.deepEqual(trabajos.buscaMiniaturas(h3.dir).faltan, ['B', 'C']);
});

test('hacer_miniaturas: Claude las hace con el procesador desde una copia y la compu sube las 6', async () => {
  const h = entregaFalsa();
  fs.writeFileSync(path.join(h.dir, 'animacion_final.blend'), 'escena del render');
  let orden, op;
  trabajos.configura({ reducir: async (f, salida) => fs.writeFileSync(salida, 'chica'), claude: async (o, opciones) => { orden = o; op = opciones; ponMinis(h.dir); return 'MINIATURAS: A=por dentro; B=el foco; C=la chispa'; } });
  const r = await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas', datos: { nombre: 'La serie' } }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.match(r.mensaje, /Tus miniaturas de La serie están listas/);
  for (const regla of ['usar_cpu', 'copia', 'animacion_final.blend', 'frames_final', 'Solo en español', 'No hagas versiones en inglés', 'revisar/mini']) assert.ok(orden.includes(regla), 'la orden dice: ' + regla);
  assert.ok(!orden.includes('(ingles)'), 'la orden ya no pide las de inglés');
  assert.deepEqual(op.dirs, [h.dir]);
  assert.equal(h.subidas.length, 6);
  assert.ok(h.subidas.every(s => s[1] === 'miniatura'));
  const [, cuerpo] = h.envios.find(e => e[0] === '/hub/entrega/miniaturas');
  assert.deepEqual(cuerpo.opciones.map(o => o.id), ['A', 'B', 'C']);
  assert.equal(cuerpo.opciones[0].calif, null);   // Ultron ya no las califica (22-dic-2026)
  assert.equal(h.envios.filter(e => e[0] === '/hub/califica-miniatura').length, 0);
});

test('hacer_miniaturas solo en español: sube 3, sin huella de inglés, y «en» lleva la misma de español', async () => {
  const h = entregaFalsa();
  fs.writeFileSync(path.join(h.dir, 'animacion_final.blend'), 'escena del render');
  trabajos.configura({ reducir: async (f, salida) => fs.writeFileSync(salida, 'chica'), claude: async () => { ponMinis(h.dir, ['A', 'B', 'C'], { sinIngles: ['A', 'B', 'C'] }); return 'MINIATURAS: A=por dentro; B=el foco; C=la chispa'; } });
  const r = await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas', datos: { nombre: 'La serie' } }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.equal(h.subidas.length, 3);
  const [, cuerpo] = h.envios.find(e => e[0] === '/hub/entrega/miniaturas');
  assert.ok(cuerpo.opciones.every(o => o.en === o.es && o.huellaEn === null && /^[0-9a-f]{16}$/.test(o.huella)));
});

test('hacer_miniaturas para con error si Claude tocó la escena del render o faltan miniaturas', async () => {
  const h = entregaFalsa();
  fs.writeFileSync(path.join(h.dir, 'animacion_final.blend'), 'escena del render');
  trabajos.configura({ reducir: async (f, s) => fs.writeFileSync(s, 'x'), claude: async () => { fs.writeFileSync(path.join(h.dir, 'animacion_final.blend'), 'cambiada'); ponMinis(h.dir); return 'listo'; } });
  const r = await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, ayuda);
  assert.equal(r.estado, 'error');
  assert.match(r.mensaje, /animacion_final\.blend/);
  assert.equal(h.subidas.length, 0);
  const h2 = entregaFalsa();
  trabajos.configura({ claude: async () => { ponMinis(h2.dir, ['A', 'B']); return 'listo'; } });
  const r2 = await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, ayuda);
  assert.equal(r2.estado, 'error');
  assert.match(r2.mensaje, /Faltan: C/);
  assert.equal(h2.subidas.length, 0);
});

test('hacer_miniaturas: si la escena la guardó el propio render mientras tanto, las miniaturas sí se suben', async () => {
  const h = entregaFalsa(), escena = path.join(h.dir, 'animacion_final.blend'), marca = path.join(h.dir, 'revisar', 'escena_final_armada.json');
  fs.mkdirSync(path.dirname(marca), { recursive: true });
  const corre = () => trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, ayuda);
  trabajos.configura({ reducir: async (f, s) => fs.writeFileSync(s, 'x'), claude: async () => { fs.writeFileSync(marca, JSON.stringify({ desde: Date.now() - 1000, hasta: null })); fs.writeFileSync(escena, 'la del render'); ponMinis(h.dir); return 'listo'; } });
  const r = await corre();
  assert.equal(r.estado, 'hecho', r.mensaje); assert.equal(h.subidas.length, 6);
  // Con el render ya armado desde antes, un cambio nuevo sí es de Claude
  trabajos.configura({ claude: async () => { fs.writeFileSync(marca, JSON.stringify({ desde: Date.now() - 90000, hasta: Date.now() - 60000 })); fs.writeFileSync(escena, 'otra'); return 'listo'; } });
  assert.equal((await corre()).estado, 'error');
});

test('hacer_miniaturas sin los permisos de corregir pregunta', async () => {
  entregaFalsa({ permisosClaude: false });
  const r = await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, ayuda);
  assert.equal(r.estado, 'pregunta');
});

test('hacer_miniaturas sin render y con poca memoria libre no arranca y lo dice', async () => {
  entregaFalsa(); trabajos.configura({ hayBlender: async () => false });
  let abierto = false;
  trabajos.configura({ memLibre: () => 1.5 * 1024 ** 3, claude: async () => { abierto = true; return ''; } });
  const r = await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, ayuda);
  assert.equal(r.estado, 'error');
  assert.match(r.mensaje, /1\.5 GB libres/);
  assert.equal(abierto, false);
});

// ── Corregir una miniatura con tus notas ──
const entregaConMinis = notas => ({ entrega: { miniaturas: { opciones: ['A', 'B', 'C'].map(id => ({ id, nombre: 'x', es: '15/miniatura/' + id + '.jpg', en: '15/miniatura/' + id + 'en.jpg', version: 1 })) }, aprobado: {}, ediciones: [] }, notas });
test('corregir_miniaturas rehace solo la opción con notas y regresa las respuestas', async () => {
  const notas = [{ id: 'nh1', opcion: 'B', texto: 'otro momento', estado: 'pendiente' }, { id: 'nh2', opcion: 'B', texto: 'título más corto', estado: 'pendiente' }, { id: 'nh0', opcion: 'A', texto: 'vieja', estado: 'hecha' }];
  const h = entregaFalsa({ entrega: () => entregaConMinis(notas) });
  ponMinis(h.dir);
  let orden;
  trabajos.configura({ reducir: async (f, s) => fs.writeFileSync(s, 'x'), claude: async o => { orden = o;
    const md = fs.readFileSync(path.join(h.dir, 'miniaturas', 'NOTAS.md'), 'utf8');
    assert.match(md, /## B[\s\S]*otro momento[\s\S]*título más corto/); assert.doesNotMatch(md, /vieja/);
    fs.writeFileSync(path.join(h.dir, 'miniaturas', 'respuestas.json'), JSON.stringify({ nh1: 'otro cuadro (el foco prendido)', nh2: 'dos palabras' })); return 'listo'; } });
  const r = await trabajos.MANEJADORES.corregir_miniaturas({ id: 'x', n: 15, tipo: 'corregir_miniaturas' }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje);
  assert.match(orden, /miniaturas\/NOTAS\.md/); assert.match(orden, /respuestas\.json/); assert.match(orden, /usar_cpu/);
  const [, mini] = h.envios.find(e => e[0] === '/hub/entrega/miniaturas');
  assert.deepEqual(mini.opciones.map(o => o.id), ['B']);
  assert.equal(h.subidas.length, 2);
  const [, hechas] = h.envios.find(e => e[0] === '/hub/entrega/notas-hechas');
  assert.deepEqual(hechas.hechas, [{ id: 'nh1', respuesta: 'otro cuadro (el foco prendido)' }, { id: 'nh2', respuesta: 'dos palabras' }]);
});

test('corregir_miniaturas sin respuesta de Claude no sube nada; sin notas pendientes lo dice', async () => {
  const h = entregaFalsa({ entrega: () => entregaConMinis([{ id: 'nh1', opcion: 'C', texto: 'más grande', estado: 'pendiente' }]) });
  ponMinis(h.dir);
  trabajos.configura({ claude: async () => 'No pude abrir la escena.' });
  const r = await trabajos.MANEJADORES.corregir_miniaturas({ id: 'x', n: 15, tipo: 'corregir_miniaturas' }, ayuda);
  assert.equal(r.estado, 'error');
  assert.match(r.mensaje, /No pude abrir la escena/);
  assert.equal(h.subidas.length, 0);
  entregaFalsa({ entrega: () => entregaConMinis([]) });
  const r2 = await trabajos.MANEJADORES.corregir_miniaturas({ id: 'x', n: 15, tipo: 'corregir_miniaturas' }, ayuda);
  assert.equal(r2.estado, 'error');
  assert.match(r2.mensaje, /No hay notas pendientes/);
});

// ── Arreglos de la revisión final ──
test('hacer_miniaturas espera a que el render cargue su escena y mide la memoria otra vez (pide 3 GB)', async () => {
  entregaFalsa();
  const lecturas = [8 * 1024 ** 3, 2.6 * 1024 ** 3]; let esperado = 0, abierto = false;
  trabajos.configura({ esperaMemoria: async ms => { esperado = ms; }, memLibre: () => lecturas.shift() ?? 8 * 1024 ** 3, claude: async () => { abierto = true; return ''; } });
  const r = await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, ayuda);
  assert.ok(esperado >= 120000, 'espera al menos 2 min');
  assert.equal(r.estado, 'aplazar'); assert.match(r.mensaje, /Espera a que acabe el render/);
  assert.equal(abierto, false);
});
test('las miniaturas suben con la huella de cada archivo', async () => {
  const h = entregaFalsa();
  trabajos.configura({ esperaMemoria: async () => {}, reducir: async (f, s) => fs.writeFileSync(s, 'x'), claude: async () => { ponMinis(h.dir); return 'listo'; } });
  await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, ayuda);
  const [, cuerpo] = h.envios.find(e => e[0] === '/hub/entrega/miniaturas');
  assert.match(cuerpo.opciones[0].huella, /^[0-9a-f]{16}$/); assert.match(cuerpo.opciones[0].huellaEn, /^[0-9a-f]{16}$/);
});
test('corregir_miniaturas para si Claude cambió una miniatura sin notas', async () => {
  const notas = [{ id: 'nh1', opcion: 'B', texto: 'otro momento', estado: 'pendiente' }];
  const h = entregaFalsa({ entrega: () => entregaConMinis(notas) });
  ponMinis(h.dir);
  trabajos.configura({ reducir: async (f, s) => fs.writeFileSync(s, 'x'), claude: async () => {
    fs.writeFileSync(path.join(h.dir, 'miniaturas', 'miniatura A - por dentro.jpg'), 'cambiada');
    fs.writeFileSync(path.join(h.dir, 'miniaturas', 'respuestas.json'), JSON.stringify({ nh1: 'hecho' })); return 'listo'; } });
  const r = await trabajos.MANEJADORES.corregir_miniaturas({ id: 'x', n: 15, tipo: 'corregir_miniaturas' }, ayuda);
  assert.equal(r.estado, 'error'); assert.match(r.mensaje, /cambió la miniatura A/);
  assert.equal(h.subidas.length, 0);
});

// ── 23-dic-2026: sin render, de inmediato y con la tarjeta; con render y sin memoria, regresa a la fila ──
test('hacer_miniaturas sin render: no espera y usa la tarjeta de video', async () => {
  const h = entregaFalsa(); let espero = false, orden;
  trabajos.configura({ hayBlender: async () => false, esperaMemoria: async () => { espero = true; }, claude: async o => { orden = o; ponMinis(h.dir); return 'listo'; } });
  const r = await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, ayuda);
  assert.equal(r.estado, 'hecho', r.mensaje); assert.equal(espero, false);
  assert.match(orden, /llama usar_tarjeta\(\)/); assert.doesNotMatch(orden, /hace el render final/);
  assert.match(orden, /vuelve a sacar SOLO el cuadro que cambió/);
});
test('hacer_miniaturas con render y memoria: usa el procesador; si el render acaba en la espera, la tarjeta', async () => {
  const h = entregaFalsa(); let orden;
  trabajos.configura({ hayBlender: async () => false, claude: async o => { orden = o; ponMinis(h.dir); return 'listo'; } });
  await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, { ...ayuda, pesado: () => 'render' });
  assert.match(orden, /llama usar_cpu\(\)/);
  let corre = 'render';
  trabajos.configura({ esperaMemoria: async () => { corre = null; } });
  await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, { ...ayuda, pesado: () => corre });
  assert.match(orden, /llama usar_tarjeta\(\)/);
});
test('hacer_miniaturas con render y sin memoria se aplaza de inmediato, sin abrir a Claude', async () => {
  entregaFalsa(); let abierto = false, espero = false;
  trabajos.configura({ memLibre: () => 1024 ** 3, esperaMemoria: async () => { espero = true; }, claude: async () => { abierto = true; return ''; } });
  const r = await trabajos.MANEJADORES.hacer_miniaturas({ id: 'x', n: 15, tipo: 'hacer_miniaturas' }, ayuda);
  assert.equal(r.estado, 'aplazar'); assert.equal(abierto, false); assert.equal(espero, false);
});
