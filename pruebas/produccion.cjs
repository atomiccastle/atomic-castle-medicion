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
const ui = vm.createContext({});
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
  vm.runInContext(jsWorker.replace(/^import HABILIDAD .*$/m, 'const HABILIDAD = "";').replace('export default {', 'const api = {'), w);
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
  corre(); assert.equal(fs.existsSync(recibo),false);
  fs.writeFileSync(banco,base); corre(); assert.equal(fs.existsSync(recibo),false);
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
      el:(...a) => new Nodo(...a), $:id => nodos[id], document:{ createTextNode:s => s },
      localStorage:{ getItem:k => memoria.get(k) ?? null, setItem:(k,v) => memoria.set(k,v), removeItem:k => memoria.delete(k) }
    });
    vm.runInContext(script.slice(script.indexOf('const PREFIJO_TAREA_HOY'), script.indexOf('addEventListener("storage", e =>',script.indexOf('const PREFIJO_TAREA_HOY'))), contexto);
    contexto.importaCasillasHoy({ dia:'2026-11-28', ids:['nuevo','a','b'] });
    contexto.pintaTareasHoy(j);
    return { lista:nodos['u-lista-hoy'], avance:nodos['u-tareas-avance'], inicio:nodos['u-hoy-inicio'] };
  };
  const t = inicia(), casillas = () => t.lista.querySelectorAll('input');
  assert.equal(casillas().length,2); assert.equal(t.inicio.children.at(-1),'A');
  const cb = casillas()[0]; cb.checked = true; cb.change();
  assert.equal(casillas().length,1); assert.equal(t.inicio.children.at(-1),'C');
  assert.equal(t.avance.textContent,'1 pendiente'); assert.ok(casillas()[0].conFoco);
  j.hoy = ['C','A','B']; j.hoy_ids = ['c','a','b'];
  const recarga = inicia();
  assert.equal(recarga.inicio.children.at(-1),'C');
  const ultimo = recarga.lista.querySelectorAll('input')[0]; ultimo.checked = true; ultimo.change();
  assert.equal(recarga.inicio.hidden,true); assert.equal(recarga.avance.textContent,'0 pendientes');
  assert.equal(recarga.lista.querySelectorAll('input').length,0);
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
