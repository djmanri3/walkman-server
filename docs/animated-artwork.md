# Portadas animadas: servicio Python y catálogo Node

La app resuelve las portadas animadas en tiempo de reproducción mediante un pequeño servicio Python incluido en el repositorio (`server/artwork.py`). El servicio busca el álbum en Apple Music, valida que el vídeo sea una URL HLS de Apple y guarda el resultado en una base de datos SQLite. Los vídeos se reproducen directamente desde el CDN de Apple, por lo que guardar sus URLs no permite reproducirlos sin Internet.

## Integración con la web

- `js/dynamic-albums.js` consulta `/api/animated-artwork?artist=…&album=…` al cambiar de pista.
- En Docker, Nginx publica la API bajo `/api/` y la reenvía al proceso Python en `127.0.0.1:8766` (`nginx/artwork.conf`).
- Si la API no está disponible (por ejemplo en GitHub Pages), la app usa `artwork/catalog.json` como respaldo.
- Si se abre `index.html` con `file://`, se usa `http://127.0.0.1:8766/api/animated-artwork` por defecto. Puedes cambiarlo con `window.WALKMAN_CONFIG.artworkApiUrl` en `config.js`.
- Activa **Ajustes → Personalización → Álbumes dinámicos**. Los álbumes sin animación o cuando no hay respuesta conservan su carátula estática.

## Docker

El `Dockerfile` instala `python3`, copia `server/artwork.py` y `nginx/artwork.conf`, y el entrypoint arranca el servicio antes de Nginx. La caché SQLite se guarda en `ARTWORK_CACHE_PATH` (por defecto `/var/cache/walkman/artwork.sqlite3`).

```sh
docker build -t walkman-server:local .
docker run -d --name walkman-server --restart unless-stopped -p 8081:80 walkman-server:local
```

El servicio usa solo la biblioteca estándar de Python. Para ejecutarlo suelto durante el desarrollo:

```sh
python3 server/artwork.py --host 127.0.0.1 --port 8766 --cache /tmp/walkman-artwork.sqlite3
```

`--api-only` limita el proceso a la API cuando Nginx sirve los archivos estáticos.

## Catálogo para GitHub Pages

GitHub Pages no puede ejecutar el servicio Python, pero sí puede servir un catálogo precalculado. El workflow `.github/workflows/static.yml` ejecuta `tools/build-artwork-catalog.mjs` con Node 22: hace la misma búsqueda en Apple Music, valida las URLs HLS y escribe `artwork/catalog.json`. El servicio Python sigue siendo el que responde en vivo dentro de Docker.

- La lista de álbumes a comprobar está en `artwork/albums.json`.
- Puedes generarla desde la app con **Ajustes → Personalización → Álbumes dinámicos → Exportar lista de álbumes**; descarga `albums.json` con los álbumes de la cola, la biblioteca local y el servidor conectado.
- Para añadir álbumes, edita ese archivo y sube el cambio a `main`; Actions regenera el catálogo y lo publica.
- El workflow también se ejecuta cada lunes y desde **Actions → Deploy static content to Pages** con la opción `refresh_catalog` para forzar una comprobación completa.
- El catálogo se incluye en el service worker para que las portadas ya conocidas funcionen sin conexión.
- Pruebas del generador: `node --test tests/animated-artwork/test-catalog.mjs`.

## Caché y comportamiento

- Un álbum encontrado se reutiliza durante 30 días; uno sin animación, 7 días.
- Las peticiones repetidas se agrupan para no lanzar búsquedas simultáneas del mismo álbum.
- Si Apple no responde, se conserva una URL válida ya conocida. Los fallos transitorios no se guardan como definitivos.
- Los álbumes se normalizan (acentos, mayúsculas, sufijos `Single`/`EP` y colaboraciones) antes de comparar.
