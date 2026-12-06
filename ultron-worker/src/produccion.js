// Una fila por tarea, campo de ficha, nota, fecha o tarjeta del Video Hub. La revisión permite traer solo lo que cambió.
function esDia(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const fecha = new Date(v + "T12:00:00Z");
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === v;
}
const ETAPAS_HUB = ["idea", "guion", "voz", "escenas", "borrador", "render", "miniatura", "texto", "publicar"];
const ESTADOS_HUB = ["espera", "trabaja", "pregunta", "listo"];
// Una tarjeta del Video Hub (hub:<número del tema en el banco>): su etapa y su estado
function tarjetaValida(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  if (Object.keys(v).some(k => !["nombre", "etapa", "estado", "creado", "publicado", "borrado"].includes(k))) return false;
  return typeof v.nombre === "string" && v.nombre.length >= 1 && v.nombre.length <= 120 && ETAPAS_HUB.includes(v.etapa) && ESTADOS_HUB.includes(v.estado) && esDia(v.creado)
    && (v.publicado === undefined || typeof v.publicado === "boolean") && (v.borrado === undefined || typeof v.borrado === "boolean");
}
// Un movimiento de dinero del negocio (dinero:<id>): ingreso de una red o gasto/inversión, en centavos de dólar
const REDES_DINERO = ["facebook", "tiktok", "youtube", "otro"], PARA_DINERO = ["suscripcion", "equipo", "servicio", "otro"];
function dineroValido(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const llaves = v.tipo === "ingreso" ? ["tipo", "fecha", "monto", "red", "nota", "borrado"] : ["tipo", "fecha", "monto", "para", "nota", "cada_mes", "hasta", "borrado"];
  if (Object.keys(v).some(k => !llaves.includes(k))) return false;
  if (!["ingreso", "gasto"].includes(v.tipo) || !esDia(v.fecha) || !Number.isSafeInteger(v.monto) || v.monto < 1 || v.monto > 100000000) return false;
  if (v.nota !== undefined && !(typeof v.nota === "string" && v.nota.length <= 200)) return false;
  if (v.borrado !== undefined && typeof v.borrado !== "boolean") return false;
  if (v.tipo === "ingreso") return REDES_DINERO.includes(v.red);
  return PARA_DINERO.includes(v.para) && (v.cada_mes === undefined || typeof v.cada_mes === "boolean") && (v.hasta === undefined || v.hasta === "" || esDia(v.hasta));
}
// La aprobación de los primeros 3 segundos de un borrador (inicio:<tarjeta>): de qué versión y si quedó bien o hay que cambiarlo
function inicioValido(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  if (Object.keys(v).some(k => !["estado", "version", "fecha"].includes(k))) return false;
  return ["aprobado", "cambios"].includes(v.estado) && Number.isSafeInteger(v.version) && v.version >= 1 && v.version <= 999 && esDia(v.fecha);
}
function cambioValido(c) {
  if (!c || typeof c.clave !== "string" || c.clave.length > 190 || !/^\d{15}-[a-f0-9-]{36}$/.test(c.orden)) return false;
  const k = c.clave, v = c.valor;
  if (/^tarea:[\w.:+-]+$/.test(k)) return typeof v === "boolean";
  if (/^ficha:\d+:(pregunta|apertura[12]|toma[123]|verificar)$/.test(k)) return typeof v === "string" && v.length <= 2000;
  if (/^fecha:\d+:(grabacion|youtube|instagram|facebook|tiktok)$/.test(k)) return v === "" || esDia(v);
  if (/^hub:\d{1,6}$/.test(k)) return tarjetaValida(v);
  if (/^inicio:\d{1,6}$/.test(k)) return inicioValido(v);
  if (/^dinero:[a-z0-9]{6,20}$/.test(k)) return dineroValido(v);
  return /^nota:[\w-]+$/.test(k) && v && typeof v.texto === "string" && v.texto.length <= 800 &&
    Number.isFinite(v.desde) && Number.isFinite(v.hasta) && v.desde >= 0 && v.hasta <= 1 && v.desde < v.hasta;
}

export class MemoriaProduccion {
  constructor(ctx) {
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS memoria (revision INTEGER PRIMARY KEY AUTOINCREMENT, clave TEXT UNIQUE NOT NULL, orden TEXT NOT NULL, valor TEXT NOT NULL)");
  }
  async fetch(req) {
    const b = await req.json().catch(() => null);
    if (!b || !Number.isSafeInteger(b.desde) || b.desde < 0 || !Array.isArray(b.cambios) || b.cambios.length > 30 || !b.cambios.every(cambioValido)) {
      return Response.json({ error: "Hay un cambio de producción inválido." }, { status: 400 });
    }
    const fila = r => ({ clave: r.clave, orden: r.orden, valor: JSON.parse(r.valor) });
    const resultado = this.storage.transactionSync(() => {
      const confirmados = [];
      for (const c of b.cambios) {
        const anterior = this.sql.exec("SELECT * FROM memoria WHERE clave = ?", c.clave).toArray()[0];
        // Una importación antigua solo rellena campos ausentes. Un reenvío conserva su orden original.
        if (!anterior || (!c.orden.startsWith("000000000000001-") && c.orden > anterior.orden)) {
          this.sql.exec("INSERT OR REPLACE INTO memoria(clave, orden, valor) VALUES (?, ?, ?)", c.clave, c.orden, JSON.stringify(c.valor));
          confirmados.push({ clave: c.clave, orden: c.orden, valor: c.valor });
        } else confirmados.push(fila(anterior));
      }
      const filas = this.sql.exec("SELECT * FROM memoria WHERE revision > ? ORDER BY revision LIMIT 101", b.desde).toArray();
      const pagina = filas.slice(0, 100);
      return { confirmados, cambios: pagina.map(fila), desde: pagina.at(-1)?.revision ?? b.desde, mas: filas.length > 100 };
    });
    return Response.json(resultado);
  }
}
