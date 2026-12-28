import { resumenNotas, resumenGuiones } from "./aprendizaje.js";
// La memoria del Video Hub (Durable Object con SQLite): la fila de trabajos para la compu, el latido del despertador y la
// lista de archivos que se subieron a R2. Las rutas /hub/... de index.js le mandan un JSON { accion, ... }.
//   crear    (página)        un trabajo nuevo para una tarjeta; no duplica uno pendiente o tomado del mismo tipo
//   latido   (despertador)   «sigo vivo»; si no está trabajando, le da el pendiente más viejo
//   avance   (despertador)   cuánto lleva
//   fin      (despertador)   terminó (hecho, error o pregunta) y devuelve el aviso para el celular
//   archivo  (subir)         anota un archivo subido y le da su versión
//   estado   (página)        el latido, los últimos trabajos y el último archivo de cada tarjeta y tipo

// Los trabajos que sabe hacer el despertador, con su nombre para los avisos
export const TIPOS_TRABAJO = { prueba: "Prueba del puente", subir_borrador: "El borrador", corregir_borrador: "La corrección con tus notas", render_final: "El render final", guardar_guion: "Guardar tu guion", escribir_guion: "Escribir tu guion",
  escribir_texto: "Tu texto", guardar_texto: "Guardar tu texto", hacer_miniaturas: "Tus miniaturas", corregir_miniaturas: "Corregir tu miniatura", generar_voz: "Tu voz", armar_escenas: "Tus escenas", cuadros_escenas: "Los cuadros de tus escenas", corregir_guion: "Corregir tu guion", audio_ingles: "Tu audio en inglés" };
// La entrega del video (miniaturas y texto): van en la fila ligera, antes que los guiones, para estar listas al acabar el render
export const ENTREGA = new Set(["escribir_texto", "guardar_texto", "hacer_miniaturas", "corregir_miniaturas"]);
// La fila ligera: trabajos que no usan la tarjeta de video y corren al mismo tiempo que un render (las miniaturas usan el procesador)
export const LIGEROS = new Set(["escribir_guion", "guardar_guion", "generar_voz", "armar_escenas", "corregir_guion", "audio_ingles", ...ENTREGA]);
// 11-dic-2026: subir un borrador que ya está armado (render/borrador.mp4, datos.listo) no usa la tarjeta de video: va en la fila
// ligera del despertador (nunca del ayudante, que no tiene la carpeta del video). Antes esperaba detrás de 3 h de armar escenas.
export const esSubidaLista = t => { if (!t || t.tipo !== "subir_borrador") return false; try { return (typeof t.datos === "string" ? JSON.parse(t.datos) : t.datos)?.listo === true; } catch { return false; } };
const SQL_LISTA = "(tipo = 'subir_borrador' AND COALESCE(json_extract(datos, '$.listo'), 0) = 1)";
// 18-dic-2026: un render final tarda de 2 a 4 horas y ocupa la fila pesada. Si se pide «para la noche» (datos.noche), solo se toma de
// 10 p.m. a 6 a.m. (hora del Pacífico) y después de lo demás de la fila; una vez que empieza, sigue aunque amanezca.
// «Empezar ahora» lo pide sin esa marca y va como siempre.
export const esDeNoche = ms => { const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", hourCycle: "h23" }).format(new Date(ms))); return h >= 22 || h < 6; };
const esNoche = t => { if (!t || t.tipo !== "render_final") return false; try { return (typeof t.datos === "string" ? JSON.parse(t.datos) : t.datos)?.noche === true; } catch { return false; } };
const SQL_NOCHE = "(tipo = 'render_final' AND COALESCE(json_extract(datos, '$.noche'), 0) = 1)";
// El texto de cada red (texto.json en la carpeta del video) y las opciones de miniatura
export const CAMPOS_TEXTO = ["youtube.titulo", "youtube.descripcion", "meta.texto", "tiktok.texto"];
const OPCIONES = ["A", "B", "C"];
const campoDe = (t, c) => { const [a, b] = c.split("."); return t?.[a]?.[b]; };
// La primera etapa de la entrega que falta aprobar (a donde pasa la tarjeta cuando acaba el render)
export function siguienteEtapa(e) {
  if (!e?.aprobado?.miniatura) return "miniatura";
  if (!e.aprobado.texto) return "texto";
  return "publicar";
}
// Lo que falta para poder publicar (vacío: se puede)
export function listaParaPublicar(e, hayFinal) {
  const faltan = [];
  if (!hayFinal) faltan.push("el video final");
  if (!e?.aprobado?.miniatura) faltan.push("la miniatura");
  if (!e?.aprobado?.texto) faltan.push("el texto");
  if (!e?.texto?.srt) faltan.push("los subtítulos");
  return faltan;
}
export const TIPOS_ARCHIVO = ["borrador", "audio", "foto", "miniatura", "datos", "tira", "final", "escenas", "cuadros", "audio_en"];
// Las notas del borrador (como las de la vista previa): para qué es cada una
export const PARA = ["Animación", "Guion", "Texto en pantalla", "Imagen", "Audio"];
const ESTADOS_NOTA = ["pendiente", "hecha", "reabierta", "borrada"];
const zonaValida = z => z === null || (z && [z.x, z.y, z.w, z.h].every(v => typeof v === "number" && v >= 0 && v <= 1) && z.x + z.w <= 1.0001 && z.y + z.h <= 1.0001 && z.w > 0 && z.h > 0);
// Empieza con «n» como las de la vista previa (vista-previa/server.js solo guarda ids /^n[a-z0-9]+$/); la «h» dice que viene del hub
const idNota = () => "nh" + [...crypto.getRandomValues(new Uint8Array(10))].map(b => "0123456789abcdefghijklmnopqrstuvwxyz"[b % 36]).join("");
const notaDe = r => r && { id: r.id, n: r.n, version: r.version, t: r.t, frame: r.frame, para: r.para, texto: r.texto, zona: leeJSON(r.zona), foto: r.foto, estado: r.estado, respuesta: r.respuesta, creado: r.creado, actualizado: r.actualizado };
const INTERRUMPIDO = "Se interrumpió: la compu se reinició o el despertador se cerró.";
const CANCELADO = "Lo cancelaste.";
const FINES = { hecho: "terminó", error: "tuvo un problema", pregunta: "Claude te pregunta algo", interrumpido: "se interrumpió" };

const json = (obj, status = 200) => Response.json(obj, { status });
const esN = n => Number.isSafeInteger(n) && n >= 0 && n < 1e7;
const texto = (v, max) => typeof v === "string" && v.length <= max;
const cabeEnJSON = (v, max) => v === undefined || (v && typeof v === "object" && !Array.isArray(v) && JSON.stringify(v).length <= max);
const leeJSON = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
// El aviso al celular de cómo terminó un trabajo (lleva a su tarjeta)
const avisoDe = (t, estado, mensaje) => { const nombre = leeJSON(t.datos)?.nombre;
  return { titulo: (nombre ? nombre + ": " : "") + TIPOS_TRABAJO[t.tipo] + " " + FINES[estado], cuerpo: mensaje, url: "./#hub/" + t.n, clave: "hub:" + t.id + ":" + estado }; };
const edicionDe = r => r && { id: r.id, n: r.n, version: r.version, frase: r.frase, antes: r.antes, despues: r.despues, quien: r.quien, creado: r.creado, aplicada: !!r.aplicada };
const trabajoDe = r => r && { id: r.id, n: r.n, tipo: r.tipo, estado: r.estado, datos: leeJSON(r.datos), creado: r.creado, tomado: r.tomado, terminado: r.terminado, avance: r.avance, mensaje: r.mensaje, resultado: leeJSON(r.resultado) };

export class MemoriaHub {
  constructor(ctx, env) {
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.env = env;
    this.sql.exec("CREATE TABLE IF NOT EXISTS trabajos (id TEXT PRIMARY KEY, n INTEGER NOT NULL, tipo TEXT NOT NULL, estado TEXT NOT NULL, datos TEXT, creado INTEGER NOT NULL, tomado INTEGER, terminado INTEGER, avance REAL, mensaje TEXT, resultado TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS latido (id INTEGER PRIMARY KEY, cuando INTEGER NOT NULL, version TEXT, trabajo TEXT)");
    try { this.sql.exec("ALTER TABLE latido ADD COLUMN ligero TEXT"); } catch { /* ya la tiene */ }   // el trabajo de la fila ligera
    this.sql.exec("CREATE TABLE IF NOT EXISTS notas (id TEXT PRIMARY KEY, n INTEGER NOT NULL, version INTEGER NOT NULL, t REAL NOT NULL, frame INTEGER NOT NULL, para TEXT NOT NULL, texto TEXT NOT NULL, zona TEXT, foto TEXT, estado TEXT NOT NULL, respuesta TEXT, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS archivos (clave TEXT PRIMARY KEY, n INTEGER NOT NULL, tipo TEXT NOT NULL, version INTEGER NOT NULL, bytes INTEGER NOT NULL, creado INTEGER NOT NULL)");
    // Sin este índice, cada /hub/estado recorría toda la lista por cada archivo (unas 370,000 filas; 28-dic-2026 el hub se cayó por eso)
    this.sql.exec("CREATE INDEX IF NOT EXISTS archivos_ultimo ON archivos (n, tipo, version)");
    // El guion: cada versión que sube la compu (partida en frases), tus ediciones por frase y tus notas para Claude
    this.sql.exec("CREATE TABLE IF NOT EXISTS guiones (n INTEGER NOT NULL, version INTEGER NOT NULL, huella TEXT NOT NULL, archivo TEXT NOT NULL, datos TEXT NOT NULL, creado INTEGER NOT NULL, PRIMARY KEY (n, version))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS guion_ediciones (id TEXT PRIMARY KEY, n INTEGER NOT NULL, version INTEGER NOT NULL, frase TEXT NOT NULL, antes TEXT NOT NULL, despues TEXT NOT NULL, quien TEXT NOT NULL, creado INTEGER NOT NULL, aplicada INTEGER NOT NULL DEFAULT 0)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS guion_notas (id TEXT PRIMARY KEY, n INTEGER NOT NULL, version INTEGER NOT NULL, frase TEXT NOT NULL, texto TEXT NOT NULL, estado TEXT NOT NULL, creado INTEGER NOT NULL)");
    // Lo que opina Ultron de cada versión y sus sugerencias (también las reglas que aceptaste o quitaste: de ahí aprende)
    this.sql.exec("CREATE TABLE IF NOT EXISTS guion_opiniones (n INTEGER NOT NULL, version INTEGER NOT NULL, datos TEXT NOT NULL, creado INTEGER NOT NULL, PRIMARY KEY (n, version))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS kv (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, creado INTEGER NOT NULL)");   // el corpus de guiones
    this.sql.exec("CREATE TABLE IF NOT EXISTS guion_sugerencias (id TEXT PRIMARY KEY, n INTEGER NOT NULL, version INTEGER NOT NULL, frase TEXT NOT NULL, tipo TEXT NOT NULL, regla TEXT, texto TEXT NOT NULL, propuesta TEXT, estado TEXT NOT NULL, creado INTEGER NOT NULL)");
    // La entrega de cada tarjeta: texto (con tus ediciones), miniaturas, lo que aprobaste, el pedido de publicar y los enlaces
    this.sql.exec("CREATE TABLE IF NOT EXISTS entregas (n INTEGER PRIMARY KEY, datos TEXT NOT NULL, creado INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS entrega_notas (id TEXT PRIMARY KEY, n INTEGER NOT NULL, opcion TEXT NOT NULL, texto TEXT NOT NULL, estado TEXT NOT NULL, respuesta TEXT, creado INTEGER NOT NULL)");
  }
  uno(q, ...args) { return this.sql.exec(q, ...args).toArray()[0] || null; }
  entregaDe(n) {
    const e = leeJSON(this.uno("SELECT datos FROM entregas WHERE n = ?", n)?.datos) || {};
    return { ediciones: [], aprobado: {}, ...e };
  }
  porCancelar() { return this.sql.exec("SELECT id FROM trabajos WHERE estado = 'cancelando'").toArray().map(r => r.id); }
  guardaEntrega(n, e) { this.sql.exec("INSERT OR REPLACE INTO entregas (n, datos, creado) VALUES (?, ?, ?)", n, JSON.stringify(e), Date.now()); }
  // Las acciones de la entrega (todas en una transacción); devuelve la respuesta o lanza { status, error }
  entrega(b, ahora) {
    const mal = (error, status = 400, extra) => { throw Object.assign(new Error(error), { status, extra }); };
    if (!esN(b.n)) mal("Tarjeta inválida");
    const e = this.entregaDe(b.n);
    const pendientes = () => e.ediciones.filter(x => !x.aplicada);
    switch (b.accion) {
      case "entrega":
        return { entrega: e, notas: this.sql.exec("SELECT * FROM entrega_notas WHERE n = ? AND estado != 'borrada' ORDER BY creado, rowid", b.n).toArray() };
      case "entrega_texto": {   // la compu sube el texto (texto.json) con su huella y el .srt; «ids»: las ediciones que ya escribió
        const d = b.datos, s = b.srt;
        if (typeof b.huella !== "string" || !/^[0-9a-f]{12}$/.test(b.huella) || !d || typeof d !== "object" || !CAMPOS_TEXTO.every(c => texto(campoDe(d, c), 5000)) || JSON.stringify(d).length > 24000) mal("Texto inválido");
        if (!(s === null || s === undefined || (s && texto(s.archivo, 200) && Number.isSafeInteger(s.lineas) && s.lineas >= 0))) mal("Subtítulos inválidos");
        if (!(b.ids === undefined || (Array.isArray(b.ids) && b.ids.length <= 20 && b.ids.every(x => texto(x, 60))))) mal("Lista inválida");
        const version = (e.texto?.version || 0) + 1;
        // Las opciones de título que escribió Claude (hasta 8, de 100 letras como máximo), para escoger en el hub (6-dic-2026)
        const titulos = Array.isArray(d.titulos) ? [...new Set(d.titulos.filter(x => texto(x, 100)).map(x => x.trim()).filter(Boolean))].slice(0, 8) : [];
        e.texto = { version, huella: b.huella, datos: { youtube: { titulo: d.youtube.titulo, descripcion: d.youtube.descripcion }, meta: { texto: d.meta.texto }, tiktok: { texto: d.tiktok.texto }, ...(titulos.length ? { titulos } : {}) }, srt: s || null, creado: ahora };
        const ids = new Set(b.ids || []);
        for (const x of e.ediciones) if (ids.has(x.id)) x.aplicada = true;
        // Un texto nuevo hay que volver a aprobarlo, salvo que venga de «Texto listo» (guardar_texto lo manda con aprobar)
        if (b.aprobar === true && !pendientes().length) e.aprobado.texto = { version }; else delete e.aprobado.texto;
        this.guardaEntrega(b.n, e);
        return { ok: true, version };
      }
      case "entrega_editar": {   // una edición sin aplicar por campo: la nueva reemplaza a la anterior
        if (!CAMPOS_TEXTO.includes(b.campo) || !texto(b.despues, 5000)) mal("Edición inválida (hasta 5,000 letras)");
        if (!e.texto) mal("Esta tarjeta todavía no tiene texto", 404);
        e.ediciones = e.ediciones.filter(x => x.aplicada || x.campo !== b.campo);
        const ed = { id: crypto.randomUUID(), campo: b.campo, antes: campoDe(e.texto.datos, b.campo), despues: b.despues, aplicada: false, creado: ahora };
        e.ediciones.push(ed);
        delete e.aprobado.texto;
        this.guardaEntrega(b.n, e);
        return { edicion: ed };
      }
      case "entrega_deshacer": {
        if (!texto(b.id, 60)) mal("Edición inválida");
        e.ediciones = e.ediciones.filter(x => x.aplicada || x.id !== b.id);
        this.guardaEntrega(b.n, e);
        return { ok: true };
      }
      case "entrega_miniaturas": {   // la compu sube las opciones que hizo o rehízo; las demás quedan igual
        const ops = b.opciones;
        if (!Array.isArray(ops) || !ops.length || ops.length > 3 || !ops.every(o => o && OPCIONES.includes(o.id) && texto(o.nombre, 80) && texto(o.es, 200) && texto(o.en, 200) && (o.calif === null || o.calif === undefined || cabeEnJSON(o.calif, 3000)) && [o.huella, o.huellaEn].every(h => h === undefined || h === null || (typeof h === "string" && /^[0-9a-f]{16}$/.test(h))))
          || new Set(ops.map(o => o.id)).size !== ops.length) mal("Miniaturas inválidas (A, B o C, cada una en español y en inglés)");
        const antes = new Map((e.miniaturas?.opciones || []).map(o => [o.id, o]));
        for (const o of ops) {
          antes.set(o.id, { id: o.id, nombre: o.nombre, es: o.es, en: o.en, calif: o.calif ?? null, huella: o.huella ?? null, huellaEn: o.huellaEn ?? null, version: (antes.get(o.id)?.version || 0) + 1, creado: ahora });
          if (e.aprobado.miniatura?.opcion === o.id) delete e.aprobado.miniatura;   // la rehízo: hay que volver a escogerla
        }
        e.miniaturas = { opciones: OPCIONES.filter(id => antes.has(id)).map(id => antes.get(id)) };
        this.guardaEntrega(b.n, e);
        return { ok: true, opciones: e.miniaturas.opciones };
      }
      case "entrega_aprobar": {
        if (b.que === "miniatura") {
          if (!(e.miniaturas?.opciones || []).some(o => o.id === b.opcion) || !["es", "en"].includes(b.idioma)) mal("Esa miniatura no existe");
          e.aprobado.miniatura = { opcion: b.opcion, idioma: b.idioma };
        } else if (b.que === "texto") {
          if (!e.texto) mal("Esta tarjeta todavía no tiene texto");
          if (pendientes().length) mal("Tienes cambios sin guardar: «Texto listo» los guarda primero en tu compu", 409);
          e.aprobado.texto = { version: e.texto.version };
        } else mal("No sé qué aprobar");
        this.guardaEntrega(b.n, e);
        return { ok: true, aprobado: e.aprobado, siguiente: siguienteEtapa(e) };
      }
      case "entrega_nota": {
        if (!(e.miniaturas?.opciones || []).some(o => o.id === b.opcion)) mal("Esa miniatura no existe");
        if (!texto(b.texto, 800) || !b.texto.trim()) mal("La nota necesita texto (hasta 800 letras)");
        const id = idNota();
        this.sql.exec("INSERT INTO entrega_notas (id, n, opcion, texto, estado, creado) VALUES (?, ?, ?, ?, 'pendiente', ?)", id, b.n, b.opcion, b.texto.trim(), ahora);
        return { nota: this.uno("SELECT * FROM entrega_notas WHERE id = ?", id) };
      }
      case "entrega_nota_estado": {
        if (!texto(b.id, 40) || !["pendiente", "hecha", "borrada"].includes(b.estado)) mal("Estado inválido");
        this.sql.exec("UPDATE entrega_notas SET estado = ? WHERE id = ? AND n = ?", b.estado, b.id, b.n);
        return { ok: true };
      }
      case "entrega_notas_hechas": {
        if (!Array.isArray(b.hechas) || b.hechas.length > 50 || !b.hechas.every(h => h && texto(h.id, 40) && (h.respuesta === undefined || texto(h.respuesta, 300)))) mal("Lista inválida");
        for (const h of b.hechas) this.sql.exec("UPDATE entrega_notas SET estado = 'hecha', respuesta = ? WHERE id = ? AND n = ? AND estado = 'pendiente'", h.respuesta ?? null, h.id, b.n);
        return { ok: true };
      }
      case "entrega_publicar": {   // la página pide publicar: Claude lo hace solo con tu «sí» en el chat
        if (!texto(b.nombre, 120) || !b.nombre.trim() || !["ahora", "programar"].includes(b.cuando) || !cabeEnJSON(b.fechas || {}, 600) || typeof b.hayFinal !== "boolean") mal("Pedido inválido");
        const faltan = listaParaPublicar(e, b.hayFinal);
        if (faltan.length) mal("Todavía falta: " + faltan.join(", "), 409, { faltan });
        e.publicar = { cuando: b.cuando, fechas: b.fechas || {}, pedido: ahora };
        this.guardaEntrega(b.n, e);
        return { ok: true, publicar: e.publicar, aviso: { titulo: b.nombre + " está lista para publicar", cuerpo: "Confírmalo en Claude: abre la conversación Video Hub y escribe «publica " + b.nombre + "».", url: "./#hub/" + b.n, clave: "hub:publicar:" + b.n + ":" + ahora } };
      }
      case "entrega_publicado": {
        if (!Array.isArray(b.enlaces) || !b.enlaces.length || b.enlaces.length > 6 || !b.enlaces.every(u => texto(u, 300) && /^https:\/\/[^\s]+$/.test(u))) mal("Enlaces inválidos (https://…)");
        e.publicado = { enlaces: b.enlaces, cuando: ahora };
        this.guardaEntrega(b.n, e);
        return { ok: true };
      }
    }
    mal("Acción desconocida");
  }
  async fetch(req) {
    const b = await req.json().catch(() => null);
    if (!b || typeof b.accion !== "string") return json({ error: "Falta la acción" }, 400);
    const ahora = Date.now();
    if (b.accion === "entrega" || b.accion.startsWith("entrega_")) {
      try { return json(this.storage.transactionSync(() => this.entrega(b, ahora))); }
      catch (e) { if (e.status) return json({ error: e.message, ...(e.extra || {}) }, e.status); throw e; }
    }
    switch (b.accion) {
      case "crear": {
        if (!esN(b.n) || !Object.hasOwn(TIPOS_TRABAJO, b.tipo) || !cabeEnJSON(b.datos, 2000)) return json({ error: "Trabajo inválido" }, 400);
        return json(this.storage.transactionSync(() => {
          const ya = this.uno("SELECT * FROM trabajos WHERE n = ? AND tipo = ? AND estado IN ('pendiente', 'tomado') ORDER BY creado LIMIT 1", b.n, b.tipo);
          // el borrador que esperaba en la fila pesada y ya quedó armado: pasa a la ligera sin perder su lugar
          if (ya && ya.estado === "pendiente" && esSubidaLista(b) && !esSubidaLista(ya)) {
            this.sql.exec("UPDATE trabajos SET datos = ? WHERE id = ?", JSON.stringify({ ...(ya.datos ? JSON.parse(ya.datos) : {}), ...b.datos }), ya.id);
            return { trabajo: trabajoDe(this.uno("SELECT * FROM trabajos WHERE id = ?", ya.id)) };
          }
          // el render que esperaba la noche y ahora se pide «Empezar ahora»: deja de esperar
          if (ya && ya.estado === "pendiente" && esNoche(ya) && !esNoche(b)) {
            this.sql.exec("UPDATE trabajos SET datos = ? WHERE id = ?", JSON.stringify({ ...JSON.parse(ya.datos), ...b.datos, noche: false }), ya.id);
            return { trabajo: trabajoDe(this.uno("SELECT * FROM trabajos WHERE id = ?", ya.id)) };
          }
          if (ya) return { trabajo: trabajoDe(ya) };
          const id = crypto.randomUUID();
          this.sql.exec("INSERT INTO trabajos (id, n, tipo, estado, datos, creado, avance) VALUES (?, ?, ?, 'pendiente', ?, ?, 0)", id, b.n, b.tipo, b.datos ? JSON.stringify(b.datos) : null, ahora);
          return { trabajo: trabajoDe(this.uno("SELECT * FROM trabajos WHERE id = ?", id)) };
        }));
      }
      case "latido": {
        // Tres que pueden latir: el despertador de antes (sin «ligero»: un trabajo a la vez), el nuevo (con «ligero»: dos filas,
        // la pesada usa la tarjeta de video y la ligera escribe guiones) y el ayudante («ayudante»: solo guiones, al lado de
        // cualquiera de los dos; su latido va en el renglón 2). Mientras el ayudante late, los guiones son suyos: el despertador
        // ni los toma ni los corta.
        const esAyudante = b.ayudante === true;
        if (!texto(b.version, 40) || !(esAyudante ? b.trabajo === undefined : (b.trabajo === null || texto(b.trabajo, 60))) || !(b.ligero === undefined || b.ligero === null || texto(b.ligero, 60))) return json({ error: "Latido inválido" }, 400);
        if (!(b.aplaza === undefined || typeof b.aplaza === "boolean")) return json({ error: "Latido inválido" }, 400);
        const vivo = l => !!l && ahora - l.cuando < 5 * 60000;
        const esLigero = t => LIGEROS.has(t.tipo), lista = [...LIGEROS].map(x => "'" + x + "'").join(", "), entrega = [...ENTREGA].map(x => "'" + x + "'").join(", ");
        // Los trabajos de la entrega solo los toma quien ya los conoce (despertador-4 o más): uno que arrancó antes los terminaría en error
        const numVersion = Number((String(b.version).match(/despertador-(\d+)/) || [])[1]) || 0, sabeEntrega = numVersion >= 4;
        // La subida de un borrador ya armado va en la fila ligera solo con el despertador-6 o más (el de antes la renderizaría si faltara el video)
        const sabeLista = !esAyudante && numVersion >= 6, L = "tipo IN (" + lista + ")", LS = sabeLista ? "(" + L + " OR " + SQL_LISTA + ")" : L;
        const toma = cual => {   // 'ligero', 'pesado', 'lista' (solo subidas listas) o 'cualquiera': el pendiente más viejo de esa fila, ya tomado
          if (cual === "lista" && !sabeLista) return null;
          const filtro = ({ cualquiera: "", ligero: " AND " + LS, lista: " AND " + SQL_LISTA, pesado: " AND NOT " + LS })[cual] + (sabeEntrega ? "" : " AND tipo NOT IN (" + entrega + ")") + (esDeNoche(ahora) ? "" : " AND NOT " + SQL_NOCHE)
            + (b.aplaza ? " AND tipo <> 'hacer_miniaturas'" : "");   // 23-dic-2026: no caben junto al render que corre; las demás de la fila sí salen
          const sig = this.uno("SELECT * FROM trabajos WHERE estado = 'pendiente'" + filtro + " ORDER BY CASE WHEN tipo IN (" + entrega + ") THEN 0 WHEN " + SQL_NOCHE + " THEN 2 ELSE 1 END, creado, rowid LIMIT 1");
          if (!sig) return null;
          this.sql.exec("UPDATE trabajos SET estado = 'tomado', tomado = ? WHERE id = ?", ahora, sig.id);
          return trabajoDe(this.uno("SELECT * FROM trabajos WHERE id = ?", sig.id));
        };
        const corta = queda => {   // lo «tomado» que ya no va a terminar (y se avisa al celular)
          const cortados = this.sql.exec("SELECT * FROM trabajos WHERE estado = 'tomado'").toArray().filter(t => !queda(t));
          for (const t of cortados) this.sql.exec("UPDATE trabajos SET estado = 'error', mensaje = ?, terminado = ? WHERE id = ?", INTERRUMPIDO, ahora, t.id);
          return cortados.map(t => avisoDe(t, "interrumpido", INTERRUMPIDO));
        };
        if (esAyudante) return json(this.storage.transactionSync(() => {
          const principal = this.uno("SELECT * FROM latido WHERE id = 1"), suyo = vivo(principal) ? principal.ligero : null;
          this.sql.exec("INSERT OR REPLACE INTO latido (id, cuando, version, trabajo, ligero) VALUES (2, ?, ?, NULL, ?)", ahora, b.version, b.ligero);
          const avisos = corta(t => !esLigero(t) || t.id === b.ligero || t.id === suyo);
          const ligero = b.ligero ? null : toma("ligero");
          if (ligero) this.sql.exec("UPDATE latido SET ligero = ? WHERE id = 2", ligero.id);
          return { trabajo: null, ligero, avisos, cancelar: this.porCancelar() };
        }));
        const ayudante = vivo(this.uno("SELECT * FROM latido WHERE id = 2"));
        if (b.ligero !== undefined) return json(this.storage.transactionSync(() => {
          this.sql.exec("INSERT OR REPLACE INTO latido (id, cuando, version, trabajo, ligero) VALUES (1, ?, ?, ?, ?)", ahora, b.version, b.trabajo, b.ligero);
          const enCurso = new Set([b.trabajo, b.ligero].filter(Boolean));
          const avisos = corta(t => enCurso.has(t.id) || (ayudante && esLigero(t)));
          // con el ayudante vivo, los guiones son suyos, pero las subidas listas siguen siendo del despertador
          const trabajo = b.trabajo ? null : toma("pesado"), ligero = b.ligero ? null : toma(ayudante ? "lista" : "ligero");
          this.sql.exec("UPDATE latido SET trabajo = ?, ligero = ? WHERE id = 1", b.trabajo || trabajo?.id || null, b.ligero || ligero?.id || null);
          return { trabajo, ligero, avisos, cancelar: this.porCancelar() };
        }));
        return json(this.storage.transactionSync(() => {
          this.sql.exec("INSERT OR REPLACE INTO latido (id, cuando, version, trabajo, ligero) VALUES (1, ?, ?, ?, NULL)", ahora, b.version, b.trabajo);
          if (b.trabajo) return { trabajo: null, avisos: [], cancelar: this.porCancelar() };
          const avisos = corta(t => ayudante && esLigero(t));
          const sig = toma(ayudante ? "pesado" : "cualquiera");
          if (sig) this.sql.exec("UPDATE latido SET trabajo = ? WHERE id = 1", sig.id);
          return { trabajo: sig, avisos, cancelar: this.porCancelar() };
        }));
      }
      case "cancelar": {
        // Lo pide la página (botón «Cancelar», con doble confirmación). En fila: cancelado al instante. Corriendo: «cancelando»
        // hasta que la compu lo detiene (se lo dice el siguiente latido) y manda su fin, que lo deja cancelado.
        if (!texto(b.id, 60)) return json({ error: "Trabajo inválido" }, 400);
        const t = this.uno("SELECT * FROM trabajos WHERE id = ?", b.id);
        if (!t) return json({ error: "No existe ese trabajo" }, 404);
        if (t.estado === "pendiente") this.sql.exec("UPDATE trabajos SET estado = 'cancelado', mensaje = ?, terminado = ? WHERE id = ?", CANCELADO, ahora, b.id);
        else if (t.estado === "tomado") this.sql.exec("UPDATE trabajos SET estado = 'cancelando', mensaje = ? WHERE id = ?", "Cancelando: tu compu lo detiene en menos de un minuto.", b.id);
        else return json({ error: "Ese trabajo ya terminó" }, 409);
        return json({ trabajo: trabajoDe(this.uno("SELECT * FROM trabajos WHERE id = ?", b.id)) });
      }
      case "aplazar": {   // la compu no pudo empezarlo ahora: regresa a la fila con su lugar (creado), sin aviso al celular
        if (!texto(b.id, 60) || !(b.mensaje === undefined || texto(b.mensaje, 200))) return json({ error: "Trabajo inválido" }, 400);
        const t = this.uno("SELECT * FROM trabajos WHERE id = ? AND estado IN ('tomado', 'cancelando')", b.id);
        if (!t) return json({ error: "Ese trabajo no está corriendo" }, 404);
        this.storage.transactionSync(() => {
          if (t.estado === "cancelando") this.sql.exec("UPDATE trabajos SET estado = 'cancelado', mensaje = ?, terminado = ? WHERE id = ?", CANCELADO, ahora, b.id);
          else this.sql.exec("UPDATE trabajos SET estado = 'pendiente', tomado = NULL, avance = 0, mensaje = ? WHERE id = ?", b.mensaje ?? null, b.id);
          this.sql.exec("UPDATE latido SET trabajo = NULL WHERE id = 1 AND trabajo = ?", b.id);
          this.sql.exec("UPDATE latido SET ligero = NULL WHERE id IN (1, 2) AND ligero = ?", b.id);
        });
        return json({ ok: true });
      }
      case "avance": {
        if (!texto(b.id, 60) || typeof b.avance !== "number" || !(b.avance >= 0 && b.avance <= 1) || !(b.mensaje === undefined || texto(b.mensaje, 200))) return json({ error: "Avance inválido" }, 400);
        const t = this.uno("SELECT * FROM trabajos WHERE id = ? AND estado = 'tomado'", b.id);
        if (!t) return json({ error: "Ese trabajo no está corriendo" }, 404);
        this.sql.exec("UPDATE trabajos SET avance = ?, mensaje = ? WHERE id = ?", b.avance, b.mensaje ?? t.mensaje, b.id);
        return json({ ok: true });
      }
      case "fin": {
        if (!texto(b.id, 60) || !["hecho", "error", "pregunta"].includes(b.estado) || !texto(b.mensaje, 500) || !cabeEnJSON(b.resultado, 4000)) return json({ error: "Fin inválido" }, 400);
        const t = this.uno("SELECT * FROM trabajos WHERE id = ?", b.id);
        if (!t) return json({ error: "No existe ese trabajo" }, 404);
        // Si lo cancelaste mientras corría, queda cancelado aunque la compu alcance a terminarlo
        const cancelado = t.estado === "cancelando" || t.estado === "cancelado";
        const estadoFin = cancelado ? "cancelado" : b.estado, mensajeFin = cancelado ? CANCELADO : b.mensaje;
        this.storage.transactionSync(() => {
          this.sql.exec("UPDATE trabajos SET estado = ?, mensaje = ?, resultado = ?, terminado = ?, avance = ? WHERE id = ?", estadoFin, mensajeFin, b.resultado && !cancelado ? JSON.stringify(b.resultado) : null, ahora, estadoFin === "hecho" ? 1 : t.avance, b.id);
          this.sql.exec("UPDATE latido SET trabajo = NULL WHERE id = 1 AND trabajo = ?", b.id);
          this.sql.exec("UPDATE latido SET ligero = NULL WHERE id IN (1, 2) AND ligero = ?", b.id);
        });
        return json({ ok: true, aviso: cancelado ? null : avisoDe(t, b.estado, b.mensaje), n: t.n, tipo: cancelado ? null : t.tipo });
      }
      case "archivo": {
        if (!texto(b.clave, 200) || !esN(b.n) || !TIPOS_ARCHIVO.includes(b.tipo) || !Number.isSafeInteger(b.bytes) || b.bytes < 0) return json({ error: "Archivo inválido" }, 400);
        const version = this.storage.transactionSync(() => {
          const v = (this.uno("SELECT MAX(version) AS v FROM archivos WHERE n = ? AND tipo = ?", b.n, b.tipo)?.v || 0) + 1;
          this.sql.exec("INSERT OR REPLACE INTO archivos (clave, n, tipo, version, bytes, creado) VALUES (?, ?, ?, ?, ?, ?)", b.clave, b.n, b.tipo, v, b.bytes, ahora);
          return v;
        });
        return json({ ok: true, version });
      }
      case "nota": {
        const x = b.nota;
        if (!x || typeof x !== "object") return json({ error: "Nota inválida" }, 400);
        if (x.para !== undefined && !PARA.includes(x.para)) return json({ error: "Ese «Para» no existe" }, 400);
        if (x.texto !== undefined && !(texto(x.texto, 1000) && x.texto.trim())) return json({ error: "La nota necesita texto (hasta 1,000 letras)" }, 400);
        if (x.zona !== undefined && !zonaValida(x.zona)) return json({ error: "La zona está fuera del cuadro" }, 400);
        if (x.foto !== undefined && x.foto !== null && !texto(x.foto, 200)) return json({ error: "Foto inválida" }, 400);
        if (x.estado !== undefined && !ESTADOS_NOTA.includes(x.estado)) return json({ error: "Estado inválido" }, 400);
        if (x.id !== undefined) {
          if (!texto(x.id, 40)) return json({ error: "Nota inválida" }, 400);
          const ya = this.uno("SELECT * FROM notas WHERE id = ?", x.id);
          if (!ya) return json({ error: "No existe esa nota" }, 404);
          this.sql.exec("UPDATE notas SET para = ?, texto = ?, zona = ?, foto = ?, estado = ?, actualizado = ? WHERE id = ?",
            x.para ?? ya.para, x.texto ?? ya.texto, x.zona !== undefined ? JSON.stringify(x.zona) : ya.zona, x.foto !== undefined ? x.foto : ya.foto, x.estado ?? ya.estado, ahora, x.id);
          return json({ nota: notaDe(this.uno("SELECT * FROM notas WHERE id = ?", x.id)) });
        }
        if (!esN(x.n) || !Number.isSafeInteger(x.version) || x.version < 1 || typeof x.t !== "number" || !(x.t >= 0) || !Number.isSafeInteger(x.frame) || x.frame < 0 || !PARA.includes(x.para) || !texto(x.texto, 1000) || !x.texto.trim() || !zonaValida(x.zona ?? null))
          return json({ error: "Nota inválida" }, 400);
        const id = idNota();
        this.sql.exec("INSERT INTO notas (id, n, version, t, frame, para, texto, zona, foto, estado, creado, actualizado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?)",
          id, x.n, x.version, x.t, x.frame, x.para, x.texto, JSON.stringify(x.zona ?? null), x.foto ?? null, ahora, ahora);
        return json({ nota: notaDe(this.uno("SELECT * FROM notas WHERE id = ?", id)) });
      }
      case "notas": {
        if (!esN(b.n)) return json({ error: "Tarjeta inválida" }, 400);
        return json({ notas: this.sql.exec("SELECT * FROM notas WHERE n = ? AND estado != 'borrada' ORDER BY t, creado", b.n).toArray().map(notaDe) });
      }
      case "notasHechas": {
        if (!esN(b.n) || !Array.isArray(b.hechas) || b.hechas.length > 200 || !b.hechas.every(h => h && texto(h.id, 40) && (h.respuesta === undefined || texto(h.respuesta, 300)))) return json({ error: "Lista inválida" }, 400);
        this.storage.transactionSync(() => { for (const h of b.hechas) this.sql.exec("UPDATE notas SET estado = 'hecha', respuesta = ?, actualizado = ? WHERE id = ? AND n = ? AND estado IN ('pendiente', 'reabierta')", h.respuesta ?? null, ahora, h.id, b.n); });
        return json({ ok: true });
      }
      case "aprendizaje": {   // lo que Ultron aprende de tus notas: de todas las tarjetas, también las que quitaste
        const filas = this.sql.exec("SELECT n, t, para, texto, estado, respuesta, creado FROM notas ORDER BY creado DESC LIMIT 1000").toArray();
        // y de tus guiones: tus ediciones, lo que decidiste de sus avisos y el corpus con el resultado de cada video
        const guiones = resumenGuiones({
          ediciones: this.sql.exec("SELECT antes, despues, quien, aplicada FROM guion_ediciones ORDER BY creado DESC LIMIT 1000").toArray(),
          sugerencias: this.sql.exec("SELECT tipo, regla, estado FROM guion_sugerencias ORDER BY creado DESC LIMIT 2000").toArray(),
          corpus: leeJSON(this.uno("SELECT valor FROM kv WHERE clave = 'corpus_guiones'")?.valor)
        });
        return json({ resumen: resumenNotas(filas, ahora), guiones });
      }
      case "aprendizaje_guion": {
        const c = b.corpus;
        if (!c || typeof c !== "object" || Array.isArray(c) || JSON.stringify(c).length > 16000) return json({ error: "Corpus inválido (máximo 16 KB)" }, 400);
        this.sql.exec("INSERT OR REPLACE INTO kv (clave, valor, creado) VALUES ('corpus_guiones', ?, ?)", JSON.stringify(c), ahora);
        return json({ ok: true });
      }
      // ── El guion ──
      case "guion_subir": {
        const d = b.datos;
        if (!esN(b.n) || !texto(b.archivo, 200) || typeof b.huella !== "string" || !/^[0-9a-f]{12}$/.test(b.huella) || !d || typeof d !== "object" || !Array.isArray(d.parrafos) || !d.parrafos.length || JSON.stringify(d).length > 64 * 1024)
          return json({ error: "Guion inválido (máximo 64 KB, con su narración)" }, 400);
        const version = this.storage.transactionSync(() => {
          const v = (this.uno("SELECT MAX(version) AS v FROM guiones WHERE n = ?", b.n)?.v || 0) + 1;
          this.sql.exec("INSERT INTO guiones (n, version, huella, archivo, datos, creado) VALUES (?, ?, ?, ?, ?, ?)", b.n, v, b.huella, b.archivo, JSON.stringify(d), ahora);
          return v;
        });
        return json({ ok: true, version });
      }
      case "guion": {
        if (!esN(b.n)) return json({ error: "Tarjeta inválida" }, 400);
        const g = this.uno("SELECT * FROM guiones WHERE n = ? ORDER BY version DESC LIMIT 1", b.n);
        return json({
          guion: g ? { n: g.n, version: g.version, huella: g.huella, archivo: g.archivo, datos: leeJSON(g.datos), creado: g.creado } : null,
          versiones: this.sql.exec("SELECT version FROM guiones WHERE n = ? ORDER BY version DESC", b.n).toArray().map(r => r.version),
          ediciones: this.sql.exec("SELECT * FROM guion_ediciones WHERE n = ? ORDER BY creado", b.n).toArray().map(edicionDe),
          notas: this.sql.exec("SELECT * FROM guion_notas WHERE n = ? AND estado != 'borrada' ORDER BY creado", b.n).toArray(),
          opinion: g ? leeJSON(this.uno("SELECT datos FROM guion_opiniones WHERE n = ? AND version = ?", b.n, g.version)?.datos) : null,
          sugerencias: this.sql.exec("SELECT * FROM guion_sugerencias WHERE n = ? ORDER BY creado", b.n).toArray()
        });
      }
      case "guion_opinion": {   // la opinión nueva de Ultron reemplaza las sugerencias suyas que no habías decidido de esa versión
        const okNota = x => x === null || x === undefined || (x && Number.isFinite(x.nota) && x.nota >= 0 && x.nota <= 10 && typeof x.porque === "string" && x.porque.length <= 200 && (x.propuesta === undefined || x.propuesta === null || texto(x.propuesta, 600)));
        if (!esN(b.n) || !Number.isSafeInteger(b.version) || !b.opinion || !okNota(b.opinion.gancho) || !okNota(b.opinion.primera) || !Array.isArray(b.sugerencias) || b.sugerencias.length > 8
          || !b.sugerencias.every(s => s && texto(s.frase, 20) && ["palabras", "ritmo", "dato"].includes(s.tipo) && texto(s.texto, 300) && (s.propuesta === null || s.propuesta === undefined || texto(s.propuesta, 600)) && !(s.tipo === "dato" && s.propuesta)))
          return json({ error: "Opinión inválida" }, 400);
        this.storage.transactionSync(() => {
          this.sql.exec("INSERT OR REPLACE INTO guion_opiniones (n, version, datos, creado) VALUES (?, ?, ?, ?)", b.n, b.version, JSON.stringify(b.opinion), ahora);
          this.sql.exec("DELETE FROM guion_sugerencias WHERE n = ? AND version = ? AND estado = 'nueva' AND tipo != 'regla'", b.n, b.version);
          for (const s of b.sugerencias) this.sql.exec("INSERT INTO guion_sugerencias (id, n, version, frase, tipo, regla, texto, propuesta, estado, creado) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 'nueva', ?)", crypto.randomUUID(), b.n, b.version, s.frase, s.tipo, s.texto, s.propuesta ?? null, ahora);
        });
        return json({ opinion: b.opinion, sugerencias: this.sql.exec("SELECT * FROM guion_sugerencias WHERE n = ? AND version = ? ORDER BY creado", b.n, b.version).toArray() });
      }
      case "guion_sugerencia": {   // aceptar o quitar una sugerencia de Ultron, o guardar lo que decidiste de una regla
        if (!["aceptada", "descartada"].includes(b.estado)) return json({ error: "Estado inválido" }, 400);
        if (b.id !== undefined) {
          if (!texto(b.id, 60)) return json({ error: "Sugerencia inválida" }, 400);
          this.sql.exec("UPDATE guion_sugerencias SET estado = ? WHERE id = ?", b.estado, b.id);
          return json({ ok: true });
        }
        if (!esN(b.n) || !Number.isSafeInteger(b.version) || !texto(b.frase, 20) || !texto(b.regla, 30) || !texto(b.texto, 300)) return json({ error: "Sugerencia inválida" }, 400);
        this.sql.exec("INSERT INTO guion_sugerencias (id, n, version, frase, tipo, regla, texto, propuesta, estado, creado) VALUES (?, ?, ?, ?, 'regla', ?, ?, NULL, ?, ?)", crypto.randomUUID(), b.n, b.version, b.frase, b.regla, b.texto, b.estado, ahora);
        return json({ ok: true });
      }
      case "guion_editar": {   // una edición sin aplicar por frase: la nueva reemplaza a la anterior
        if (!esN(b.n) || !Number.isSafeInteger(b.version) || b.version < 1 || !texto(b.frase, 20) || typeof b.antes !== "string" || b.antes.length > 600 || typeof b.despues !== "string" || b.despues.length > 600 || !["tu", "ultron"].includes(b.quien))
          return json({ error: "Edición inválida (hasta 600 letras)" }, 400);
        const id = crypto.randomUUID();
        this.storage.transactionSync(() => {
          this.sql.exec("DELETE FROM guion_ediciones WHERE n = ? AND version = ? AND frase = ? AND aplicada = 0", b.n, b.version, b.frase);
          this.sql.exec("INSERT INTO guion_ediciones (id, n, version, frase, antes, despues, quien, creado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", id, b.n, b.version, b.frase, b.antes, b.despues, b.quien, ahora);
        });
        return json({ edicion: edicionDe(this.uno("SELECT * FROM guion_ediciones WHERE id = ?", id)) });
      }
      case "guion_deshacer": {
        if (!texto(b.id, 60)) return json({ error: "Edición inválida" }, 400);
        this.sql.exec("DELETE FROM guion_ediciones WHERE id = ? AND aplicada = 0", b.id);
        return json({ ok: true });
      }
      case "guion_nota": {
        if (!esN(b.n) || !Number.isSafeInteger(b.version) || b.version < 1 || !texto(b.frase, 20) || !texto(b.texto, 800) || !b.texto.trim()) return json({ error: "La nota necesita texto (hasta 800 letras)" }, 400);
        const id = idNota();
        this.sql.exec("INSERT INTO guion_notas (id, n, version, frase, texto, estado, creado) VALUES (?, ?, ?, ?, ?, 'pendiente', ?)", id, b.n, b.version, b.frase, b.texto.trim(), ahora);
        return json({ nota: this.uno("SELECT * FROM guion_notas WHERE id = ?", id) });
      }
      case "guion_nota_estado": {
        if (!texto(b.id, 60) || !["pendiente", "hecha", "borrada"].includes(b.estado)) return json({ error: "Estado inválido" }, 400);
        this.sql.exec("UPDATE guion_notas SET estado = ? WHERE id = ?", b.estado, b.id);
        return json({ ok: true });
      }
      case "guion_aplicadas": {
        if (!esN(b.n) || !Array.isArray(b.ids) || b.ids.length > 500 || !b.ids.every(x => texto(x, 60))) return json({ error: "Lista inválida" }, 400);
        this.storage.transactionSync(() => { for (const id of b.ids) this.sql.exec("UPDATE guion_ediciones SET aplicada = 1 WHERE id = ? AND n = ?", id, b.n); });
        return json({ ok: true });
      }
      case "guion_notas_hechas": {
        if (!esN(b.n) || !Array.isArray(b.ids) || b.ids.length > 500 || !b.ids.every(x => texto(x, 60))) return json({ error: "Lista inválida" }, 400);
        this.storage.transactionSync(() => { for (const id of b.ids) this.sql.exec("UPDATE guion_notas SET estado = 'hecha' WHERE id = ? AND n = ? AND estado = 'pendiente'", id, b.n); });
        return json({ ok: true });
      }
      case "archivosDe": {
        if (!esN(b.n)) return json({ error: "Tarjeta inválida" }, 400);
        return json({ archivos: this.sql.exec("SELECT * FROM archivos WHERE n = ? ORDER BY tipo, version DESC", b.n).toArray().map(r => ({ clave: r.clave, n: r.n, tipo: r.tipo, version: r.version, bytes: r.bytes, creado: r.creado })) });
      }
      case "estado": {
        const l = this.uno("SELECT * FROM latido WHERE id = 1"), ayu = this.uno("SELECT * FROM latido WHERE id = 2");
        const ligeroAyu = ayu && Date.now() - ayu.cuando < 5 * 60000 ? ayu.ligero : null;   // el guion que escribe el ayudante
        const trabajos = this.sql.exec("SELECT * FROM trabajos ORDER BY creado DESC, rowid DESC LIMIT 50").toArray().map(trabajoDe);
        const archivos = this.sql.exec("SELECT * FROM archivos a WHERE version = (SELECT MAX(version) FROM archivos b WHERE b.n = a.n AND b.tipo = a.tipo) ORDER BY n, tipo").toArray()
          .map(r => ({ clave: r.clave, n: r.n, tipo: r.tipo, version: r.version, bytes: r.bytes, creado: r.creado }));
        const notas_pendientes = Object.fromEntries(this.sql.exec("SELECT n, COUNT(*) AS c FROM notas WHERE estado IN ('pendiente', 'reabierta') GROUP BY n").toArray().map(r => [String(r.n), r.c]));
        return json({ latido: l ? { cuando: l.cuando, version: l.version, trabajo: l.trabajo, ligero: l.ligero || ligeroAyu || null } : null, trabajos, archivos, notas_pendientes });
      }
      default: return json({ error: "Acción desconocida" }, 400);
    }
  }
}
