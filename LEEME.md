# App de inspecciones de alcantarillado — instrucciones para informática

Versión 1.0 · diciembre de 2026

## Qué es

Una aplicación web instalable (PWA) para rellenar en tablet o móvil Android, y también en PC, la plantilla de inspección de alcantarillado de unifamiliares o edificios. El resultado es un PDF con el formato de la plantilla: datos, croquis a mano alzada, firma dibujada y fotos al final. También genera un Excel con los datos. Una vez instalada, funciona sin conexión.

No tiene servidor ni base de datos. Son archivos estáticos (HTML, JavaScript e imágenes) y todo se procesa en el dispositivo.

## Resumen de lo que hay que hacer

1. Publicar esta carpeta en una dirección HTTPS de la empresa.
2. Abrir esa dirección con Chrome en cada tablet o móvil e instalar la app.
3. Opcional: distribuirla desde Intune.

## 1. Publicación

- **HTTPS es obligatorio.** Sin HTTPS no se puede instalar ni funciona sin conexión.
- **Vale cualquier servidor de archivos estáticos:** IIS, Apache, Nginx, Azure Static Web Apps o el sitio web estático de Azure Storage.
- **Copiar la carpeta tal cual.** Puede ir en una subruta (por ejemplo `https://servidor/inspecciones/`), porque todas las rutas son relativas.
- **Tipos MIME:** `.webmanifest` como `application/manifest+json` y `.js` como `text/javascript`. IIS no suele traer `.webmanifest` dado de alta.
- **Recomendado:** servir `sw.js` con `Cache-Control: no-cache` para que las tablets detecten las actualizaciones.
- **Si usáis política de seguridad de contenido (CSP), basta con:** `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:`. La app no llama a ningún servicio externo. La única excepción es el botón «Ver en Catastro», que abre www1.sedecatastro.gob.es en el navegador.
- **SharePoint u OneDrive normalmente no sirven** para publicarla, porque descargan los .html en vez de abrirlos.
- **Si la publicáis detrás de un inicio de sesión,** comprobad que `sw.js` y `manifest.webmanifest` cargan después de iniciar sesión. Las redirecciones de autenticación pueden impedir la instalación.

## 2. Instalación en tablets y móviles

1. Con conexión, abrir la dirección en Chrome.
2. Ir al menú ⋮ y pulsar «Instalar aplicación» (o «Añadir a pantalla de inicio»). La propia app también muestra un botón «Instalar».
3. Abrirla una vez con conexión. A partir de ahí funciona sin datos.

Si usáis Intune con Google Play administrado, se puede publicar como «aplicación web» y asignarla a los dispositivos.

Las fotos se hacen con la app de cámara del sistema. Hay que permitir el acceso a la cámara si el dispositivo lo pide.

## 3. Actualizaciones

1. Sustituir los archivos.
2. **Cambiar el valor `VERSION` en `sw.js`** (por ejemplo `inspecciones-v1.0.1`). Si no se cambia, las tablets siguen usando la versión que tienen guardada.
3. Al abrir la app con conexión, el operario verá «Hay una versión nueva → Actualizar».

Si cambian la plantilla PDF o los campos, hay que regenerar `js/plantilla.js` y `js/schema.js` con `herramientas/gen_schema.py` (ver más abajo).

## 4. Datos y protección de datos

- **Dónde se guardan:** en el almacenamiento del navegador del propio dispositivo (IndexedDB). No se envían a ningún servidor ni a terceros.
- **Sin sincronización ni copia automática.** No hay sincronización entre dispositivos ni copia en la nube. La copia es el PDF o el Excel que el operario guarda en OneDrive o Teams con el botón «Compartir».
- **Cuándo se pierden.** Si se borran los datos de Chrome, se desinstala la app o se restablece la tablet, se pierden las inspecciones que no se hayan exportado. Para reducir este riesgo, la app pide al navegador almacenamiento persistente.
- **Datos personales.** Incluyen nombre y teléfono de contacto y dirección. Los dispositivos deberían estar gestionados, con bloqueo de pantalla y cifrado. Conviene revisarlo con el delegado de protección de datos.
- **La firma es una imagen manuscrita, no una firma electrónica con certificado.** Si se necesita firma con certificado, el PDF se firma después (app de la FNMT o @firma).

## 5. Qué está probado y qué falta

- **Probado** en Chrome de escritorio, simulando una tablet (1280×800) y un móvil (412×860):
  - rellenar los campos;
  - croquis (lápiz, línea, flecha, texto, borrar, pantalla completa);
  - fotos, incluida una foto girada por EXIF;
  - firma;
  - PDF (observaciones largas que continúan en otra página y numeración de páginas);
  - Excel;
  - recargar sin perder datos;
  - funcionamiento sin conexión;
  - uso abriendo `index.html` como archivo.
- **Falta probar en una Samsung real:**
  - presión del S Pen y modo «Solo lápiz»;
  - la cámara;
  - la instalación;
  - compartir a OneDrive.
- **Enlace al Catastro.** En Mijas usa la dirección con código de provincia y municipio. En otros municipios usa solo la referencia catastral; esto no está probado.
- **No probado** en iPhone ni iPad.

## 6. Contenido de la carpeta

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Pantallas y estilos |
| `manifest.webmanifest`, `icons/` | Datos de instalación e iconos |
| `sw.js` | Guarda la app en el dispositivo para usarla sin conexión |
| `js/app.js` | Lógica: lista, formulario, fotos, guardado, exportación |
| `js/pad.js` | Dibujo del croquis y de la firma |
| `js/pdfgen.js` | Generación del PDF sobre la plantilla |
| `js/xlsx.js` | Generación del Excel |
| `js/schema.js` | Campos, etiquetas y posición en la plantilla (generado) |
| `js/plantilla.js` | Plantilla PDF sin campos, en base64 (generado) |
| `lib/pdf-lib.min.js` | Librería pdf-lib 1.17.1 (licencia MIT, `lib/LICENSE.md`) |
| `herramientas/` | Script para regenerar `schema.js` y `plantilla.js` a partir de la plantilla PDF rellenable |

Para regenerar los dos archivos: `python3 gen_schema.py` dentro de `herramientas/`. Necesita Python 3 con pikepdf y usa `pc.pdf` y `pc_fields.json`. Después hay que copiar `www/js/*.js` a `js/`.

## 7. Prueba rápida en un PC sin publicarla

Descomprimir y abrir `index.html` con Chrome o Edge. Sirve para rellenar y generar el PDF y el Excel. En este modo no se instala ni funciona sin conexión.

## Guía rápida para operarios

1. **Nueva inspección.** Rellena las secciones. Todo se guarda solo, en el dispositivo.
2. **Croquis.**
   - «Ampliar» abre el croquis a pantalla completa.
   - Con el S Pen, el lápiz dibuja y el dedo desplaza la página.
   - Rojo para fecales, azul para pluviales, y la flecha para el sentido del agua.
   - Se puede poner de fondo una captura del Catastro o de un plano.
3. **Fotos.** «Hacer foto» o «Añadir de la galería», con una descripción en cada una.
4. **Cierre.** Rellena operario y firma, pulsa «Generar PDF» y luego «Compartir» para guardarlo en OneDrive.
5. **Registro Excel.** En la pantalla de inicio, «Registro Excel» exporta todas las inspecciones del dispositivo.
