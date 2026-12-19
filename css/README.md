# Organización de estilos

`styles.css` es el punto de entrada que carga `index.html`. Importa los archivos
en el orden de la cascada original; conserva ese orden al añadir estilos.

- `shared/`: estilos base de la aplicación, componentes compartidos y efectos.
- `modern/`: biblioteca de Modern, compartida con Classic. El reproductor Modern
  usa los estilos base de `shared/base.css`.
- `classic/`: reproductor Classic y sus adaptaciones de pantalla.
- `z1/`: reproductor (`player.css`) y apariencia de la aplicación (`app.css`).
- `music/`: tema Sony Music y sus fondos opcionales (`artwork.css`).
- `ericsony/`: tema EricSony.
- `walkmanhires/`: tema Walkman Hi-Res, cola, biblioteca y pantalla de casete.

Los temas reutilizan componentes comunes, por lo que sus hojas se cargan siempre.
Las rutas de imágenes en estas subcarpetas parten de `../../images/`.
Añade cualquier hoja nueva a `SHELL_ASSETS` en `sw.js` para mantener su uso sin
conexión.

- `ps3/`: tema PS3, fondo animado, reproductor y biblioteca XMB.

- `mediago/`: tema Media Go inspirado en PSP, ondas azules, carrusel y cola.

- `shared/visual-performance.css`: límites de efectos en móvil y pausa de fondos decorativos.
