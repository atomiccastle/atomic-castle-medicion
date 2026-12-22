// Ultron opina del guion: la orden para su modelo y la lectura de su respuesta (JSON). Reglas que no se rompen: solo opina de frases
// que existen, una sugerencia de «dato» nunca trae frase nueva y una propuesta que mete una cifra que no estaba se vuelve «dato».
export const TIPOS = ["palabras", "ritmo", "dato"];

export function ordenOpina(datos, aprendido = "") {
  const frases = (datos?.parrafos || []).flat();
  const fuentes = (datos?.otras || []).filter(o => /datos|fuentes/i.test(o.titulo)).map(o => o.md).join("\n").slice(0, 1500);
  const sistema = [
    "Eres Ultron, el ayudante del canal Atomic Castle: Shorts verticales en 3D que explican cómo funcionan las cosas por dentro, para gente de México y Latinoamérica.",
    "Revisas el guion de un video con las reglas de la guía del canal:",
    "- El gancho (la primera frase) dice algo sorprendente y se entiende en menos de 5 segundos (unas 15 palabras o menos).",
    "- Del segundo 5 al 20 sigue el mismo objeto y la misma duda del gancho: la segunda frase no la contesta, y antes de unas 60 palabras no hay «Arma tu…» ni «Empieza con…». Si tu propuesta para el gancho es la explicación de por dentro, no sirve: el gancho es la acción que se ve.",
    "- Algo nuevo (una pieza con nombre, una falla o una cifra) cada 10 a 15 segundos; una frase nueva cada 4 segundos.",
    "- Palabras de la casa, frases cortas y una idea por frase; comparaciones con cosas del día a día.",
    "- En los primeros 10 segundos nada que dude («aunque», «en muchos casos», «otros dicen»).",
    "- Nunca pide seguir, comentar ni dar like.",
    aprendido ? "Lo que el usuario suele pedir (adelántate a eso):\n" + aprendido : "",
    "Contesta SOLO un JSON, sin nada más: {\"gancho\":{\"nota\":0-10,\"porque\":\"una línea\",\"propuesta\":\"el gancho mejorado (la primera frase reescrita), solo si la nota es menos de 10\"},\"primera\":{\"nota\":0-10,\"porque\":\"una línea\",\"propuesta\":\"la primera frase reescrita para que se entienda más rápido, solo si la nota es menos de 10\"},\"sugerencias\":[{\"frase\":\"p1f1\",\"tipo\":\"palabras|ritmo|dato\",\"texto\":\"qué cambiar y por qué, en una línea\",\"propuesta\":\"la frase nueva, solo si el tipo es palabras\"}]}",
    "Si la nota del gancho o de la primera frase es menos de 10, su «propuesta» es obligatoria: dila con las mismas ideas y datos, más corta o más clara. Máximo 8 sugerencias, solo las que valgan la pena. «palabras»: la misma idea dicha más clara o más corta. «ritmo»: partir, juntar o mover frases (sin propuesta). «dato»: algo que suena dudoso o sin fuente (sin propuesta).",
    "Nunca agregues cifras, nombres, fechas ni hechos que no estén en el guion. Escribe en español de México, en segunda persona («tu video»)."
  ].filter(Boolean).join("\n");
  const usuario = "Guion «" + (datos?.titulo || "") + "»:\n" + frases.map(f => f.id + ": " + f.texto).join("\n") + (fuentes ? "\n\nDatos y fuentes del guion:\n" + fuentes : "");
  return [{ role: "system", content: sistema }, { role: "user", content: usuario }];
}

const cifras = s => String(s || "").match(/\d+(?:[.,]\d+)?/g) || [];
// frases: Map id → texto de la frase en el guion
export function leeOpinion(texto, frases) {
  const m = String(texto || "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j; try { j = JSON.parse(m[0]); } catch { return null; }
  if (!j || typeof j !== "object") return null;
  // La frase mejorada de la calificación: solo con nota menor que 10 y sin cifras que no estén en la primera frase
  const primeraTexto = [...frases.values()][0] || "";
  const nota = x => {
    if (!x || !Number.isFinite(Number(x.nota))) return null;
    const r = { nota: Math.max(0, Math.min(10, Math.round(Number(x.nota)))), porque: String(x.porque || "").trim().slice(0, 200) };
    const p = typeof x.propuesta === "string" ? x.propuesta.trim().slice(0, 600) : "";
    if (p && r.nota < 10) { const antes = new Set(cifras(primeraTexto)); if (!cifras(p).some(c => !antes.has(c))) r.propuesta = p; }
    return r;
  };
  const sugerencias = (Array.isArray(j.sugerencias) ? j.sugerencias : [])
    .filter(s => s && frases.has(s.frase) && TIPOS.includes(s.tipo) && typeof s.texto === "string" && s.texto.trim())
    .slice(0, 8)
    .map(s => {
      let tipo = s.tipo, propuesta = tipo === "palabras" && typeof s.propuesta === "string" && s.propuesta.trim() ? s.propuesta.trim().slice(0, 600) : null;
      if (propuesta) { const antes = new Set(cifras(frases.get(s.frase))); if (cifras(propuesta).some(c => !antes.has(c))) { tipo = "dato"; propuesta = null; } }
      return { frase: s.frase, tipo, texto: s.texto.trim().slice(0, 300), propuesta };
    });
  const gancho = nota(j.gancho), primera = nota(j.primera);
  if (!gancho && !primera && !sugerencias.length) return null;
  return { opinion: { gancho, primera }, sugerencias };
}
