# Medición de Atomic Castle en la nube

Cada 30 minutos, GitHub corre `medir.js`, guarda en `datos/` las vistas y los seguidores de Facebook, Instagram, TikTok y YouTube, y pone al día el tablero **Atomic Master Studio**. No usa la compu ni a Claude, y es gratis (unas 1,440 corridas al mes; el plan gratis da 2,000 minutos).

## El tablero: https://atomiccastle.github.io/tablero/

- Es una sola página cifrada en el repositorio **público** `atomiccastle/tablero` (GitHub Pages solo es gratis en repositorios públicos). Quien abra la dirección sin la contraseña solo ve la caja para escribirla: los números van cifrados (AES-256-GCM).
- **La contraseña** está en el archivo de llaves de la compu (`films/.env`, línea `TABLERO_CLAVE=`) y en los secretos de este repositorio. Para abrirlo directo en el celular se puede guardar la dirección con `#clave=<contraseña>` al final (lo que va después de `#` no sale del aparato).
- La página se recarga sola cuando llega una medición nueva. GitHub guarda una copia unos 10 minutos, así que puede tardar ese rato en verse.
- `tablero.js` arma la página con `plantilla.html`; `nombres.json` da el nombre corto de cada video y su número en cada red (un video nuevo se empareja solo; para darle nombre corto se agrega ahí). `datos/antes.csv` son las mediciones de la compu de antes de la nube (solo salen en las gráficas).
- **Secciones (desde el 27-nov-2026):** Inicio, Videos, Rivales y Metas, con una barra de pestañas (abajo en el celular). La dirección cambia con cada una (`#videos`, `#rivales`, `#metas`, `#video/bocina`), así que se pueden guardar.
  - **Ficha de cada video:** al tocar un video. De cada red: vistas, cuántas veces lo normal va contra tus otros videos en esa red (la mediana de los demás), lo de la última hora y 24 horas, el promedio por hora desde que salió, la interacción (me gusta + comentarios + compartidos + guardados entre vistas) y la curva de las últimas 48 horas. La comparación por edad (a las 6, 12 y 24 horas) se arma con los videos que salgan desde ahora.
  - **Despegando ahora** (en Inicio): los videos que en la última hora suben 3 veces o más lo normal del canal en esa red (y al menos 2,000 por hora en Facebook e Instagram, 1,000 en TikTok, 300 en YouTube). Con 10 veces o más dice «despegando».
  - **Rivales:** `rivales.js` lee cada 2 horas los Shorts de los canales de `rivales/canales.txt` y `rivales/canales-ingles.txt` (unas 50 unidades de la llave de YouTube por vuelta) y deja `datos/rivales.json`: lo que subieron en 72 horas (vistas por hora y veces lo normal de su canal), los virales del mes (5 veces o más) y los que coinciden con un tema del banco (`rivales/banco.json`, que hay que poner al día cuando cambie el banco de temas). `node rivales.js --forzar` mide ya.
  - **Ultron** (en Inicio y en «Más»): `ultron/dia.json`, que escribe Claude en la revisión diaria de las 10:00: qué va bien y qué va mal (con números y qué tan seguro es), qué hacer hoy y borradores de respuesta para las preguntas de los comentarios. Los borradores salen también en «Comentarios», con «Copiar» y «Responder» (abre el comentario en YouTube o el reel en Instagram; nada se publica desde el sitio).
  - **Chat de Ultron (desde el 27-nov-2026)**, arriba en su sección (el botón con sus ojos junto a «Atomic Studio»):
    - **«Preguntar»** contesta en 3 a 5 segundos con la IA gratis de Cloudflare (Workers AI, modelo Gemma 4 de Google, sin «pensar»). El tablero le manda un resumen de sus números (redes, videos, despegues, metas, días, preguntas de comentarios, rivales, banco y el análisis del día). Tope: 150 preguntas al día (lo gratis da unas 200). Puede equivocarse.
    - **«A fondo»** deja la pregunta en una cola; la tarea programada «Ultron a fondo» (Claude, cada 4 horas a los :15, con la compu prendida y la app abierta) la contesta con el skill crecimiento-canal y la respuesta sale en «Preguntas a fondo». Se guardan 30 días.
    - El Worker está en `ultron-worker/` (`https://ultron.ultron-worker.workers.dev`, cuenta de Cloudflare del usuario). Para cambiarlo: editar `src/index.js` o `wrangler.toml` y correr `npx wrangler deploy` dentro de esa carpeta (la sesión de wrangler ya está abierta en la compu; si se vence, `npx wrangler login`).
    - Dos llaves: `SITIO_TOKEN` (va dentro de la página cifrada, así que solo quien abre el tablero puede preguntar) y `CLAUDE_TOKEN` (solo en `films/.env`, para `ultron_cola.js`). Solo acepta llamadas del navegador desde `atomiccastle.github.io`.
    - `node ultron_cola.js ver` enseña la cola; `node ultron_cola.js responder <id> <archivo>` guarda una respuesta.
    - La conversación se guarda en el aparato (las últimas 30); «Borrar conversación» la quita.
    - **Memoria (desde el 28-nov-2026): Ultron aprende con el uso.** Antes de contestar lee tres cosas guardadas en el KV del Worker: la **ficha** del canal (`ultron/ficha.md`, el resumen de lo que sabe Claude; se sube con `node ultron_memoria.js ficha ultron/ficha.md`), su **cuaderno** (lo aprendido, ya ordenado) y sus **notas nuevas**. Las notas salen de los pulgares y del botón «Corregir» bajo cada respuesta, de las preguntas que empiezan con «Recuerda que…» y de las respuestas a fondo de Claude; duran 60 días. La revisión diaria (paso 5c) ordena las notas en el cuaderno con `node ultron_memoria.js ver` y `cuaderno <archivo> --borrar <ids>`. En el sitio, «Lo que ha aprendido Ultron» (pestaña Preguntar) enseña el cuaderno y las notas. Como cada pregunta lleva más texto, el tope bajó a 100 preguntas rápidas al día.
  - **Como app y avisos al celular (desde el 28-nov-2026):** en el botón de opciones (el engrane) están «Instalar como app» y «Avisos al celular». La página trae `manifest.json` y `sw.js` (en `estaticos/`). En iPhone hay que instalarla primero (Safari → Compartir → «Agregar a inicio») y encender los avisos desde la app instalada.
    - En cada corrida, `tablero.js` deja `eventos-avisos.json` (no se guarda en git): los videos «despegando» (hasta 3) y los logros de las últimas 3 horas. Luego `avisos.js` se los manda al Worker (`/avisos/enviar`), que los cifra (Web Push, RFC 8291 con llaves VAPID `VAPID_PUBLICA`/`VAPID_PRIVADA` en los secretos del Worker y en `films/.env`) y los manda a cada aparato suscrito. La misma clave no se repite en 7 días, y si no hay ningún aparato no se marca nada. Cuando Claude contesta una pregunta a fondo, también avisa.
    - **Qué avisa (desde el 28-nov-2026):** un video «despegando»; una meta cumplida (últimas 3 horas); un rival que subió un video de un tema de tu banco (últimas 24 horas, `rivales.json` → `recientes[].tema`); una red que no se pudo medir en las dos últimas mediciones (una vez al día); los lunes entre 8 y 10 de la mañana (San Diego), el resumen de la semana con cada red por separado (`node tablero.js --probar-lunes` lo arma cualquier día para probar). Desde Cloudflare, el Worker avisa si la última medición tiene más de 75 minutos (uno cada 6 horas) o si GitHub no aceptó la orden de medir (la llave venció; uno al día).
  - **TikTok, video en la bandeja (desde el 28-nov-2026):** `tiktok_borrador.js` (del skill crecimiento-canal, en la compu) sube un video terminado a la bandeja de TikTok como borrador. TikTok no deja mandar el texto con el borrador, así que el programa lo guarda en el Worker (`/tiktok-texto-claude`, con `CLAUDE_TOKEN`; KV `tiktok:texto`, 7 días) y manda el aviso «Tu video ya está en TikTok». En Inicio sale la tarjeta «Listo en tu bandeja de TikTok» con el texto, «Copiar texto» y «Ya lo publiqué» (la quita; `/tiktok-texto` con `SITIO_TOKEN`). Nada se publica solo: el usuario da «Publicar» en TikTok.
  - **Meta de monetización de YouTube** (arriba en Metas): 1,000 suscriptores y 10 millones de vistas de Shorts en 90 días, con lo que falta y cuándo llegarías al ritmo actual. Mientras el canal tenga menos de 90 días cuentan todas sus vistas; después, la suma de los días de YouTube. El número oficial es el de YouTube Studio.
  - **Curva «a la misma edad»** (ficha de cada video): sus vistas a 1, 3, 6, 12, 24, 48, 72 y 168 horas contra tus otros videos a la misma edad, de las mediciones de la nube.
  - **Resumen de la semana** (en Inicio): lo que subió cada red en los últimos 7 días contra los 7 de antes, y el video que más subió.
  - **YouTube por dentro (desde el 28-nov-2026):** `youtube_privado.js` lee cada 3 horas en GitHub los números de YouTube Studio (YouTube Analytics, permiso de solo lectura que ya no vence; secretos `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` y `YOUTUBE_REFRESH_TOKEN`) y deja `datos/youtube_privado.json`: de cada video, cuántos se quedaron a ver (vistas con interés entre vistas), qué parte ven, segundos, suscriptores que dejó, compartidos, sus 5 fuentes y la curva de retención (21 puntos); y de dónde llegan las vistas del canal en 28 días. Sale en la ficha de cada video («YouTube por dentro») y en la herramienta del mismo nombre en «Más». YouTube los da con 1 a 3 días de atraso.
  - **Radar en todo YouTube (desde el 28-nov-2026):** `radar_global.js` busca cada 4 horas los Shorts más vistos de los últimos 14 días sobre cómo funcionan las cosas, en cualquier canal (3 búsquedas en español y 1 en inglés; unas 410 unidades de la llave por vuelta, de 10,000 al día). «Veces» es contra el promedio de su canal. Deja `datos/radar_global.json`; sale en Rivales, pestaña «Todo YouTube», con un botón para ver solo los canales que no están en la lista.
  - **¿Ya está hecho? en todo YouTube** y **Calificar un título**: van por el Worker de Ultron (`/buscar-youtube`, 25 al día, con la llave `YOUTUBE_API_KEY` guardada en Cloudflare; `/califica-titulo`, 30 al día). El título se califica con las 6 preguntas de la receta 3 del skill: dos con reglas fijas (aparato en las primeras 5 palabras, 12 palabras o menos) y cuatro con la IA, contra los virales del nicho y los dos últimos títulos del canal; también dice si repite la forma de los últimos y propone 3 opciones.
  - **Más** (pestaña): las herramientas.
    - **Ideas y radar:** el banco de temas (con su número, de dónde salió, el «ojo» y qué rival ya lo sacó) y el radar más nuevo. Vienen de la compu: `node sincronizar_ideas.js` copia `banco de temas.md` a `rivales/banco.json` y el radar a `ideas/`; después hay que subirlo (`git add rivales/banco.json ideas && git commit -m "Ideas al día" && git push`).
    - **Comentarios:** `comentarios.js` lee cada 2 horas los de Instagram y YouTube (sin nombres; solo texto, me gusta y fecha) y marca las preguntas. Facebook no se lee: falta el permiso `pages_read_user_content`. TikTok no deja leerlos.
    - **Mejor hora para publicar:** cuánto sube cada red en promedio en cada hora del día (hora de San Diego), de las mediciones de cada 30 minutos. Hace falta medir unos días para poder confiar.
    - **Comparar videos:** hasta 3 videos y una red, por edad (horas desde que salió), con una tabla lado a lado.
    - **¿Ya está hecho?:** busca un aparato en los últimos 30 Shorts de cada canal rival (`catalogo` de `datos/rivales.json`), en tus videos y en el banco. No busca en todo YouTube: para eso haría falta una llave de YouTube para el navegador.
  - **Logros:** cuando una red cruza un número redondo de seguidores o de vistas entre dos mediciones, `tablero.js` lo anota (`logros`, últimos 30 días) y la página lo festeja con confeti una sola vez por aparato (si fue hace menos de 48 horas); también salen en «Logros recientes» de Metas. Con `#celebrar` al final de la dirección se ve la celebración de ejemplo.
  - **Metas:** el siguiente número redondo de seguidores y de vistas en cada red y en total, lo que falta y la fecha en que llegarías al ritmo de las últimas 72 horas de mediciones (sale cuando hay 6 horas o más).
- **«24 h»** es la línea de las mediciones de cada 30 minutos. **«7 días» y «Todo»** son barras con lo que subió cada día desde el 18-nov-2026 (días de la hora del Pacífico, como los cuentan las redes), cada red con su fuente: Facebook, vistas de toda la página por día (Meta, `page_media_view`); Instagram, cuentas alcanzadas por día (Meta no da vistas por día de Instagram); YouTube, YouTube Analytics (`datos/por_dia_antes.csv`) y, donde aún no llega, lo que subió entre dos mediciones de la nube; TikTok, solo lo de la nube (su entrada oficial no da días), desde el 28-nov-2026.
- `node rellenar_youtube.js` (solo en la compu; desde el 28-nov-2026 la app de Google está en producción y el permiso ya no vence) vuelve a traer los días de YouTube; Analytics lleva de 1 a 3 días de atraso.
- `node tablero.js --abierto` arma además `publicar/abierto.html` sin cifrar, para revisarlo en la compu. `publicar/` nunca se sube a este repositorio.
- **Cambiar la contraseña:** `node cambiar_clave.js` en tu propia terminal. La pide sin enseñarla (o con Enter sugiere 5 palabras al azar), la guarda en `films/.env` y en los secretos de GitHub y vuelve a publicar. Cada aparato la pide una vez; el enlace con `#clave=` deja de servir. Si la terminal no tiene la sesión de GitHub, `node cambiar_clave.js --subir` (desde la sesión de Claude) pasa a GitHub la que quedó en `films/.env`.
- **Seguridad (revisada el 27-nov-2026 con el skill security-reviewer):**
  - La contraseña nunca se guarda en el aparato: el navegador guarda una llave que no se puede sacar (`extractable: false`, en IndexedDB). Para eso la sal es fija (no es secreta) y el iv cambia en cada corrida. Los aparatos que tenían guardada la contraseña tal cual (versiones de antes) la usan una última vez y la borran.
  - La página lleva reglas de seguridad (Content-Security-Policy) con la huella de su propio código: no corre nada más, no carga nada de otro sitio y no manda nada a otro lado.
  - La letra Nunito (licencia OFL) va junto a la página, en `estaticos/`, con los íconos: ya no se le pide nada a Google en cada visita.
  - Las piezas de GitHub (`checkout`, `setup-node`) están fijadas por su huella, y la huella del servidor SSH de GitHub está escrita en la corrida.
  - Lo que queda: la contraseña es corta (nombre y año). Como cualquiera puede bajar la página cifrada y probar contraseñas, una de tres o cuatro palabras sueltas sería mucho más fuerte.
- **Antes de publicar, `verificar.js` revisa la página** (que la contraseña abra los números, que cada red cuadre, que no haya negativos, que las reglas y su huella estén, que estén la letra y los íconos). Si algo falla, no se publica (se queda la anterior) y GitHub manda un correo. En la compu: `node verificar.js --todo`.
- **Aviso por correo:** si una red no se pudo medir en las dos últimas corridas, la corrida se marca como fallida y GitHub manda un correo (uno por cada vez que algo se cae, no uno cada 30 minutos).
- La página se pone al día sola sin recargarse: cuando lo que enseña pasa de 40 minutos, trae su versión nueva y la abre con la llave que ya tiene.
- Publica con una llave que solo sirve para `atomiccastle/tablero` (secreto `TABLERO_LLAVE_PUBLICAR`; su otra mitad está en Settings → Deploy keys de ese repositorio).

## Qué hay aquí

| Archivo | Qué es |
|---|---|
| `medir.js` | El programa que mide. Cada red con su entrada oficial, por separado |
| `tablero.js` · `plantilla.html` · `nombres.json` · `estaticos/` | Arman el tablero cifrado (ver arriba) |
| `verificar.js` | Revisa el tablero antes de publicarlo |
| `youtube_privado.js` | Los números de YouTube Studio para el tablero (cada 3 horas) |
| `radar_global.js` | El radar en todo YouTube (cada 4 horas) |
| `cambiar_clave.js` | Cambia la contraseña del tablero (en la compu) |
| `avisos.js` | Manda los avisos al celular de cada medición (por el Worker de Ultron) |
| `ultron-worker/` | El chat de Ultron en Cloudflare (Worker, IA gratis y la cola a fondo) |
| `ultron_cola.js` | Lee y contesta la cola a fondo (lo usa la tarea de Claude, solo en la compu) |
| `rellenar_youtube.js` | Trae los días de YouTube Analytics (solo en la compu) |
| `.github/workflows/medir.yml` | La medición. La lanza el reloj del Worker de Ultron a los minutos 7 y 37 (hora universal); el horario propio de GitHub no corría |
| `datos/ultima.json` | La última medición completa, video por video |
| `datos/historial.csv` | Una fila por hora: vistas y seguidores de cada red |
| `datos/por_video.csv` | Una fila por hora, por red y por video |

Si una red falla, su casilla queda vacía («sin dato»), nunca en cero, y el motivo queda en `ultima.json`, en `errores`.

## Las llaves

Están en GitHub, en **Settings → Secrets and variables → Actions**. Ahí quedan cifradas: ni GitHub las enseña después de guardarlas. Son once:

`YOUTUBE_API_KEY` · `META_PAGE_TOKEN` · `META_PAGE_ID` · `META_IG_ID` · `TIKTOK_CLIENT_KEY` · `TIKTOK_CLIENT_SECRET` · `TIKTOK_REFRESH_TOKEN` · `TABLERO_CLAVE` · `TABLERO_LLAVE_PUBLICAR` · `ULTRON_URL` · `ULTRON_SITIO_TOKEN`

Las del Worker de Ultron (`SITIO_TOKEN`, `CLAUDE_TOKEN`) están además en Cloudflare (`npx wrangler secret put …` en `ultron-worker/`) y en `films/.env` (`ULTRON_URL`, `ULTRON_SITIO_TOKEN`, `ULTRON_CLAUDE_TOKEN`). Para cambiarlas hay que ponerlas igual en los tres lados.

Nunca se escriben en ningún archivo de este repositorio.

## Si algo falla

- **Quién lanza la medición (desde el 28-nov-2026):** el horario de GitHub (`schedule`) nunca corrió en este repositorio, ni apagándolo y prendiéndolo. Ahora la lanza el **reloj de Cloudflare** del Worker `ultron` (`[triggers] crons` en `ultron-worker/wrangler.toml`, función `disparaMedicion`), con la llave `GITHUB_DISPARO`: una llave de GitHub «ultron-lanzar-medicion» que solo puede lanzar y ver las corridas de este repositorio, guardada en Cloudflare y en `films/.env`. **Vence el 27-nov-2027**: antes de esa fecha hay que crear otra igual (GitHub → Settings → Developer settings → Fine-grained tokens) y guardarla con `npx wrangler secret put GITHUB_DISPARO` dentro de `ultron-worker/`. Si ya hubo una corrida en los últimos 12 minutos, el reloj no lanza otra. La última vez que lanzó queda en el KV como `disparo:ultimo` (`npx wrangler kv key get disparo:ultimo --binding COLA --remote`).

- **Ver las corridas:** pestaña **Actions**. Una palomita verde es que corrió; una equis roja, que no se pudo medir ninguna red (GitHub manda un correo).
- **Correrlo a mano:** Actions → «Medir las cuatro redes» → «Run workflow».
- **Facebook o Instagram sin dato:** casi siempre es que cambió la contraseña de Facebook. Hay que sacar otra vez el permiso (`meta_permiso.js` en la compu) y actualizar `META_PAGE_TOKEN` aquí.
- **TikTok sin dato:** el permiso se venció o TikTok lo cambió. Se da otra vez con `tiktok_permiso.js` en la compu y se actualiza `TIKTOK_REFRESH_TOKEN` aquí.
- **Pausarlo:** Actions → «Medir las cuatro redes» → «···» → «Disable workflow».

## Lo que no mide (queda para una próxima actualización)

Lo que todavía pide navegador: el tiempo promedio y el % que vio completo en TikTok, el público por edad y país de Facebook e Instagram, y los comentarios de Instagram. Los números privados de YouTube se leen en la compu (el permiso ya no vence: la app de Google pasó a producción el 28-nov-2026, con su aviso de privacidad en `estaticos/privacidad.html`).
