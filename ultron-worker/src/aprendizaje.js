// Lo que Ultron aprende de tus notas del Video Hub: qué pides más (por «Para» y por tema), qué sugerencias de la revisión
// agregas o quitas, y cuántas corrigió Claude. Lo usan el chat de Ultron, el editor (sugerencias y qué tan estricta es la
// revisión) y la compu (escribe guias/Lo que pides en los borradores.md para que Claude lo lea antes de un video).

// Temas que se buscan en el texto de tus notas (sin acentos ni mayúsculas)
export const TEMAS_NOTAS = [
  ["Letreros y textos más grandes", /(letrero|texto|letra|ingles).*(grande|chic|peque|tamano|se lea|no se ve)|(grande|chic|peque).*(letrero|texto|letra)/],
  ["Mover la cámara o las piezas", /(camara|quiet|se mueva|movimiento|acerca|aleja|zoom)/],
  ["Velocidad (más lento o más rápido)", /(lent|rapid|velocidad|despacio)/],
  ["Luz y brillo", /(luz|brillo|oscur|ilumin|sombra)/],
  ["Música, efectos y volumen", /(musica|volumen|sonido|efecto|ruido)/],
  ["La voz y el guion", /(voz|frase|guion|dice|pronuncia)/],
  ["Colores", /(color|naranja|rojo|verde|azul|amarill)/],
  ["Piezas que se vean reales", /(real|parece|forma de|pieza)/],
];
// Las notas que nacen de la revisión del borrador (o de las sugerencias de antes), por su texto
const SUGERIDAS = [["quietos", /^Plano casi quieto/, "planos casi quietos"], ["huecos", /^Hueco en la voz/, "huecos en la voz"], ["gancho", /^El gancho tarda/, "gancho lento"],
  ["silencio", /^Silencio al final/, "silencio al final"], ["escenas", /^Escena de \d+ s/, "escenas largas"]];
// Los planos casi quietos se marcan desde 3 s (regla G, 2-dic-2026); si sueles quitarlos, desde 4.5 s (antes 4.5 y 6)
const MINIMO_QUIETO = 3, MINIMO_QUIETO_SUAVE = 4.5;
const norma = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const tipoSugerida = texto => (SUGERIDAS.find(([, re]) => re.test(texto)) || [])[0] || null;

// Lo que Ultron aprende de los guiones: las palabras que cambias (una por otra), qué frases borras o acortas, las reglas que quitas,
// lo que aceptas de sus sugerencias y, del corpus que sube la compu, los ganchos que mejor y peor funcionaron y los últimos (para no repetir).
const NOMBRE_REGLA = { gancho: "gancho lento", duracion: "duración", duda: "duda en el gancho", cta: "pedir seguir o comentar", repetido: "gancho repetido", larga: "frase larga" };
export function resumenGuiones({ ediciones = [], sugerencias = [], corpus = null } = {}) {
  const pal = s => String(s || "").match(/[\p{L}\p{N}]+/gu) || [];
  const pares = new Map(); let borradas = 0, cortas = 0;
  for (const e of ediciones || []) {
    if (!String(e.despues || "").trim()) { borradas++; continue; }
    const a = pal(e.antes), d = pal(e.despues);
    if (d.length < a.length) cortas++;
    if (a.length === d.length) {
      const dif = a.map((w, i) => [w.toLowerCase(), d[i].toLowerCase()]).filter(([x, y]) => x !== y);
      if (dif.length === 1) { const k = dif[0].join("→"); pares.set(k, (pares.get(k) || 0) + 1); }
    }
  }
  const palabras = [...pares].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, veces]) => { const [antes, despues] = k.split("→"); return { antes, despues, veces }; });
  const reglas = {}, ia = { aceptadas: 0, quitadas: 0 };
  for (const s of sugerencias || []) {
    if (s.tipo === "regla") { const r = reglas[s.regla] ||= { quitadas: 0, aceptadas: 0 }; if (s.estado === "descartada") r.quitadas++; else if (s.estado === "aceptada") r.aceptadas++; }
    else if (s.estado === "aceptada") ia.aceptadas++;
    else if (s.estado === "descartada") ia.quitadas++;
  }
  const g = reglas.gancho, minGancho = g && g.aceptadas > 0 && g.aceptadas >= g.quitadas ? 3 : null;
  const mejores = corpus?.mejores || [], peores = corpus?.peores || [], l = [];
  const n = (x, uno, varios) => x + " " + (x === 1 ? uno : varios);
  if ((ediciones || []).length) l.push("- Cambios tuyos en los guiones: " + ediciones.length + " (" + n(borradas, "frase que borraste", "frases que borraste") + ", " + n(cortas, "más corta", "más cortas") + ").");
  if (palabras.length) l.push("- Palabras que cambias: " + palabras.map(p => "«" + p.antes + "» → «" + p.despues + "» (" + n(p.veces, "vez", "veces") + ")").join(", ") + ".");
  const quitadas = Object.entries(reglas).filter(([, r]) => r.quitadas);
  if (quitadas.length) l.push("- Avisos que quitas: " + quitadas.map(([k, r]) => (NOMBRE_REGLA[k] || k) + " (" + r.quitadas + " de " + (r.quitadas + r.aceptadas) + ")").join(", ") + ".");
  if (ia.aceptadas + ia.quitadas) l.push("- Sugerencias de Ultron en los guiones: aceptaste " + ia.aceptadas + " y quitaste " + ia.quitadas + ".");
  if (minGancho) l.push("- Quieres ganchos que se entiendan en menos de 3 s.");
  if (mejores.length) l.push("- Tus ganchos que mejor funcionaron: " + mejores.slice(0, 3).map(x => "«" + x.gancho + "» (" + x.video + ", " + x.veces + "× lo normal)").join("; ") + ".");
  if (peores.length) l.push("- Los que menos funcionaron: " + peores.map(x => "«" + x.gancho + "» (" + x.video + ", " + x.veces + "×)").join("; ") + ".");
  return { ediciones: (ediciones || []).length, palabras, borradas, cortas, reglas, ia, minGancho, ultimos: corpus?.ultimos || [], ultimosDe: Array.isArray(corpus?.ultimosDe) ? corpus.ultimosDe : [], mejores, peores, texto: l.join("\n") };
}

export function resumenNotas(notas, ahora = Date.now()) {
  const todas = (notas || []).filter(x => x && typeof x.texto === "string");
  const vivas = todas.filter(x => x.estado !== "borrada");
  const porPara = {};
  for (const x of vivas) porPara[x.para] = (porPara[x.para] || 0) + 1;
  // Temas: solo tus notas escritas (las de la revisión ya dicen su tema); el ejemplo es la más reciente
  const propias = vivas.filter(x => !tipoSugerida(x.texto)).sort((a, b) => (b.creado || 0) - (a.creado || 0));
  const temas = TEMAS_NOTAS.map(([tema, re]) => { const de = propias.filter(x => re.test(norma(x.texto))); return { tema, veces: de.length, ejemplo: de[0]?.texto || null }; })
    .filter(x => x.veces).sort((a, b) => b.veces - a.veces);
  const sugeridas = {};
  for (const x of todas) { const k = tipoSugerida(x.texto); if (!k) continue; sugeridas[k] ||= { agregadas: 0, quitadas: 0 }; sugeridas[k][x.estado === "borrada" ? "quitadas" : "agregadas"]++; }
  const q = sugeridas.quietos;
  const minimoQuieto = q && q.quitadas >= 3 && q.quitadas > 2 * q.agregadas ? MINIMO_QUIETO_SUAVE : MINIMO_QUIETO;
  const corregidas = vivas.filter(x => x.estado === "hecha").length, videos = new Set(vivas.map(x => x.n)).size;
  // El texto para leer (Ultron en el chat, Claude antes de un video)
  const l = [];
  if (vivas.length) l.push("- Notas en los borradores: " + vivas.length + " en " + videos + (videos === 1 ? " video" : " videos") + " (" + Object.entries(porPara).sort((a, b) => b[1] - a[1]).map(([p, n]) => p + " " + n).join(", ") + "). Claude ya corrigió " + corregidas + ".");
  for (const x of temas.filter(x => x.veces >= 2)) l.push("- Sueles pedir: " + x.tema + " (" + x.veces + " veces), por ejemplo «" + x.ejemplo + "».");
  for (const [k, , nombre] of SUGERIDAS) if (sugeridas[k]) l.push("- Sugerencias de " + nombre + ": agregaste " + sugeridas[k].agregadas + " y quitaste " + sugeridas[k].quitadas + ".");
  if (minimoQuieto > MINIMO_QUIETO) l.push("- Por eso la revisión solo marca planos casi quietos de " + minimoQuieto + " s o más.");
  return { total: vivas.length, videos, porPara, corregidas, temas, sugeridas, minimoQuieto, texto: l.join("\n"), calculado: ahora };
}
