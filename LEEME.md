# Medición de Atomic Castle en la nube

Cada hora, GitHub corre `medir.js` y guarda en `datos/` las vistas y los seguidores de Facebook, Instagram, TikTok y YouTube. No usa la compu ni a Claude, y es gratis.

## Qué hay aquí

| Archivo | Qué es |
|---|---|
| `medir.js` | El programa que mide. Cada red con su entrada oficial, por separado |
| `.github/workflows/medir.yml` | El horario: cada hora, al minuto 7 |
| `datos/ultima.json` | La última medición completa, video por video |
| `datos/historial.csv` | Una fila por hora: vistas y seguidores de cada red |
| `datos/por_video.csv` | Una fila por hora, por red y por video |

Si una red falla, su casilla queda vacía («sin dato»), nunca en cero, y el motivo queda en `ultima.json`, en `errores`.

## Las llaves

Están en GitHub, en **Settings → Secrets and variables → Actions**. Ahí quedan cifradas: ni GitHub las enseña después de guardarlas. Son siete:

`YOUTUBE_API_KEY` · `META_PAGE_TOKEN` · `META_PAGE_ID` · `META_IG_ID` · `TIKTOK_CLIENT_KEY` · `TIKTOK_CLIENT_SECRET` · `TIKTOK_REFRESH_TOKEN`

Nunca se escriben en ningún archivo de este repositorio.

## Si algo falla

- **Ver las corridas:** pestaña **Actions**. Una palomita verde es que corrió; una equis roja, que no se pudo medir ninguna red (GitHub manda un correo).
- **Correrlo a mano:** Actions → «Medir las cuatro redes» → «Run workflow».
- **Facebook o Instagram sin dato:** casi siempre es que cambió la contraseña de Facebook. Hay que sacar otra vez el permiso (`meta_permiso.js` en la compu) y actualizar `META_PAGE_TOKEN` aquí.
- **TikTok sin dato:** el permiso se venció o TikTok lo cambió. Se da otra vez con `tiktok_permiso.js` en la compu y se actualiza `TIKTOK_REFRESH_TOKEN` aquí.
- **Pausarlo:** Actions → «Medir las cuatro redes» → «···» → «Disable workflow».

## Lo que no mide (queda para una próxima actualización)

Lo que todavía pide navegador: el tiempo promedio y el % que vio completo en TikTok, el público por edad y país de Facebook e Instagram, y los comentarios de Instagram. Los números privados de YouTube se leen en la compu, porque ese permiso se vence cada 7 días.
