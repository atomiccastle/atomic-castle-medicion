// Ultron y el conector oficial de TikTok para asistentes («TikTok Social MCP Server», de TikTok para empresas).
// No pide app de desarrollador ni revisión: Ultron se registra solo (registro dinámico) y el dueño de la cuenta autoriza
// una vez en la página de TikTok. El permiso del día dura 24 horas y Ultron lo renueva solo; el largo dura un año.
//
//  POST /tiktok-mcp/enlace    (tablero o GitHub)  da la dirección de TikTok para autorizar (válida 15 minutos)
//  GET  /tiktok-mcp/regreso   (TikTok)            adonde regresa TikTok con el código; guarda el permiso
//  GET  /tiktok-mcp/estado    (tablero o GitHub)  si ya está conectado, desde cuándo y qué deja hacer
//  POST /tiktok-mcp/llamar    (tablero o GitHub)  usa una herramienta de SOLO LECTURA: { herramienta, argumentos }
//  responderEnTikTok(...)     contesta un comentario (desde «Publicar» del tablero, o solo si el dueño prendió «Ultron contesta solo»)
//
// Lo que se guarda en la memoria de Ultron (KV COLA): tiktokmcp:cliente (el registro, no es secreto),
// tiktokmcp:token (los permisos; nunca salen de Ultron) y tiktokmcp:estado:<n> (de paso, 15 minutos).

const SERVIDOR = "https://business-api.tiktok.com/open_mcp/tt-ads-mcp-organic-social";
const OAUTH = SERVIDOR + "/oauth/tiktok";
const NOMBRE_CLIENTE = "Ultron - Atomic Master Studio";

const jsonR = (obj, status, cors) => new Response(JSON.stringify(obj), { status: status || 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors } });
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const azar = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

// Solo herramientas que leen: las que terminan en _get y la búsqueda de tendencias. Nada que cree, borre, publique o cambie.
export const soloLectura = h => typeof h === "string" && /^[a-z_]{3,80}$/.test(h) && (/_get$/.test(h) || /^discovery_search/.test(h));

async function cliente(env, regreso) {
  const guardado = await env.COLA.get("tiktokmcp:cliente", "json");
  if (guardado && guardado.client_id && guardado.regreso === regreso) return guardado;
  const r = await fetch(OAUTH + "/register", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: NOMBRE_CLIENTE, redirect_uris: [regreso], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.client_id) throw new Error("TikTok no dejó registrar a Ultron (" + (j.error_description || j.error || r.status) + ")");
  const c = { client_id: j.client_id, regreso, cuando: new Date().toISOString() };
  await env.COLA.put("tiktokmcp:cliente", JSON.stringify(c));
  return c;
}

export async function enlace(req, env, cors) {
  try {
    const regreso = new URL(req.url).origin + "/tiktok-mcp/regreso";
    const c = await cliente(env, regreso);
    const verificador = azar(48), estado = azar(24);
    const reto = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador)));
    await env.COLA.put("tiktokmcp:estado:" + estado, verificador, { expirationTtl: 900 });
    const u = new URL(OAUTH + "/authorize");
    for (const [k, v] of Object.entries({ response_type: "code", resource: SERVIDOR, client_id: c.client_id, redirect_uri: regreso, code_challenge: reto, code_challenge_method: "S256", state: estado })) u.searchParams.set(k, v);
    return jsonR({ url: u.toString(), vence_en_minutos: 15 }, 200, cors);
  } catch (e) { return jsonR({ error: String(e.message || e).slice(0, 220) }, 502, cors); }
}

const pagina = (titulo, texto) => new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title>
<style>body{font:17px/1.5 system-ui,sans-serif;background:#16171A;color:#ECEDEE;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px}main{max-width:420px}h1{font-size:22px;color:#EE8A0E}</style></head>
<body><main><h1>${titulo}</h1><p>${texto}</p></main></body></html>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

export async function regreso(req, env) {
  const u = new URL(req.url), codigo = u.searchParams.get("code") || "", estado = u.searchParams.get("state") || "";
  if (u.searchParams.get("error")) return pagina("No se conectó", "TikTok dijo que no se dio el permiso. Puedes cerrar esta página y pedir otro enlace.");
  if (!/^[A-Za-z0-9_\-]{10,80}$/.test(estado) || !codigo || codigo.length > 2000) return pagina("Enlace no válido", "Este enlace no viene del tablero o ya se usó.");
  const verificador = await env.COLA.get("tiktokmcp:estado:" + estado);
  if (!verificador) return pagina("El enlace ya venció", "Los enlaces duran 15 minutos y sirven una sola vez. Pide otro.");
  await env.COLA.delete("tiktokmcp:estado:" + estado);
  const c = await env.COLA.get("tiktokmcp:cliente", "json");
  if (!c) return pagina("Falta el registro", "Pide otro enlace.");
  const r = await fetch(OAUTH + "/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: codigo, code_verifier: verificador, redirect_uri: c.regreso, client_id: c.client_id }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token || !j.refresh_token) return pagina("No se conectó", "TikTok no entregó el permiso (" + String(j.error_description || j.error || r.status).replace(/[<>&"]/g, "").slice(0, 120) + "). Pide otro enlace.");
  await guardaToken(env, j, new Date().toISOString());
  return pagina("Listo, TikTok quedó conectado", "Ultron ya puede leer los números y los comentarios de tu cuenta de TikTok. El permiso dura un año. Ya puedes cerrar esta página.");
}

async function guardaToken(env, j, conectado) {
  const ahora = Date.now();
  const t = { access: j.access_token, refresh: j.refresh_token, vence: ahora + (Number(j.expires_in) || 86400) * 1000 - 5 * 60000,
    refresh_vence: ahora + (Number(j.refresh_token_expires_in) || 31536000) * 1000, scope: j.scope || "", conectado, renovado: new Date(ahora).toISOString() };
  await env.COLA.put("tiktokmcp:token", JSON.stringify(t));
  return t;
}

// El permiso del día: el guardado si sigue vivo; si no, se renueva con el largo
async function fichaTikTok(env) {
  const t = await env.COLA.get("tiktokmcp:token", "json");
  if (!t) throw new Error("TikTok todavía no está conectado (falta autorizar en el tablero)");
  if (Date.now() < t.vence) return t.access;
  const c = await env.COLA.get("tiktokmcp:cliente", "json");
  const r = await fetch(OAUTH + "/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh, client_id: c ? c.client_id : "" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("El permiso de TikTok ya no sirve (" + (j.error_description || j.error || r.status) + "): hay que autorizar otra vez");
  return (await guardaToken(env, { ...j, refresh_token: j.refresh_token || t.refresh }, t.conectado)).access;
}

// Una llamada al servidor del conector (JSON-RPC). Si pide abrir sesión primero, la abre y lo intenta otra vez.
async function rpc(env, metodo, params, sesion) {
  const ficha = await fichaTikTok(env);
  const h = { authorization: "Bearer " + ficha, "content-type": "application/json", accept: "application/json, text/event-stream" };
  if (sesion) h["mcp-session-id"] = sesion;
  const r = await fetch(SERVIDOR, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method: metodo, params: params || {} }) });
  const tipo = r.headers.get("content-type") || "", cuerpo = await r.text();
  let j = null;
  if (tipo.includes("event-stream")) { for (const l of cuerpo.split(/\r?\n/)) if (l.startsWith("data:")) { try { const x = JSON.parse(l.slice(5)); if (x && (x.result || x.error)) j = x; } catch {} } }
  else { try { j = JSON.parse(cuerpo); } catch {} }
  return { status: r.status, j, sesion: r.headers.get("mcp-session-id"), crudo: j ? null : cuerpo.slice(0, 300) };
}
async function abreSesion(env) {
  const r = await rpc(env, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: NOMBRE_CLIENTE, version: "1.0" } });
  if (r.sesion) { const ficha = await fichaTikTok(env);
    await fetch(SERVIDOR, { method: "POST", headers: { authorization: "Bearer " + ficha, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-session-id": r.sesion }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) }).catch(() => {}); }
  return r.sesion || null;
}
export async function usaHerramienta(env, herramienta, argumentos) {
  const metodo = herramienta === "tools/list" ? "tools/list" : "tools/call";
  const params = metodo === "tools/list" ? {} : { name: herramienta, arguments: argumentos || {} };
  let r = await rpc(env, metodo, params);
  const pideSesion = x => x.status === 400 || x.status === 404 || (x.j && x.j.error && /session|initiali/i.test(String(x.j.error.message || "")));
  if (pideSesion(r)) { const s = await abreSesion(env); r = await rpc(env, metodo, params, s); }
  if (!r.j) throw new Error("El conector de TikTok contestó " + r.status + (r.crudo ? ": " + r.crudo : ""));
  if (r.j.error) throw new Error("El conector de TikTok dijo: " + String(r.j.error.message || JSON.stringify(r.j.error)).slice(0, 220));
  const res = r.j.result || {};
  if (metodo === "tools/list") return res;
  // El resultado viene como texto (casi siempre JSON) dentro de «content»; si trae datos estructurados, se usan esos
  if (res.structuredContent) return { error: !!res.isError, datos: res.structuredContent };
  const textos = (res.content || []).filter(c => c.type === "text").map(c => c.text);
  let datos = textos.join("\n"); try { datos = JSON.parse(datos); } catch {}
  return { error: !!res.isError, datos };
}

export async function llamar(req, env, cors) {
  let b = null; try { b = await req.json(); } catch {}
  const h = b && b.herramienta;
  if (h !== "tools/list" && !soloLectura(h)) return jsonR({ error: "Esa herramienta no es de solo lectura" }, 400, cors);
  const args = b && b.argumentos && typeof b.argumentos === "object" ? b.argumentos : {};
  if (JSON.stringify(args).length > 4000) return jsonR({ error: "Argumentos demasiado largos" }, 400, cors);
  try { return jsonR(await usaHerramienta(env, h, args), 200, cors); }
  catch (e) { return jsonR({ error: String(e.message || e).slice(0, 300) }, 502, cors); }
}

export async function estado(env, cors) {
  const t = await env.COLA.get("tiktokmcp:token", "json");
  if (!t) return jsonR({ conectado: false }, 200, cors);
  return jsonR({ conectado: true, desde: t.conectado, renovado: t.renovado, vence_el_permiso_largo: new Date(t.refresh_vence).toISOString(), permisos: String(t.scope).split(/\s+/).filter(Boolean) }, 200, cors);
}

// Contestar un comentario en TikTok (lo llama /publicar: con el toque del dueño, o solo si él prendió «Ultron contesta solo»)
export async function responderEnTikTok(env, comentarioId, videoId, mensaje) {
  const r = await usaHerramienta(env, "account_user_comment_reply_create", { comment_id: comentarioId, video_id: videoId, text: mensaje });
  const codigo = r.datos && typeof r.datos === "object" ? r.datos.code : null;
  if (r.error || (codigo != null && codigo !== 0)) throw new Error("TikTok dijo: " + String(typeof r.datos === "string" ? r.datos : (r.datos.message || JSON.stringify(r.datos))).slice(0, 200));
  const d = r.datos && (r.datos.data || r.datos);
  return (d && (d.comment_id || d.reply_id || d.id)) || null;
}
