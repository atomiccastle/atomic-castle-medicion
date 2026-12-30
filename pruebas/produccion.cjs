// Ejecutar con node --test pruebas/produccion.cjs. Ninguna prueba usa servicios externos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'plantilla.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const jsWorker = fs.readFileSync(path.join(raiz, 'ultron-worker/src/index.js'), 'utf8');
const memoriaUI = script.slice(script.indexOf('const PREFIJO_TAREA_HOY'), script.indexOf('function dibujaUltron('));
function entornoMemoria() {
  return { crypto:webcrypto, window:{}, REDES:['facebook','instagram','youtube','tiktok'], NOMBRE:{}, ZONA:'America/Los_Angeles',
    document:{ addEventListener(){}, querySelectorAll:() => [], createTextNode:s => s }, addEventListener(){},
    setInterval(){}, setTimeout(){}, clearTimeout(){} };
}
const ui = vm.createContext(entornoMemoria());
vm.runInContext(memoriaUI, ui);
const normaliza = script.match(/^const limpiaPregunta = .*$/m)[0];
vm.runInContext(normaliza + '\n' + script.slice(script.indexOf('function gruposPreguntas('), script.indexOf('function dibujaComentarios(')), ui);
const pregunta = (id, texto, red = 'youtube') => ({ id, texto, red, pregunta: true, video: 'Dispensador' });
const fuentes = [pregunta('1', '¿Cómo sabe la máquina que la moneda es de verdad?'), pregunta('2', '¿Cómo distingue una moneda de verdad?', 'facebook')];
test('agrupa variantes, separa temas y conserva texto, red y video', () => {
  const filas = [...fuentes, fuentes[0], pregunta('3', '¿Por qué vibra el ascensor?'), { ...fuentes[1], pregunta: false }];
  const grupos = ui.gruposPreguntas(filas);
  assert.equal(grupos.length, 2);
  assert.deepEqual(Array.from(grupos[0].fuentes), fuentes);
});
test('la caída es entre muestras consecutivas, incluso por encima del 100 %', () => {
  assert.equal(ui.mayorCaida([]), null);
  assert.equal(ui.mayorCaida([[0, 1], [.5, 2]]), null);
  const c = ui.mayorCaida([[0, 120], [.1, 115], [.2, 75], [.3, 60]]);
  assert.deepEqual([c.desde, c.hasta, c.puntos], [.1, .2, 40]);
});
test('cuenta videos distintos por acción y por red, incluso con mediana cero', () => {
  const base = { accion: 'Abrí con una pregunta', video: 'A', red: 'youtube', vistas: 15, mediana: 0 };
  const [g] = ui.agrupaResultados([base, base, { ...base, accion:'Abrí con una pregunta.', video:'B' }, { ...base, red:'facebook' }], 'youtube');
  assert.equal(g.videos.size, 2); assert.equal(g.videos.get('A').mediana, 0);
});
function worker() {
  const kv = new Map();
  const env = { COLA: {
    put: async (k, v) => kv.set(k, v), delete: async k => kv.delete(k),
    get: async (k, tipo) => tipo === 'json' ? JSON.parse(kv.get(k) || 'null') : kv.get(k),
    list: async ({ prefix, limit, cursor }) => {
      const keys = [...kv.keys()].sort().filter(k => k.startsWith(prefix)), i = Number(cursor || 0);
      return { keys: keys.slice(i, i + limit).map(name => ({name})), list_complete: i + limit >= keys.length, cursor: String(i + limit) };
    }
  } };
  const w = vm.createContext({ crypto:webcrypto, TextEncoder, Response, URL });
  vm.runInContext(jsWorker.replace(/^export \{ MemoriaProduccion .*$/m, '').replace(/^export \{ MemoriaHub .*$/m, '').replace(/^import HABILIDAD .*$/m, 'const HABILIDAD = "";').replace(/^import \* as TikTokMCP .*$/m, 'const TikTokMCP = {};').replace(/^import \* as TikTokPermiso .*$/m, 'const TikTokPermiso = {};').replace(/^import \* as Archivos .*$/m, 'const Archivos = {};').replace(/^import \* as Opina .*$/m, 'const Opina = {};').replace(/^import \* as ComAuto .*$/m, 'const ComAuto = {};').replace(/^import [*] as HubMem .*$/m, 'const HubMem = { siguienteEtapa: e => e && e.aprobado && e.aprobado.miniatura ? (e.aprobado.texto ? "publicar" : "texto") : "miniatura" };').replace('export default {', 'const api = {'), w);
  return { kv, env, w };
}
test('Ultron y el banco conservan originales y toleran reenvíos y un push fallido', async t => {
  const { kv, env, w } = worker();
  const request = new Request('https://prueba.invalid/ideas-publico', { method:'POST', body: JSON.stringify({ tema:'Las monedas', fuentes }) });
  const primero = await (await w.guardaIdeaPublico(request.clone(), env, {})).json();
  const segundo = await (await w.guardaIdeaPublico(request.clone(), env, {})).json();
  assert.ok(primero.ok); assert.equal(primero.id, segundo.id); assert.equal(kv.size, 1);
  const entradas = await (await w.bancoTemas({ method:'GET' },env,{})).json();
  assert.deepEqual(entradas.nuevos[0].fuentes.map(f => f.texto), fuentes.map(f => f.texto));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'atomic-banco-'));
  t.after(() => fs.rmSync(dir,{ recursive:true,force:true }));
  fs.mkdirSync(path.join(dir,'rivales'));
  fs.copyFileSync(path.join(raiz,'banco_al_dia.js'), path.join(dir,'banco.cjs'));
  const banco = path.join(dir,'rivales/banco.json'), recibo = path.join(dir,'confirmado');
  const base = JSON.stringify({ temas:[{ n:7, tema:'Las monedas' }], descartados:[] });
  fs.writeFileSync(banco,base);
  fs.writeFileSync(path.join(dir,'simula.cjs'), "global.fetch = async (url, op) => { if (op.body) require('fs').writeFileSync('confirmado',op.body); return Response.json(" + JSON.stringify(entradas) + "); };");
  const corre = () => execFileSync(process.execPath,['--require','./simula.cjs','banco.cjs'],{cwd:dir, env:{...process.env,ULTRON_URL:'https://prueba.invalid',ULTRON_SITIO_TOKEN:'prueba'}});
  // sin confirmar todavía: si GitHub le avisa algo a Ultron (dónde va el banco), no confirma el envío del público
  const sinConfirmar = () => !fs.existsSync(recibo) || JSON.parse(fs.readFileSync(recibo,'utf8')).aplicados.nuevos.length === 0;
  corre(); assert.ok(sinConfirmar());
  fs.writeFileSync(banco,base); if (fs.existsSync(recibo)) fs.rmSync(recibo); corre(); assert.ok(sinConfirmar()); if (fs.existsSync(recibo)) fs.rmSync(recibo);
  corre(); const final = JSON.parse(fs.readFileSync(banco)); assert.equal(final.temas.length,1);
  assert.deepEqual(final.temas[0].fuentes.map(x=>x.id), ['1','2']);
  const ack = fs.readFileSync(recibo,'utf8');
  await w.bancoTemas(new Request('https://prueba.invalid/banco',{method:'POST',body:ack}),env,{});
  assert.equal(kv.has(primero.id),false);
});
test('el historial de resultados pagina registros antiguos y nuevos', async () => {
  const { kv, env, w } = worker();
  for (let i=0; i<27; i++) kv.set('resultado:'+String(i).padStart(2,'0'), JSON.stringify({red:'youtube',video:String(i),vistas:10,n:3,mediana:5,accion:'Gancho'}));
  const carga = async suffix => (await w.resultadosCanal(new Request('https://prueba.invalid/resultados-canal'+suffix),env,{})).json();
  const a=await carga(''), b=await carga('?cursor='+a.cursor);
  assert.equal(a.resultados.length,25); assert.equal(b.resultados.length,2); assert.equal(b.cursor,null);
  assert.equal(new Set([...a.resultados,...b.resultados].map(x=>x.id)).size,27);
});

test('la ficha genera una propuesta y conserva la edición hasta aceptarla', async () => {
  class Nodo {
    constructor(tag, clase, texto) { this.tag = tag; this.textContent = texto; this.children = []; this.dataset = {}; this.eventos = {}; }
    append(...hijos) { this.children.push(...hijos); }
    replaceChildren(...hijos) { this.children = hijos; }
    setAttribute() {}
    addEventListener(tipo, cb) { this.eventos[tipo] = cb; }
    click() { return this.eventos.click(); }
  }
  const panel = new Nodo('div'), memoria = new Map(), d = { chat:{}, ideas:{ temas:[{ n:12, tema:'La moneda' }] } };
  let responde, consultas = 0;
  Object.assign(ui, {
    el:(...args) => new Nodo(...args), $:() => panel, slug:s => s, window:{DATOS:d},
    localStorage:{getItem:k => memoria.get(k), setItem:(k,v) => memoria.set(k,v)},
    llamaUltron:() => { consultas++; return new Promise(ok => { responde=ok; }); }
  });
  ui.preparaGrabacion(d,'12');
  const campos = panel.children.filter(x=>x.tag==='label').map(x=>x.children[0]);
  assert.equal(campos.length,7); assert.equal(consultas,1);
  campos[0].value='Mi pregunta'; campos[0].eventos.input();
  const nueva=Object.fromEntries(['pregunta','apertura1','apertura2','toma1','toma2','toma3','verificar'].map(k=>[k,'Nueva '+k]));
  responde({respuesta:JSON.stringify(nueva)}); await new Promise(ok=>setImmediate(ok));
  assert.equal(campos[0].value,'Mi pregunta');
  const propuesta=panel.children.find(x=>x.tag==='div'); propuesta.children.at(-1).click();
  assert.equal(campos[0].value,'Nueva pregunta'); assert.equal(propuesta.hidden,true);
  panel.dataset={}; ui.preparaGrabacion(d,'12');
  assert.equal(consultas,1);
  assert.equal(panel.children.find(x=>x.tag==='label').children[0].value,'Nueva pregunta');
});

test('marcar una tarea la quita de Hoy e Inicio, incluso al reordenar o recargar', () => {
  class Nodo {
    constructor(tag, _, texto) { this.tag = tag; this.textContent = texto; this.children = []; }
    append(...hijos) { this.children.push(...hijos); }
    replaceChildren(...hijos) { this.children = hijos; }
    addEventListener(tipo, fn) { this[tipo] = fn; }
    setAttribute() {}
    focus() { this.conFoco = true; }
    querySelectorAll(tag) {
      return this.children.flatMap(h => h instanceof Nodo ? [...(h.tag === tag ? [h] : []), ...h.querySelectorAll(tag)] : []);
    }
  }
  const memoria = new Map([['ams-hoy-2026-11-28', '[2]']]);
  const j = { fecha:'2026-11-29', hoy:['A','B','C'], hoy_ids:['a','b','c'] };
  const inicia = () => {
    const nodos = Object.fromEntries(['u-tareas-avance','u-hoy-inicio','u-lista-hoy'].map(id => [id,new Nodo('div')]));
    const contexto = vm.createContext({
      ...entornoMemoria(), el:(...a) => new Nodo(...a), $:id => nodos[id],
      localStorage:{ get length() { return memoria.size; }, key:i => [...memoria.keys()][i], getItem:k => memoria.get(k) ?? null, setItem:(k,v) => memoria.set(k,v), removeItem:k => memoria.delete(k) }
    });
    vm.runInContext(memoriaUI, contexto);
    contexto.iniciaMemoriaProduccion();
    contexto.importaCasillasHoy({ dia:'2026-11-28', ids:['nuevo','a','b'] });
    contexto.pintaTareasHoy(j);
    return { lista:nodos['u-lista-hoy'], avance:nodos['u-tareas-avance'], inicio:nodos['u-hoy-inicio'] };
  };
  // En Inicio, la primera tarea pendiente (desde el 2-dic-2026 es una lista con casilla y botón): el texto de su primer <b>
  const primera = n => n.querySelectorAll('b')[0]?.textContent;
  const t = inicia(), casillas = () => t.lista.querySelectorAll('input');
  assert.equal(casillas().length,2); assert.equal(primera(t.inicio),'A');
  const cb = casillas()[0]; cb.checked = true; cb.change();
  assert.equal(casillas().length,1); assert.equal(primera(t.inicio),'C');
  assert.equal(t.avance.textContent,'1 pendiente'); assert.ok(casillas()[0].conFoco);
  j.hoy = ['C','A','B']; j.hoy_ids = ['c','a','b'];
  const recarga = inicia();
  assert.equal(primera(recarga.inicio),'C');
  const ultimo = recarga.lista.querySelectorAll('input')[0]; ultimo.checked = true; ultimo.change();
  assert.equal(recarga.inicio.hidden,true); assert.equal(recarga.avance.textContent,'0 pendientes');
  assert.equal(recarga.lista.querySelectorAll('input').length,0);
  recarga.lista.querySelectorAll('button')[0].click();
  assert.equal(primera(recarga.inicio),'C');
});

test('el generador recibe el JSON completo por tubería y conserva las marcas de la edición anterior', () => {
  const salida = execFileSync(process.execPath,[path.join(raiz,'ultron_dia.js'),'--probar'], {
    cwd:raiz, maxBuffer:8*1024*1024, env:{ ...process.env, ULTRON_URL:' ', ULTRON_SITIO_TOKEN:' ' }
  });
  const dia = JSON.parse(salida);
  assert.ok(Array.isArray(dia.hoy));
  const anterior = JSON.parse(fs.readFileSync(path.join(raiz,'ultron/dia.json'),'utf8'));
  if (anterior.casillas_anteriores !== undefined) assert.deepEqual(dia.casillas_anteriores, anterior.casillas_anteriores);
  else assert.equal(dia.casillas_anteriores.ids.length, anterior.hoy.length);
});

test('la memoria conserva la última edición de cada campo, confirma reintentos y pagina sin perder cambios', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const { MemoriaProduccion } = await import('../ultron-worker/src/produccion.js');
  const db = new DatabaseSync(':memory:');
  const storage = {
    sql: { exec: (q, ...args) => { const filas = db.prepare(q).all(...args); return { toArray: () => filas }; } },
    transactionSync: fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
  };
  const memoria = new MemoriaProduccion({storage});
  const orden = n => String(n).padStart(15,'0') + '-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const envia = (desde, cambios) => memoria.fetch(new Request('https://local/produccion', {method:'POST', body: JSON.stringify({desde,cambios})}));
  const cambia = (clave, valor, n) => ({clave, valor, orden:orden(n)});
  const original = cambia('ficha:12:pregunta','Borrador',10);
  const primera = await (await envia(0,[original])).json();
  const reintento = await (await envia(primera.desde,[original])).json();
  assert.equal(reintento.cambios.length,0);
  const edicion = cambia('ficha:12:pregunta','Versión editada',20);
  const fecha = cambia('fecha:12:grabacion','2026-11-29',11);
  await envia(primera.desde,[edicion,fecha]);
  const viejo = await (await envia(0,[original,cambia('ficha:12:pregunta','Importación vieja',1)])).json();
  assert.deepEqual(viejo.confirmados.map(c=>c.valor), ['Versión editada','Versión editada']);
  const invalida = await envia(0,[cambia('fecha:12:youtube','2026-02-31',30)]);
  assert.equal(invalida.status,400);
  assert.equal((await envia(0,[cambia('secreto','algo',2)])).status,400);
  await envia(0,[cambia('tarea:abc',true,12)]);
  await envia(0,[cambia('tarea:abc',false,13)]);
  await envia(0,[cambia('tarea:abc',true,12)]);
  for(let i=0;i<4;i++) await envia(0,Array.from({length:25},(_,j)=>cambia('tarea:test'+(25*i+j),true,30)));
  const a = await (await envia(0,[])).json(), b = await (await envia(a.desde,[])).json();
  assert.equal(a.mas,true); assert.equal(b.mas,false);
  const filas = new Map([...a.cambios,...b.cambios].map(c=>[c.clave,c.valor]));
  assert.equal(filas.size,103); assert.equal(filas.get('tarea:abc'),false);
  assert.equal(filas.get('fecha:12:grabacion'),fecha.valor); db.close();
});

test('el Worker exige la llave del tablero antes de consultar producción', async () => {
  const { w, env } = worker();
  const api = vm.runInContext('api',w);
  const r = await api.fetch(new Request('https://local/produccion', { method:'POST' }),{...env,SITIO_TOKEN:'local'});
  assert.equal(r.status,401);
});

test('dos dispositivos intercambian fichas, fechas y notas y conservan las ediciones sin conexión', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const { MemoriaProduccion } = await import('../ultron-worker/src/produccion.js');
  const db = new DatabaseSync(':memory:');
  const servicio = new MemoriaProduccion({storage:{ sql:{ exec:(q,...args) => {
    const filas = db.prepare(q).all(...args); return { toArray:() => filas };
  } }, transactionSync:fn => fn() }});
  const datos = { chat:{}, ideas:{temas:[{n:12,tema:'El reloj'}]} };
  function dispositivo(disco = new Map()) {
    const c = vm.createContext({...entornoMemoria(), window:{DATOS:datos}, VISTA:'inicio', $:()=>null,
      online:true, localStorage:{key:i=>[...disco.keys()][i], get length(){return disco.size},
        getItem:k=>disco.get(k)??null, setItem:(k,v)=>disco.set(k,v)},
      llamaUltron:async (_, ruta, cuerpo) => {
        assert.equal(ruta,'/produccion'); if (!c.online) throw Error('Sin red');
        return (await servicio.fetch(new Request('https://local/produccion',{method:'POST',body:JSON.stringify(cuerpo)}))).json();
      }
    });
    vm.runInContext(memoriaUI + '\nconst camposFicha = [["pregunta"],["apertura1"]];',c);
    c.iniciaMemoriaProduccion(); return c;
  }
  const disco = new Map([['ams-grabacion-12-el-reloj', JSON.stringify({pregunta:'Ficha anterior'})],
    ['ams-caida-vid1',JSON.stringify({texto:'Corte',desde:.1,hasta:.2})],['ams-tarea-hecha-abc','1']]);
  let a = dispositivo(disco);
  const b = dispositivo(), hoy = a.fechaProduccion();
  a.cambiaProduccion('fecha:12:grabacion',hoy);
  a.cambiaProduccion('fecha:12:youtube','2099-11-29');
  await a.sincronizaProduccion(); await b.sincronizaProduccion();
  assert.equal(b.valorProduccion('ficha:12:pregunta'),'Ficha anterior');
  assert.equal(b.valorProduccion('nota:vid1').texto,'Corte'); assert.ok(b.tareaHoyHecha('abc'));
  const [tarea] = b.pendientesHoy(null); assert.equal(tarea.numero,12); assert.equal(tarea.texto,'Grabar · El reloj');
  b.cambiaProduccion('tarea:'+tarea.id,true); await b.sincronizaProduccion(); await a.sincronizaProduccion();
  assert.equal(a.pendientesHoy(null).length,0);
  b.cambiaProduccion('tarea:'+tarea.id,false);
  a.online=false; a.cambiaProduccion('ficha:12:apertura1','Escrito sin red');
  await a.sincronizaProduccion();
  b.cambiaProduccion('ficha:12:pregunta','Pregunta nueva'); await b.sincronizaProduccion();
  a=dispositivo(disco); await a.sincronizaProduccion(); await b.sincronizaProduccion();
  assert.equal(a.pendientesHoy(null).length,1);
  assert.equal(b.valorProduccion('ficha:12:apertura1'),'Escrito sin red');
  assert.equal(a.valorProduccion('ficha:12:pregunta'),'Pregunta nueva');
  b.cambiaProduccion('fecha:12:youtube',''); await b.sincronizaProduccion(); await a.sincronizaProduccion();
  assert.equal(a.eventosProduccion(datos).length,1);
  assert.equal(a.fechaProduccion(new Date('2026-11-29T07:59:00Z')),'2026-11-28');
  db.close();
});

// ── Banco al instante (2-dic-2026): Ultron numera al agregar y GitHub respeta ese número ──
test('Ultron le da número al tema nuevo y GitHub lo guarda con ese número (y se puede escoger antes de que llegue)', async t => {
  const { kv, env, w } = worker();
  const pide = async cuerpo => (await w.bancoTemas(new Request('https://prueba.invalid/banco', { method: 'POST', body: JSON.stringify(cuerpo) }), env, {})).json();
  const a = await pide({ nuevo: { tema: 'La cafetera', de_donde: 'Rivales · Canal · abc123XYZ' }, desde: 27 });
  assert.equal(a.n, 28);
  assert.equal((await pide({ nuevo: { tema: 'la cafetera' }, desde: 27 })).n, 28);   // el mismo tema no gasta otro número
  assert.equal((await pide({ nuevo: { tema: 'El dron' }, desde: 20 })).n, 29);       // aunque el sitio vaya atrasado
  await pide({ n: 28, estado: 'escogido', tema: 'La cafetera' });
  const sinDesde = worker(); const r0 = await (await sinDesde.w.bancoTemas(new Request('https://prueba.invalid/banco', { method: 'POST', body: JSON.stringify({ nuevo: { tema: 'X' } }) }), sinDesde.env, {})).json();
  assert.equal(r0.n, null);   // sin saber dónde va el banco no inventa número
  // GitHub: el #29 ya lo usó un tema del público en otra corrida → el dron toma el siguiente libre; la cafetera conserva el #28
  const entradas = await (await w.bancoTemas({ method: 'GET' }, env, {})).json();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-banco-n-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'rivales'));
  fs.copyFileSync(path.join(raiz, 'banco_al_dia.js'), path.join(dir, 'banco.cjs'));
  const banco = path.join(dir, 'rivales/banco.json'), recibo = path.join(dir, 'confirmado');
  fs.writeFileSync(banco, JSON.stringify({ ultimo_n: 29, temas: [{ n: 27, tema: 'Antibióticos' }, { n: 29, tema: 'Las monedas' }], descartados: [] }));
  fs.writeFileSync(path.join(dir, 'simula.cjs'), "global.fetch = async (url, op) => { if (op.body) require('fs').writeFileSync('confirmado',op.body); return Response.json(" + JSON.stringify(entradas) + "); };");
  execFileSync(process.execPath, ['--require', './simula.cjs', 'banco.cjs'], { cwd: dir, env: { ...process.env, ULTRON_URL: 'https://prueba.invalid', ULTRON_SITIO_TOKEN: 'prueba' } });
  const final = JSON.parse(fs.readFileSync(banco));
  const de = tema => final.temas.find(x => x.tema === tema);
  assert.equal(de('La cafetera').n, 28); assert.equal(de('La cafetera').estado, 'escogido');
  assert.equal(de('El dron').n, 30); assert.equal(final.ultimo_n, 30);
  const ack = JSON.parse(fs.readFileSync(recibo, 'utf8'));
  assert.equal(ack.aplicados.ultimo_n, 30); assert.equal(ack.aplicados.nuevos.length, 2);
  await w.bancoTemas(new Request('https://prueba.invalid/banco', { method: 'POST', body: JSON.stringify(ack) }), env, {});
  const despues = JSON.parse(kv.get('banco:cambios'));
  assert.equal(despues.nuevos.length, 0); assert.equal(despues.ultimo_n, 30);
  assert.equal((await pide({ nuevo: { tema: 'La tostadora' }, desde: 0 })).n, 31);
});
test('lo publicado en el Video Hub pasa solo a «Hechos» del banco, aunque estuviera descartado', async t => {
  const { kv, env, w } = worker(); env.GITHUB_DISPARO = 'prueba';
  const ordenes = []; w.fetch = async url => { ordenes.push(url); return new Response(null, { status: 204 }); };
  assert.equal(await w.bancoPublicado(env, 35, 'La esquina'), true);
  await w.bancoPublicado(env, 27);
  await w.bancoPublicado(env, 12, 'El torniquete');     // ya estaba en hechos: no se repite
  await w.bancoPublicado(env, 50, 'La tarjeta suelta'); // sin tema en el banco: entra con el nombre de la tarjeta
  assert.equal(await w.bancoPublicado(env, 'x'), false);
  assert.equal(ordenes.length, 1);
  const entradas = await (await w.bancoTemas({ method: 'GET' }, env, {})).json();
  assert.equal(entradas.estados[35].estado, 'hecho');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-banco-hecho-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'rivales'));
  fs.copyFileSync(path.join(raiz, 'banco_al_dia.js'), path.join(dir, 'banco.cjs'));
  const banco = path.join(dir, 'rivales/banco.json'), recibo = path.join(dir, 'confirmado');
  fs.writeFileSync(banco, JSON.stringify({ ultimo_n: 40, temas: [{ n: 27, tema: 'Antibióticos' }, { n: 30, tema: 'Llaves' }],
    descartados: [{ n: 35, tema: 'La esquina', porque: 'x' }], hechos: [{ n: 12, tema: 'El torniquete', publicado: '1-dic-2026' }] }));
  fs.writeFileSync(path.join(dir, 'simula.cjs'), "global.fetch = async (url, op) => { if (op.body) require('fs').writeFileSync('confirmado',op.body); return Response.json(" + JSON.stringify(entradas) + "); };");
  execFileSync(process.execPath, ['--require', './simula.cjs', 'banco.cjs'], { cwd: dir, env: { ...process.env, ULTRON_URL: 'https://prueba.invalid', ULTRON_SITIO_TOKEN: 'prueba' } });
  const final = JSON.parse(fs.readFileSync(banco));
  assert.deepEqual(final.temas.map(x => x.n), [30]);
  assert.equal(final.descartados.length, 0);
  assert.deepEqual(final.hechos.map(h => h.n).sort((a, b) => a - b), [12, 27, 35, 50]);
  const h35 = final.hechos.find(h => h.n === 35);
  assert.equal(h35.tema, 'La esquina'); assert.match(h35.publicado, /^\d{1,2}-[a-z]{3}-\d{4}$/);
  assert.equal(final.hechos.find(h => h.n === 50).tema, 'La tarjeta suelta');
  const ack = JSON.parse(fs.readFileSync(recibo, 'utf8'));
  assert.equal(Object.keys(ack.aplicados.estados).length, 4);
  assert.equal(ack.aplicados.decisiones.filter(d => d.startsWith('Publicaste')).length, 3);
  await w.bancoTemas(new Request('https://prueba.invalid/banco', { method: 'POST', body: JSON.stringify(ack) }), env, {});
  assert.deepEqual(JSON.parse(kv.get('banco:cambios')).estados, {});
});
test('al agregar o escoger un tema, Ultron lanza la medición al momento (una orden cada 45 s como máximo)', async () => {
  const { kv, env, w } = worker(); env.GITHUB_DISPARO = 'prueba';
  const ordenes = []; w.fetch = async (url, op) => { ordenes.push(url); return new Response(null, { status: 204 }); };
  const pide = async cuerpo => (await w.bancoTemas(new Request('https://prueba.invalid/banco', { method: 'POST', body: JSON.stringify(cuerpo) }), env, {})).json();
  assert.equal((await pide({ nuevo: { tema: 'La cafetera' }, desde: 27 })).lanzada, true);
  assert.equal((await pide({ n: 28, estado: 'escogido', tema: 'La cafetera' })).lanzada, true);   // ya hay una en camino: no lanza otra
  assert.equal(ordenes.length, 1); assert.match(ordenes[0], /medir\.yml\/dispatches$/);
  kv.delete('disparo:banco');
  await pide({ aplicados: { estados: {}, nuevos: [], decisiones: [], ultimo_n: 28 } });   // lo que manda GitHub no lanza nada
  assert.equal(ordenes.length, 1);
});
