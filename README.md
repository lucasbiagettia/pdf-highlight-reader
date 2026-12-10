<div align="center">

<img src="public/icons/icon.svg" width="96" alt="Logo de Marginalia" />

# Marginalia

**Leé, subrayá y anotá libros en PDF desde el teclado, con tus notas guardadas dentro del propio PDF.**

*An active-reading PDF app: keyboard-first highlighting, distraction-free fullscreen and native annotations saved inside the PDF. UI in Spanish.*

[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-2ea44f)](LICENSE)
![PDF.js](https://img.shields.io/badge/PDF.js-6.5-e66000)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6)
![Sin backend](https://img.shields.io/badge/backend-ninguno-555)

<img src="docs/screenshots/lectura-y-anotaciones.png" alt="Marginalia: libro con subrayados de colores y el panel de anotaciones" width="900" />

</div>

---

Las *marginalia* son las notas que los lectores escriben en los márgenes de los
libros. Esta app hace lo mismo con tus PDF:

- Elegís un fragmento y pulsás `1`–`5` para subrayarlo de color.
- Tus subrayados y comentarios se guardan como **anotaciones PDF estándar**,
  dentro del propio archivo.
- Cuando abrís ese archivo en Acrobat, Okular, Edge, Chrome o Firefox, tus
  marcas siguen ahí.

Es gratis y no tiene cuentas, servidores ni rastreo: todo ocurre en tu
navegador.

## Por qué Marginalia

- **Subrayado preciso con el teclado.** Seleccionás texto y pulsás `1`–`5`
  (amarillo, verde, azul, rojo, violeta). Funciona en selecciones de varias
  líneas, entre dos páginas, en columnas y en páginas giradas.
- **Pantalla completa de verdad.** `F` oculta todo menos el libro, y aun así
  podés subrayar, comentar, buscar, cambiar a dos páginas y guardar.
- **Tus notas viven en el PDF.** Se guardan como `/Highlight` con
  `/QuadPoints`, color, comentario y apariencia. No hay base de datos aparte,
  no se rasteriza el documento y se conservan el texto, los enlaces, el índice
  y las anotaciones que ya tenía.
- **Exportá lo que subrayaste** a Markdown, TXT, JSON, CSV o al portapapeles,
  agrupado por capítulo, color o página. El texto se reconstruye desde la
  geometría de cada subrayado, incluso en los que se hicieron con otros
  lectores.
- **Pensado para libros largos.** Abre libros de 1000 páginas en
  aproximadamente un segundo. Tiene índice, miniaturas, búsqueda e historial
  de navegación, y recuerda la página, el zoom y el modo de vista de cada libro.
- **Atajos para todo y personalizables**, con detección de conflictos.
- **Tres temas: claro, sepia y oscuro.** Solo cambian la pantalla, nunca tu
  archivo.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/pantalla-completa-dos-paginas.png" alt="Pantalla completa a dos páginas en tema sepia" /><br /><sub><b>Pantalla completa a dos páginas</b> (tema sepia)</sub></td>
    <td width="50%"><img src="docs/screenshots/tema-oscuro.png" alt="Tema oscuro con el menú de colores sobre una selección" /><br /><sub><b>Tema oscuro</b> y menú rápido sobre la selección</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/exportar.png" alt="Diálogo de exportación con vista previa en Markdown" /><br /><sub><b>Exportación</b> con vista previa</sub></td>
    <td width="50%"><img src="docs/screenshots/inicio.png" alt="Pantalla de inicio" /><br /><sub><b>Inicio</b>: arrastrá un PDF o abrilo con <code>Ctrl+O</code></sub></td>
  </tr>
</table>

## Empezar en 2 minutos

Necesitás [Node.js](https://nodejs.org) 22 o posterior.

```bash
git clone https://github.com/lucasbiagettia/marginalia.git
cd marginalia
npm install
npm run dev
```

Abrí <http://localhost:5173> y probá con el botón **PDF de prueba**: es un
libro corto con capítulos, columnas, páginas giradas y anotaciones previas.
También podés arrastrar tu propio PDF a la ventana.

### Icono en el escritorio (Linux)

```bash
npm run install:desktop
```

Crea el icono **Marginalia** en el escritorio y en el menú de aplicaciones.
Al abrirlo, arranca el servidor local si hace falta y abre la app en su propia
ventana, sin pestañas.

- **Si usás Brave**, la ventana usa un perfil exclusivo de Marginalia con la
  escritura de archivos activada, así que `Ctrl+S` guarda en el mismo PDF.
  Tu Brave habitual no se modifica.
- **Para detener el servidor**, usá la opción «Detener el servidor local» del
  menú de aplicaciones.
- **Para usar otro navegador**, definí `MARGINALIA_BROWSER`, por ejemplo
  `microsoft-edge-stable`.

## Lo esencial del teclado

| Tecla | Acción |
| --- | --- |
| `1`–`5` | Con texto seleccionado: subrayar con ese color. Sin selección: elegir el color activo |
| `H` | Subrayado continuo: cada selección se subraya sola |
| `C` | Comentar la selección o el subrayado |
| `F` | Pantalla completa |
| `D` | Una o dos páginas |
| `I` · `A` | Índice · panel de anotaciones |
| `Ctrl+S` | Guardar (después se activa el autoguardado) |
| `Ctrl+Z` · `Ctrl+Shift+Z` | Deshacer · rehacer |
| `E` | Exportar |
| `?` | Todos los atajos |

La lista completa y cómo personalizarla están en
[KEYBOARD_SHORTCUTS.md](KEYBOARD_SHORTCUTS.md).

## Guardar: cómo funciona en cada navegador

Marginalia guarda con `saveDocument()` de PDF.js como una *actualización
incremental*: agrega tus anotaciones al final del archivo sin tocar los bytes
originales. Si la pestaña se cierra antes de guardar, al volver a abrir el
documento te ofrece recuperar los cambios.

| Navegador | `Ctrl+S` |
| --- | --- |
| **Edge, Chrome** y otros Chromium | Guarda en el mismo archivo, con autoguardado |
| **Brave** | Igual que Chromium si usás el icono de escritorio o activás `brave://flags/#file-system-access-api`. Si no, descarga una copia |
| **Firefox, Safari** | Descarga una copia anotada: estos navegadores no permiten sobrescribir archivos locales |

En todos los casos, el indicador de la barra superior dice exactamente qué
pasó («Guardado», «Copia descargada», «Cambios pendientes», etc.).

## Privacidad

Tus libros no salen de tu computadora. No hay servidor propio, analítica ni
cuentas.

| Qué | Dónde |
| --- | --- |
| Subrayados y comentarios | Dentro del PDF |
| Preferencias, atajos y página por libro | Almacenamiento local del navegador |
| Copia de recuperación de cambios sin guardar | Almacenamiento local del navegador |

Google Drive es opcional y usa el permiso mínimo (`drive.file`): solo accede a
los archivos que elegís vos.

## Google Drive (opcional)

Podés abrir un PDF de Drive y guardar los subrayados en el mismo archivo, con
autoguardado y detección de cambios hechos desde otro dispositivo. Requiere
tus propias credenciales de Google Cloud (gratuitas): copiá `.env.example` en
`.env.local` y seguí [GOOGLE_DRIVE_SETUP.md](GOOGLE_DRIVE_SETUP.md).

> [!NOTE]
> La integración con Drive está probada con simulaciones de las APIs de
> Google, pero todavía no con cuentas reales. El plan para validarla y
> publicarla está en [NEXT_STEPS.md](NEXT_STEPS.md).

## Desarrollo

```bash
npm run test:setup   # una vez: entorno Python con pypdf y Chromium para Playwright
npm run test:all     # typecheck, pruebas unitarias y de extremo a extremo
npm run build        # build de producción en dist/ (PWA)
```

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en <http://localhost:5173> |
| `npm test` | Pruebas unitarias (Vitest) |
| `npm run test:e2e` | Pruebas de extremo a extremo (Playwright + Chromium) |
| `npm run test:pdf -- archivo.pdf` | Inspecciona un PDF con pypdf: anotaciones, colores, QuadPoints, índice y metadatos |
| `npm run gen:sample` · `gen:large` | Regeneran el libro de prueba · crean uno de 1000 páginas |

**Cómo se prueba.** Las pruebas de extremo a extremo subrayan con el mouse y
el teclado reales, guardan el PDF, lo verifican con **pypdf** en un proceso
aparte, lo reabren y exportan. También cubren casos límite: selección entre
páginas, páginas giradas o apaisadas y dos columnas.

Además, los PDF guardados se revisaron con **qpdf** y se renderizaron con
**poppler** (el motor de Okular) y **PDFium** (el de Chrome, Edge y Brave).

**Cómo está hecho.** La app es React + TypeScript + Vite sobre el visor y el
editor de anotaciones de [PDF.js](https://mozilla.github.io/pdf.js/). Los
detalles están en [ARCHITECTURE.md](ARCHITECTURE.md).

## Limitaciones conocidas

- **PDF escaneados.** Avisa que necesitan OCR (no incluye uno). Podés marcarlos
  a mano alzada con `M`.
- **`Esc` en pantalla completa.** En Chromium, una pulsación corta cierra
  paneles y mantenerla unos 2 segundos sale de la pantalla completa. También
  podés salir con `F`.
- **Atajos reservados.** Hay combinaciones que el navegador no cede, como
  `Ctrl+W` o `Ctrl+T`. El editor de atajos lo advierte.
- **Selecciones entre páginas.** Crean una anotación por página, así que
  deshacer requiere un `Ctrl+Z` por cada una.

## Qué sigue

En [NEXT_STEPS.md](NEXT_STEPS.md) está el plan para publicar Marginalia online
y conectar Google Drive con cuentas reales.

## Licencia

[MIT](LICENSE). Usa [PDF.js](https://github.com/mozilla/pdf.js) de Mozilla
(Apache-2.0).
