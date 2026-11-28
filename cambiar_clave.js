// Cambia la contraseña del tablero Atomic Master Studio. Se corre en la compu, en tu propia terminal:
//
//   node cambiar_clave.js
//
// Te pide la contraseña nueva sin enseñarla en la pantalla (o, si solo das Enter, te sugiere 5 palabras al azar).
// La guarda en films/.env (TABLERO_CLAVE) y en los secretos de GitHub, y vuelve a armar y publicar el tablero.
// Después, cada aparato pide la contraseña nueva una vez. El enlace con #clave=… guardado en el celular deja de servir.
const fs = require('fs'), crypto = require('crypto'), readline = require('readline');
const { execFileSync } = require('child_process');

const F_ENV = 'C:/Users/ev3re/Documents/VideoHub/films/.env';
const GH = 'C:/Users/ev3re/tools/gh/bin/gh.exe', REPO = 'atomiccastle/atomic-castle-medicion';

// Palabras sencillas, sin acentos, para la contraseña sugerida (5 de 256: unos 40 bits, más las 600,000 vueltas del cifrado)
const PALABRAS = ('agua aire arbol arena aro azul barco bala banco bota brazo bruja burro caballo cable cafe caja cama campo canal cancion '
  + 'cara carta casa cebra cena cerca cielo cinta circo clavo coche cofre cohete collar color cometa copa corral cubo cuerda cueva '
  + 'dado dedo delfin diente disco dragon duna eco espada espejo estrella faro fiesta flecha flor foca fresa fruta fuego fuente gallo '
  + 'gato gigante globo gorra gota grano grillo guante guitarra hacha hada helado hielo hilo hoja hongo horno huevo humo isla jarra '
  + 'jaula jirafa joya juego jugo lago lapiz lata leche lechuza lente leon libro lima limon llave lluvia lobo loro luna lupa madera '
  + 'mango mano manta mapa mar marco martillo mesa miel mina mono montana moneda mosca motor mundo muro nave nido niebla nieve noche '
  + 'nube nudo nuez ola olla oreja oro oso oveja pala palma pan papel pato pavo peine pelota pera perro piano pico piedra pila pino '
  + 'pinza pipa piso planeta plato playa pluma polvo puente puerta pulpo queso radio rama rana raton rayo red regla reloj remo rey '
  + 'rio robot roca rosa rueda sal salsa sapo selva serpiente silla sol sombra sombrero sopa taco tambor taza tela tigre tijera tinta '
  + 'tiza toro torre tortuga tren trigo trompo tubo tuerca uva vaca vapor vela ventana verde vidrio viento volcan yate yoyo zapato zorro '
  + 'abeja ancla antena balde bandera barro baston bigote bolsa bosque botella brujula buzon cactus calcetin camello campana candado').split(/\s+/);
const sugerida = () => Array.from({ length: 5 }, () => PALABRAS[crypto.randomInt(PALABRAS.length)]).join('-');

// Lee una línea sin enseñar lo que se escribe
function pideOculto(pregunta) {
  return new Promise(ok => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = s => { if (s.includes(pregunta)) process.stdout.write(s); };
    rl.question(pregunta, r => { rl.close(); process.stdout.write('\n'); ok(r.trim()); });
  });
}
function pide(pregunta) {
  return new Promise(ok => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(pregunta, r => { rl.close(); ok(r.trim()); }); });
}

(async () => {
  console.log('Contraseña nueva del tablero. Escríbela (no se ve mientras escribes) o da Enter para que te sugiera una.');
  let clave = await pideOculto('Contraseña nueva: ');
  if (!clave) {
    clave = sugerida();
    console.log('\nSugerencia (anótala en un lugar seguro):\n\n    ' + clave + '\n');
    if (!/^s/i.test(await pide('¿Usar esta? (s/n): '))) return console.log('No se cambió nada.');
  } else {
    if (clave.length < 14) return console.log('Muy corta: usa 14 letras o más (mejor 4 o 5 palabras sueltas). No se cambió nada.');
    if (await pideOculto('Escríbela otra vez: ') !== clave) return console.log('No coinciden. No se cambió nada.');
  }
  // films/.env
  let s = fs.readFileSync(F_ENV, 'utf8');
  s = /^TABLERO_CLAVE=/m.test(s) ? s.replace(/^TABLERO_CLAVE=.*$/m, () => 'TABLERO_CLAVE=' + clave) : s.replace(/\s*$/, '\n') + 'TABLERO_CLAVE=' + clave + '\n';
  fs.writeFileSync(F_ENV, s);
  console.log('Guardada en films/.env.');
  // GitHub (por la entrada, sin que aparezca en la línea de comandos)
  execFileSync(GH, ['secret', 'set', 'TABLERO_CLAVE', '--repo', REPO], { input: clave, stdio: ['pipe', 'ignore', 'inherit'] });
  console.log('Guardada en GitHub.');
  execFileSync(GH, ['workflow', 'run', 'medir.yml', '--repo', REPO], { stdio: ['ignore', 'ignore', 'inherit'] });
  console.log('Listo. En unos 3 minutos el tablero ya pide la contraseña nueva (en cada aparato, una vez).');
})().catch(e => console.log('Algo falló: ' + e.message + '. Si ya se guardó en un lado y no en el otro, vuelve a correrlo.'));
