// Una fila por tarea, campo de ficha, nota o fecha. La revisión permite traer solo lo que cambió.
function cambioValido(c) {
  if (!c || typeof c.clave !== "string" || c.clave.length > 190 || !/^\d{15}-[a-f0-9-]{36}$/.test(c.orden)) return false;
  const k = c.clave, v = c.valor;
  if (/^tarea:[\w.:+-]+$/.test(k)) return typeof v === "boolean";
  if (/^ficha:\d+:(pregunta|apertura[12]|toma[123]|verificar)$/.test(k)) return typeof v === "string" && v.length <= 2000;
  if (/^fecha:\d+:(grabacion|youtube|instagram|facebook|tiktok)$/.test(k)) {
    if (v === "") return true;
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const fecha = new Date(v + "T12:00:00Z");
    return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === v;
  }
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
