// La llave de TikTok de la medición (tiktok_llave.js): TikTok la cambia en cada renovación y aquí se guarda la última.
// Llega cifrada desde GitHub o la compu; Ultron no tiene la clave y no la puede leer.
//  GET  /tiktok-permiso   { dato }   el texto cifrado, o null
//  POST /tiktok-permiso   { dato }   lo reemplaza
const LUGAR = "tiktok:permiso";
const jsonR = (obj, status, cors) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors } });

export async function permiso(req, env, cors) {
  if (req.method === "GET") return jsonR({ dato: await env.COLA.get(LUGAR) }, 200, cors);
  if (req.method !== "POST") return jsonR({ error: "No existe" }, 404, cors);
  let b = null; try { b = await req.json(); } catch {}
  const dato = b && b.dato;
  if (typeof dato !== "string" || dato.length > 8000 || !/^v1\.[A-Za-z0-9_-]{40,}$/.test(dato)) return jsonR({ error: "Eso no es una llave cifrada" }, 400, cors);
  await env.COLA.put(LUGAR, dato);
  return jsonR({ ok: true }, 200, cors);
}
