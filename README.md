# Mi biblioteca

Biblioteca personal en forma de app web instalable (PWA). Guarda tus libros, citas y notas. Tiene un listado tradicional y una estantería ilustrada donde acomodas los libros arrastrándolos. También incluye resúmenes de lo que lees y recomendaciones.

- **En la PC (editor):** agregas, editas y acomodas todo. Los datos se guardan en el navegador de esa PC.
- **En el celular (solo lectura):** ves la estantería, las fichas, las citas y el resumen, aunque no tengas internet.
- **Publicar:** un botón en la PC sube los cambios a este repositorio. Uno o dos minutos después el celular ya los ve.

No necesita servidor, base de datos ni instalar nada: son archivos estáticos para GitHub Pages.

---

## 1. Subir la app a GitHub

1. En GitHub, crea un repositorio **público** llamado, por ejemplo, `biblioteca`. Con la cuenta gratuita, GitHub Pages solo funciona en repositorios públicos.
2. En el repositorio, entra a **Add file → Upload files** y arrastra **todo el contenido** de esta carpeta (no la carpeta en sí). Incluye el archivo `.nojekyll`: si tu sistema lo oculta, actívalo para ver archivos ocultos.
3. Pulsa **Commit changes**.
4. Entra a **Settings → Pages**. En *Build and deployment* elige **Deploy from a branch**, rama **main** y carpeta **/ (root)**. Pulsa **Save**.
5. Espera uno o dos minutos. Tu biblioteca quedará en `https://TU-USUARIO.github.io/biblioteca/`.

## 2. Empezar en tu PC

1. Abre esa dirección en tu PC (Chrome o Edge son los más cómodos).
2. Pulsa **Empezar en este dispositivo**. Desde ese momento esa PC es el editor.
3. Agrega tus libros:
   - **Agregar libro:** busca por título, autor o ISBN. Al elegir un resultado se llenan los datos y la portada. Si la portada no es la de tu edición, usa **Buscar portadas** (muestra las de todas las ediciones) o **Subir foto de la portada** para fotografiar la tuya y recortarla.
   - **Importar lista:** para registrar de una vez los libros que ya tienes. Escribe uno por línea (`Título - Autor` o el ISBN), revisa las coincidencias y agrégalos todos.
4. Opcional: en el navegador, usa **Instalar aplicación** (el ícono en la barra de direcciones) para abrirla como una app.

## 3. Publicar para verla en el celular

Se configura una sola vez:

1. En GitHub, abre **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Ponle un nombre y una fecha de vencimiento. En **Repository access** elige **Only select repositories** y marca solo `biblioteca`.
3. En **Permissions → Repository permissions**, da a **Contents** el permiso **Read and write**.
4. Genera el token y cópialo.
5. En la app: **Ajustes → Publicar en GitHub**. Escribe tu usuario, el repositorio (`biblioteca`), la rama (`main`) y pega el token. Pulsa **Guardar y probar conexión**.

A partir de ahí, cuando tengas cambios aparecerá arriba el botón **Publicar cambios**. Cada publicación es un commit en el repositorio, así que también te sirve de historial y de respaldo.

El token se guarda solo en el navegador de tu PC y nunca se publica.

## 4. En el celular

Abre la misma dirección y, en el menú del navegador, elige **Agregar a pantalla de inicio**. Se abrirá como una app, en modo lectura. Después de abrirla una vez con internet, funciona sin conexión.

---

## Copias de seguridad

Los datos de la PC viven en el navegador. Si borras los datos de navegación, se pierden. Tienes dos respaldos:

- **Lo publicado en GitHub.** Si cambias de PC o borras el navegador, abre la app, pulsa **Empezar en este dispositivo** y se copiará la última versión publicada.
- **Ajustes → Descargar copia.** Descarga un archivo `.json` con todo, portadas incluidas. Guárdalo en tu Drive de vez en cuando. Se restaura con **Restaurar desde un archivo**.

Edita desde un solo dispositivo. Si editas en dos y publicas desde ambos, lo último que publiques reemplaza lo anterior.

## Privacidad

El sitio de GitHub Pages es público: cualquiera que tenga el enlace puede ver tu biblioteca. La app pide a los buscadores que no la indexen, pero eso no la vuelve privada. Si no quieres que se vean tus notas personales, desactiva **Publicar también mis notas personales** en Ajustes. Así las notas solo quedan en tu PC.

## Búsqueda de libros y recomendaciones

- Los datos y portadas vienen de **Open Library**, gratis y sin registro. En libros en español a veces falta información o la portada es de otra edición. Siempre puedes corregirla a mano o subir tu foto.
- Opcional: en **Ajustes → Búsqueda de libros** puedes agregar una clave gratuita de **Google Books**, que suele tener más ediciones en español.
- Las recomendaciones de **Descubrir** salen de tus géneros, autores y calificaciones. «De tu propio estante» funciona sin internet. «Para descubrir» consulta Open Library. Úsalas como punto de partida.

## Actualizar la app

Si cambias archivos de la app (no los de `data/`), abre `sw.js` y sube el número de `VERSION` (por ejemplo, `v1.0.1`). Así los dispositivos descargan la versión nueva. Los datos de tu biblioteca no se tocan.

## Probarla en tu PC sin GitHub

Desde esta carpeta, en una terminal:

```bash
python -m http.server 8000
```

Abre `http://localhost:8000`. Abrir `index.html` con doble clic no funciona: los navegadores bloquean los módulos de JavaScript desde archivos locales.

## Estructura

```
index.html            entrada de la app
manifest.webmanifest  datos para instalarla
sw.js                 funcionamiento sin internet
css/styles.css        estilos (incluida la estantería)
js/                   código: datos (store.js), publicación (github.js), búsqueda (api.js)…
js/views/             pantallas: estante, biblioteca, ficha, citas, resumen, descubrir, ajustes…
data/library.json     la biblioteca publicada (la escribe la app al publicar)
data/covers/          portadas publicadas
fonts/, vendor/       fuentes y librerías incluidas, para no depender de internet
```

## Créditos

- Datos de libros: [Open Library](https://openlibrary.org) (Internet Archive) y, opcionalmente, Google Books.
- [SortableJS](https://github.com/SortableJS/Sortable) para arrastrar y soltar (licencia MIT).
- Iconos de [Lucide](https://lucide.dev) (licencia ISC).
- Fuentes Alegreya, Alegreya Sans y Barlow Condensed (SIL Open Font License).
