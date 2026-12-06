#!/usr/bin/env node
// Cifra los datos privados de este repositorio para que se puedan guardar en GitHub aunque el repositorio sea público.
//
// Funciona como filtro de git (como git-crypt, pero sin instalar nada):
//   - en la compu y en la medición de GitHub los archivos se ven normales;
//   - en GitHub (la página, un clon sin la llave) cada renglón es un texto cifrado.
// Qué archivos se cifran lo dice `.gitattributes` (los que llevan `filter=cifrado`).
//
// Cifrado: AES-256-GCM renglón por renglón. El iv de cada renglón sale de un HMAC del renglón (iv sintético),
// así un renglón que no cambió queda igual cifrado y git sigue guardando solo lo nuevo (si se cifrara el archivo
// entero, cada medición subiría todo otra vez y el repositorio crecería cientos de MB al mes). Lo único que se
// nota desde fuera es cuántos renglones hay y cuáles se repiten, no lo que dicen.
//
// La llave (32 bytes en base64) está en `CIFRADO_REPO_CLAVE`: en la compu en films/.env y en GitHub en los
// secretos del repositorio. Sin ella este repositorio se puede bajar, pero los datos no se pueden leer.
//
// Uso:
//   node cifrado.js instalar            prepara este clon (filtros de git) y deja los archivos legibles
//   node cifrado.js llave-nueva         crea la llave y la guarda en films/.env (no la imprime)
//   node cifrado.js revisar             confirma que todo lo que dice .gitattributes está cifrado en git
//   node cifrado.js limpiar | poner     (los usa git: cifrar al guardar | descifrar al sacar)
//   node cifrado.js ver <archivo>       (lo usa git diff: enseña el archivo descifrado)
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const CABEZA = Buffer.from('#atomic-cifrado-1\n');
const ENV = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
const NOMBRE = 'CIFRADO_REPO_CLAVE';

function leerLlave() {
  let b64 = process.env[NOMBRE];
  if (!b64) {
    try {
      const linea = fs.readFileSync(ENV, 'utf8').split(/\r?\n/).find(l => l.startsWith(NOMBRE + '='));
      if (linea) b64 = linea.slice(NOMBRE.length + 1).trim();
    } catch { /* sin archivo de llaves */ }
  }
  if (!b64) return null;
  const maestra = Buffer.from(b64, 'base64');
  if (maestra.length !== 32) throw new Error(`${NOMBRE} no es una llave de 32 bytes`);
  const sacar = info => Buffer.from(crypto.hkdfSync('sha256', maestra, Buffer.alloc(0), Buffer.from(info), 32));
  return { cifrar: sacar('atomic-cifrado-1 cifrar'), iv: sacar('atomic-cifrado-1 iv') };
}

function renglones(buf) {            // parte en \n sin perder nada: n saltos dan n+1 pedazos
  const out = []; let i = 0, j;
  while ((j = buf.indexOf(10, i)) !== -1) { out.push(buf.subarray(i, j)); i = j + 1; }
  out.push(buf.subarray(i));
  return out;
}

const esCifrado = buf => buf.length >= CABEZA.length && buf.subarray(0, CABEZA.length).equals(CABEZA);

function cifrar(buf, k) {
  const partes = renglones(buf).map(r => {
    const iv = crypto.createHmac('sha256', k.iv).update(r).digest().subarray(0, 12);
    const c = crypto.createCipheriv('aes-256-gcm', k.cifrar, iv);
    const ct = Buffer.concat([c.update(r), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
  });
  return Buffer.concat([CABEZA, Buffer.from(partes.join('\n'))]);
}

function descifrar(buf, k) {
  const lineas = buf.subarray(CABEZA.length).toString('latin1').split('\n');
  return Buffer.concat(lineas.flatMap((l, n) => {
    const b = Buffer.from(l, 'base64');
    if (b.length < 28) throw new Error(`renglón ${n + 1} dañado`);
    const d = crypto.createDecipheriv('aes-256-gcm', k.cifrar, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const r = Buffer.concat([d.update(b.subarray(28)), d.final()]);
    return n ? [Buffer.from('\n'), r] : [r];
  }));
}

function leerEntrada() {
  const pedazos = []; let n;
  const b = Buffer.alloc(1 << 16);
  while (true) {
    try { n = fs.readSync(0, b, 0, b.length, null); } catch (e) { if (e.code === 'EAGAIN') continue; if (e.code === 'EOF') break; throw e; }
    if (!n) break;
    pedazos.push(Buffer.from(b.subarray(0, n)));
  }
  return Buffer.concat(pedazos);
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 });

// Los archivos que .gitattributes manda cifrar (una sola llamada a git para todos)
function archivosCifrados() {
  const todos = git('ls-files', '-z').split('\0').filter(Boolean);
  const r = execFileSync('git', ['check-attr', '-z', '--stdin', 'filter'], { input: todos.join('\0') + '\0', encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0');
  const out = [];
  for (let i = 0; i + 2 < r.length; i += 3) if (r[i + 2] === 'cifrado') out.push(r[i]);
  return out;
}

function instalar() {
  if (!leerLlave()) throw new Error(`falta ${NOMBRE} (en films/.env o en el ambiente)`);
  const yo = path.resolve(__dirname, 'cifrado.js').replace(/\\/g, '/');
  git('config', 'filter.cifrado.clean', `node "${yo}" limpiar`);
  git('config', 'filter.cifrado.smudge', `node "${yo}" poner`);
  git('config', 'filter.cifrado.required', 'true');   // si el filtro falla, git se detiene en vez de guardar sin cifrar
  git('config', 'diff.cifrado.textconv', `node "${yo}" ver`);
  // Saca otra vez los archivos cifrados para que pasen por el filtro (sin tocar los que tienen cambios)
  const cifrados = archivosCifrados();
  const conCambios = new Set(git('diff', '--name-only', '-z').split('\0').filter(Boolean));
  const sacar = cifrados.filter(f => !conCambios.has(f) && esCifrado(fs.readFileSync(f)));
  for (const f of sacar) fs.unlinkSync(f);
  if (sacar.length) execFileSync('git', ['checkout', '--', ...sacar], { stdio: 'inherit' });
  console.log(`Filtros listos. ${sacar.length} archivos descifrados en esta carpeta.`);
}

function llaveNueva() {
  let txt = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8') : '';
  if (new RegExp(`^${NOMBRE}=.+`, 'm').test(txt)) { console.log(`${NOMBRE} ya existe en films/.env: no se cambia.`); return; }
  const nueva = crypto.randomBytes(32).toString('base64');
  txt = txt.replace(new RegExp(`^${NOMBRE}=.*\\r?\\n?`, 'm'), '');
  if (txt && !txt.endsWith('\n')) txt += '\n';
  fs.writeFileSync(ENV, txt + `# Llave para cifrar los datos del repositorio atomic-castle-medicion (cifrado.js). Sin ella no se pueden leer.\n${NOMBRE}=${nueva}\n`);
  console.log(`${NOMBRE} creada y guardada en films/.env.`);
}

function revisar() {
  let mal = 0, bien = 0;
  for (const f of archivosCifrados()) {
    const enGit = execFileSync('git', ['cat-file', 'blob', `HEAD:${f}`], { maxBuffer: 1 << 28 });
    if (esCifrado(enGit)) bien++; else { mal++; console.log(`SIN CIFRAR en git: ${f}`); }
  }
  console.log(`${bien} archivos cifrados en git${mal ? `, ${mal} SIN CIFRAR` : ''}.`);
  if (mal) process.exit(1);
}

const orden = process.argv[2];
try {
  if (orden === 'limpiar') {
    const entrada = leerEntrada();
    if (esCifrado(entrada)) { fs.writeSync(1, entrada); process.exit(0); }
    const k = leerLlave();
    if (!k) { console.error(`cifrado.js: falta ${NOMBRE}; no se guarda sin cifrar.`); process.exit(1); }
    fs.writeSync(1, cifrar(entrada, k));
  } else if (orden === 'poner') {
    const entrada = leerEntrada();
    const k = esCifrado(entrada) ? leerLlave() : null;
    fs.writeSync(1, k ? descifrar(entrada, k) : entrada);    // sin llave se queda cifrado
  } else if (orden === 'ver') {
    const buf = fs.readFileSync(process.argv[3]);
    const k = esCifrado(buf) ? leerLlave() : null;
    fs.writeSync(1, k ? descifrar(buf, k) : buf);
  } else if (orden === 'instalar') instalar();
  else if (orden === 'llave-nueva') llaveNueva();
  else if (orden === 'revisar') revisar();
  else if (orden === 'prueba') {              // ida y vuelta con una llave de prueba
    const k = { cifrar: crypto.randomBytes(32), iv: crypto.randomBytes(32) };
    const casos = ['', '\n', 'a', 'a\n', 'a\r\nb\r\n', 'uno\n\ndos\n', 'ñandú «hola» 😀\n', Buffer.from([0, 255, 10, 13, 10])];
    for (const c of casos) {
      const b = Buffer.isBuffer(c) ? c : Buffer.from(c);
      const x = cifrar(b, k);
      if (!descifrar(x, k).equals(b)) throw new Error('no regresa igual: ' + JSON.stringify(String(c)));
      if (!cifrar(b, k).equals(x)) throw new Error('no es estable');
    }
    const a = cifrar(Buffer.from('x\ny\nz\n'), k).toString().split('\n'), b = cifrar(Buffer.from('x\ny\nw\n'), k).toString().split('\n');
    if (a[1] !== b[1] || a[2] !== b[2] || a[3] === b[3]) throw new Error('los renglones iguales deben quedar iguales');
    const roto = cifrar(Buffer.from('secreto'), k); roto[roto.length - 10] ^= 1;
    let detectado = false; try { descifrar(roto, k); } catch { detectado = true; }
    if (!detectado) throw new Error('no detecta un cambio');
    console.log('prueba: bien');
  } else {
    console.log('Uso: node cifrado.js instalar | llave-nueva | revisar | prueba');
    process.exit(2);
  }
} catch (e) {
  console.error('cifrado.js: ' + e.message);
  process.exit(1);
}
