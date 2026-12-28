#!/usr/bin/env node
// El despertador del Video Hub: corre en la compu (arranca con Windows), cada minuto le dice a Ultron «sigo vivo» y, si hay
// un trabajo en la fila, lo toma y lo hace con su manejador (hub/trabajos.js). Un trabajo a la vez. Nunca publica.
//
//   node hub/despertador.js             corre para siempre (lo arranca la tarea «Atomic Despertador» al iniciar sesión)
//   node hub/despertador.js --ayudante  el ayudante de guiones: solo escribe guiones, al lado del despertador (aunque este
//                                       sea uno viejo que está renderizando). Ultron le deja los guiones mientras late.
//
// Bitácora: %LOCALAPPDATA%/AtomicHub/despertador.log (las últimas 2,000 líneas).
// Solo uno a la vez: un candado del sistema (tubería con nombre) que Windows suelta solo si el proceso muere.
// Si al terminar un trabajo Ultron no contesta, el resultado se guarda (también en disco) y se entrega en el siguiente latido.
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
const VERSION = 'despertador-7';   // 4: conoce los trabajos de la entrega (texto y miniaturas); 5: se pueden cancelar; 6: sube en la fila ligera el borrador ya armado; 7: regresa a la fila las miniaturas que no caben junto al render
const CADA_MS = 60000, MAX_LINEAS = 2000;
const CARPETA = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'AtomicHub');
const AYUDANTE = process.argv.includes('--ayudante');
const F_LOG = path.join(CARPETA, AYUDANTE ? 'ayudante.log' : 'despertador.log');

// Hace el trabajo y entrega su fin a Ultron. Si no se pudo entregar tras 3 intentos, lanza un error con .fin para reintentar.
async function ejecutaTrabajo(trabajo, manejadores, api, esperaMs = 3000, extra = {}) {
  let fin;
  const m = Object.hasOwn(manejadores, trabajo.tipo) ? manejadores[trabajo.tipo] : null;
  if (!m) fin = { estado: 'error', mensaje: 'No sé hacer este tipo de trabajo: ' + trabajo.tipo };
  else {
    try {
      const ayuda = { avance: (avance, mensaje) => api('/hub/avance', { id: trabajo.id, avance, mensaje }).catch(() => {}), pesado: extra.pesado || (() => null) };
      // Dentro de su registro: si lo cancelas, se detienen los programas que lanzó (hub/trabajos.js, cancelaTrabajo)
      const T = require('./trabajos.js');
      const r = await (T.enTrabajo ? T.enTrabajo(trabajo.id, () => m(trabajo, ayuda), ayuda) : m(trabajo, ayuda));
      if (r.estado === 'aplazar') {   // no cabe junto al render: regresa a la fila de Ultron y la fila ligera queda libre
        await api('/hub/aplazar', { id: trabajo.id, mensaje: String(r.mensaje || '').slice(0, 200) });
        extra.aplazado?.(); return;
      }
      fin = { estado: r.estado, mensaje: String(r.mensaje || '').slice(0, 500) };
      if (r.resultado) fin.resultado = r.resultado;
    } catch (e) { fin = { estado: 'error', mensaje: String(e.message || e).slice(0, 300) }; }
  }
  const cuerpo = { id: trabajo.id, ...fin };
  for (let intento = 1; ; intento++) {
    try { await api('/hub/fin', cuerpo); return; }
    catch (e) { if (intento >= 3) throw Object.assign(new Error('Ultron no recibió el resultado: ' + e.message), { fin: cuerpo }); await new Promise(r => setTimeout(r, esperaMs)); }
  }
}

// Un latido. Primero entrega un resultado pendiente; luego dice en qué trabaja (o qué resultado falta entregar) y, si llega
// un trabajo y no hay otro en curso, lo empieza sin esperar a que termine.
async function ciclo(estado, manejadores, api) {
  const anota = estado.anota || (() => {});
  if (estado.finPendiente) {
    try { await api('/hub/fin', estado.finPendiente); anota('entregado el resultado de ' + estado.finPendiente.id); estado.finPendiente = null; estado.guardaFin?.(null, 'pesado'); }
    catch { /* se reintenta en el siguiente latido */ }
  }
  if (estado.finLigero) {
    try { await api('/hub/fin', estado.finLigero); anota('entregado el resultado de ' + estado.finLigero.id); estado.finLigero = null; estado.guardaFin?.(null, 'ligero'); }
    catch { /* se reintenta en el siguiente latido */ }
  }
  try {
    // Dos filas: la pesada (render, corregir, subir: usan la tarjeta de video) y la ligera (guiones), una de cada una a la vez
    const enCurso = estado.corriendo ? estado.corriendo.id : estado.finPendiente ? estado.finPendiente.id : null;
    const ligero = estado.ligero ? estado.ligero.id : estado.finLigero ? estado.finLigero.id : null;
    // Miniaturas aplazadas: no se vuelven a pedir mientras siga el mismo render (o 10 min, si el Blender no es del hub)
    const ap = estado.aplazado;
    if (ap && (ap.por ? ap.por !== estado.corriendo?.id : Date.now() >= ap.hasta)) estado.aplazado = null;
    const sin = estado.aplazado ? { aplaza: true } : {};
    const r = await api('/hub/latido', estado.ayudante ? { version: VERSION, ayudante: true, ligero, ...sin } : { version: VERSION, trabajo: enCurso, ligero, ...sin });
    estado.ultimoError = null; estado.fallasSeguidas = 0;
    // Lo que cancelaste en el hub mientras corría: se detiene aquí (su fin llega a Ultron como cancelado)
    for (const id of (r && r.cancelar) || []) {
      if (id !== estado.corriendo?.id && id !== estado.ligero?.id) continue;
      if (!estado.yaCancelados) estado.yaCancelados = new Set();
      if (estado.yaCancelados.has(id)) continue;
      estado.yaCancelados.add(id);
      const n = (estado.cancela || require('./trabajos.js').cancelaTrabajo)(id);
      anota('cancela ' + id + ' (' + n + (n === 1 ? ' programa detenido)' : ' programas detenidos)'));
    }
    const empieza = (t, fila) => {
      anota('empieza ' + t.tipo + ' (tarjeta ' + t.n + ', ' + t.id + (fila === 'ligero' ? ', fila ligera' : '') + ')');
      return ejecutaTrabajo(t, manejadores, api, estado.esperaFin ?? 3000, {
        pesado: () => estado.corriendo?.id || null,
        aplazado: () => { estado.aplazado = { por: estado.corriendo?.id || null, hasta: Date.now() + 10 * 60000 }; anota('aplaza ' + t.id + ': espera a que acabe el render'); },
      })
        .then(() => anota('termina ' + t.id), e => {
          if (e.fin) {
            if (fila === 'ligero') estado.finLigero = e.fin; else estado.finPendiente = e.fin;
            estado.guardaFin?.(e.fin, fila);
            anota('sin entregar el resultado de ' + t.id + ': se reintenta en cada latido');
          } else anota('no se pudo terminar ' + t.id + ': ' + e.message);
        });
    };
    if (r && r.trabajo && !estado.ayudante && !estado.corriendo && !estado.finPendiente) {
      const t = r.trabajo; estado.corriendo = t;
      estado.promesa = empieza(t, 'pesado').finally(() => { estado.corriendo = null; });
    }
    if (r && r.ligero && !estado.ligero && !estado.finLigero) {
      const t = r.ligero; estado.ligero = t;
      estado.promesaLigero = empieza(t, 'ligero').finally(() => { estado.ligero = null; });
    }
  } catch (e) {
    estado.ultimoError = String(e.message || e); estado.fallasSeguidas = (estado.fallasSeguidas || 0) + 1;
    anota('sin Ultron: ' + estado.ultimoError);
  }
}

// Cinco latidos seguidos sin Ultron (y sin trabajo en curso): el proceso se sale y la tarea de Windows lo vuelve a abrir en
// menos de 5 minutos. Un proceso nuevo sí se conecta aunque este se haya quedado atorado (pasó el 29-nov tras un envío fallido).
const debeReiniciarse = estado => (estado.fallasSeguidas || 0) >= 5 && !estado.corriendo && !estado.ligero;

// El candado: una tubería con nombre. Si otro despertador ya la tiene, devuelve null. Windows la suelta si el proceso muere,
// y no depende de la carpeta AppData (que las apps aisladas ven distinta).
function tomaCandado(nombre = 'atomic-despertador') {
  return new Promise(ok => {
    const srv = net.createServer(c => c.end());
    srv.once('error', () => ok(null));
    srv.listen('\\\\.\\pipe\\' + nombre, () => ok(srv));
  });
}

// Los resultados que Ultron no recibió, uno por fila, en disco: si el proceso se reinicia, el nuevo los entrega
function guardaFines(carpeta, prefijo = '') {
  const archivo = fila => path.join(carpeta, prefijo + (fila === 'ligero' ? 'fin-pendiente-ligero.json' : 'fin-pendiente.json'));
  const lee = fila => { try { return JSON.parse(fs.readFileSync(archivo(fila), 'utf8')); } catch { return null; } };
  return { finPendiente: lee('pesado'), finLigero: lee('ligero'),
    guardaFin: (f, fila) => { try { if (f) fs.writeFileSync(archivo(fila), JSON.stringify(f)); else fs.unlinkSync(archivo(fila)); } catch {} } };
}

module.exports = { ejecutaTrabajo, ciclo, tomaCandado, debeReiniciarse, guardaFines, VERSION };

if (require.main === module) (async () => {
  fs.mkdirSync(CARPETA, { recursive: true });
  let escritas = 0;
  const anota = linea => {
    const l = new Date().toLocaleString('es-MX', { timeZone: 'America/Los_Angeles' }) + '  ' + linea;
    console.log(l);
    try {
      fs.appendFileSync(F_LOG, l + '\n');
      if (++escritas % 200 === 0) { const t = fs.readFileSync(F_LOG, 'utf8').split('\n'); if (t.length > MAX_LINEAS) fs.writeFileSync(F_LOG, t.slice(-MAX_LINEAS).join('\n')); }
    } catch {}
  };
  const candado = await tomaCandado(AYUDANTE ? 'atomic-despertador-ayudante' : undefined);
  if (!candado) { anota('ya hay un ' + (AYUDANTE ? 'ayudante' : 'despertador') + ' corriendo (proceso ' + process.pid + ' se sale)'); process.exit(0); }
  process.on('uncaughtException', e => { anota('se cayó: ' + (e.stack || e.message)); process.exit(1); });
  process.on('unhandledRejection', e => { anota('se cayó (promesa): ' + ((e && e.stack) || e)); process.exit(1); });
  const { ultronHub } = require('./hub.js');
  const { MANEJADORES } = require('./trabajos.js');
  const estado = { anota, ...guardaFines(CARPETA, AYUDANTE ? 'ayudante-' : ''), ...(AYUDANTE ? { ayudante: true } : {}) };
  for (const f of [estado.finPendiente, estado.finLigero]) if (f) anota('hay un resultado sin entregar de ' + f.id);
  anota('arranca ' + VERSION + (AYUDANTE ? ' como ayudante de guiones' : '') + ' (proceso ' + process.pid + ')');
  const vuelta = () => ciclo(estado, MANEJADORES, ultronHub).then(() => { if (debeReiniciarse(estado)) { anota('cinco latidos sin Ultron: me reinicio (la tarea de Windows me vuelve a abrir)'); process.exit(2); } });
  vuelta(); setInterval(vuelta, CADA_MS);
  // Lo que aprendió Ultron, escrito para Claude: al arrancar y cada 6 horas
  const aprende = () => require('./hub.js').escribeAprendizaje().then(r => anota('aprendizaje al día (' + (r.total || 0) + ' notas)')).catch(e => anota('sin aprendizaje: ' + e.message));
  if (!AYUDANTE) { aprende(); setInterval(aprende, 6 * 3600e3); }
})();
