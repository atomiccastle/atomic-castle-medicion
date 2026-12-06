// Los archivos del Video Hub en R2 (borradores, audio, fotos de notas, miniaturas): se guardan privados y se leen con un
// enlace firmado que caduca (HMAC con el secreto HUB_FIRMA). El video del iPhone necesita respuestas por rangos (206).
export const TIPOS_MIME = { borrador: "video/mp4", audio: "audio/mpeg", foto: "image/jpeg", miniatura: "image/jpeg", datos: "application/json", tira: "image/jpeg", final: "video/mp4", escenas: "application/json", cuadros: "image/jpeg", audio_en: "audio/mpeg" };
const EXT = { borrador: "mp4", audio: "mp3", foto: "jpg", miniatura: "jpg", datos: "json", tira: "jpg", final: "mp4", escenas: "json", cuadros: "jpg", audio_en: "mp3" };
export const MAX_FOTO = 2 * 1024 * 1024;
export const MAX_BYTES = 95 * 1024 * 1024;
export const DURA_FIRMA_MS = 6 * 3600 * 1000;

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function hmac(texto, secreto) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto)));
}
export const firmaArchivo = (clave, expiraMs, secreto) => hmac(clave + "|" + expiraMs, secreto);
export async function verificaArchivo(clave, expiraMs, firma, secreto, ahoraMs) {
  if (!secreto || typeof firma !== "string" || !firma || !(Number(expiraMs) > ahoraMs)) return false;
  const esperada = await firmaArchivo(clave, String(expiraMs), secreto);
  if (esperada.length !== firma.length) return false;
  let dif = 0; for (let i = 0; i < esperada.length; i++) dif |= esperada.charCodeAt(i) ^ firma.charCodeAt(i);
  return dif === 0;
}
// <tarjeta>/<tipo>/<milisegundos>-<8 hex>.<ext>
export function claveNueva(n, tipo, ahora = Date.now()) {
  const hex = [...crypto.getRandomValues(new Uint8Array(4))].map(b => b.toString(16).padStart(2, "0")).join("");
  return n + "/" + tipo + "/" + ahora + "-" + hex + "." + EXT[tipo];
}
export const claveValida = k => typeof k === "string" && /^\d{1,7}\/(borrador|audio|foto|miniatura|datos|tira|final|escenas|cuadros|audio_en)\/\d{1,15}-[0-9a-f]{8}\.(mp4|mp3|jpg|json)$/.test(k)
  && EXT[k.split("/")[1]] === k.split(".").pop();
// «bytes=a-b», «bytes=a-» o «bytes=-n»; null si no se puede servir
export function leeRango(h, total) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h || "").trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let inicio, fin;
  if (m[1] === "") { const n = Number(m[2]); if (!(n > 0)) return null; inicio = Math.max(0, total - n); fin = total - 1; }
  else { inicio = Number(m[1]); fin = m[2] === "" ? total - 1 : Math.min(Number(m[2]), total - 1); }
  return inicio < total && inicio <= fin ? { inicio, fin } : null;
}
// CORS para el origen del tablero: la página dibuja el cuadro del video en un canvas para la foto de la nota
export function encabezadosCORS(req, env) {
  const o = req.headers.get("origin") || "";
  return String(env.ORIGENES || "").split(",").map(x => x.trim()).includes(o) ? { "access-control-allow-origin": o, "vary": "Origin", "access-control-expose-headers": "content-range, accept-ranges, content-length" } : {};
}
// GET /hub/archivo/<clave>?e=<caduca>&f=<firma>
export async function sirveArchivo(req, env, clave, ahora = Date.now()) {
  if (!env.HUB_R2) return new Response("R2 no está activado", { status: 503 });
  const u = new URL(req.url);
  if (!claveValida(clave) || !(await verificaArchivo(clave, u.searchParams.get("e"), u.searchParams.get("f"), env.HUB_FIRMA, ahora))) return new Response("Enlace vencido o no válido", { status: 403 });
  const head = await env.HUB_R2.head(clave);
  if (!head) return new Response("No existe", { status: 404 });
  const total = head.size, pedido = req.headers.get("range");
  const base = { "content-type": TIPOS_MIME[clave.split("/")[1]], "accept-ranges": "bytes", "cache-control": "private, max-age=3600", ...encabezadosCORS(req, env) };
  if (pedido) {
    const r = leeRango(pedido, total);
    if (!r) return new Response(null, { status: 416, headers: { ...base, "content-range": "bytes */" + total } });
    const obj = await env.HUB_R2.get(clave, { range: { offset: r.inicio, length: r.fin - r.inicio + 1 } });
    return new Response(obj.body, { status: 206, headers: { ...base, "content-range": "bytes " + r.inicio + "-" + r.fin + "/" + total, "content-length": String(r.fin - r.inicio + 1) } });
  }
  const obj = await env.HUB_R2.get(clave);
  return new Response(obj.body, { status: 200, headers: { ...base, "content-length": String(total) } });
}
