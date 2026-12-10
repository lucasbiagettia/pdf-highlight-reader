# Arquitectura

Marginalia es una SPA (React + TypeScript + Vite) sin backend. El visor y el
editor de anotaciones son los de **PDF.js** (`pdfjs-dist` 6.5.438). La
aplicación los orquesta y les añade lo que PDF.js no resuelve: atajos,
selección entre páginas, panel de anotaciones, reconstrucción de texto,
exportación, guardado robusto y Drive.

## Versiones fijadas

| Paquete | Versión |
| --- | --- |
| pdfjs-dist | 6.5.438 |
| react, react-dom | 19.3.1 |
| vite | 8.4.2 |
| @vitejs/plugin-react | 6.3.1 |
| typescript | 6.0.3 |
| vitest | 5.1.2 |
| @playwright/test | 1.65.2 |
| pdf-lib (solo para generar el libro de prueba) | 1.17.1 |
| pypdf (verificación independiente, en `.venv-test`) | 7.3.1 |

## Mapa de módulos

```
src/
  main.tsx                 arranque; registra el service worker (solo en producción)
  App.tsx                  orquestador: estado de la UI, acciones, atajos, pantalla completa
  styles.css               temas (variables CSS), layout, ajustes al CSS de PDF.js

  pdf/
    pdfjs.ts               configuración de PDF.js (worker, cMaps, fuentes, wasm, ICC)
    viewer.ts              carga pdf_viewer.mjs (requiere globalThis.pdfjsLib)
    l10n.ts                textos de PDF.js en español (sin cargar ficheros .ftl)
    ReaderController.ts    núcleo: PDFViewer + editor de anotaciones + navegación
    geometry.ts            QuadPoints, polígonos convexos y unión de fragmentos (puro)
    textExtract.ts         reconstruye el texto subrayado desde la geometría
    outline.ts             índice (/Outlines) → página y posición; ChapterLocator
    annotationMeta.ts      tipos, etiquetas y fechas PDF (puro)
    AnnotationStore.ts     lista unificada: anotaciones del archivo + editores vivos

  save/
    SaveManager.ts         estado de guardado, cola serial, autoguardado, reintentos, recuperación
    localFile.ts           File System Access API y descarga de respaldo
    errors.ts              errores tipados (permiso, sin conexión, conflicto, sesión)

  drive/drive.ts           Google Identity Services + Picker + Drive REST v3
  app/session.ts           DocSession: documento abierto, store y guardado; destinos de escritura
  storage/                 IndexedDB (recientes, copias, recuperación) y LocalStorage (preferencias)
  keyboard/shortcuts.ts    registro de acciones, normalización, conflictos y búsqueda de atajos
  export/exporters.ts      Markdown, TXT, JSON y CSV; filtros y agrupación
  ui/                      componentes de la interfaz (barra, paneles, menús, diálogos)
  util/                    emisor de eventos, debounce, colores
```

## Flujo principal

```
abrir archivo / Drive / reciente
        │ bytes
        ▼
ReaderController.open() ── PDFViewer (virtualizado) + AnnotationEditorUIManager
        │                         │ eventos: página, escala, editores, selección
        ▼                         ▼
DocSession ── AnnotationStore ── panel de anotaciones / exportación
        │
        └── SaveManager ── hash de annotationStorage ≠ último guardado → «pendiente»
                 │  (debounce 2,5 s, cola serial)
                 ▼
         doc.saveDocument() → bytes con actualización incremental
                 │
     ┌───────────┼──────────────┐
     ▼           ▼              ▼
  archivo     Drive (PATCH,  descarga
  (FSA)       mismo fileId)  (copia explícita)
                 │ si falla o mientras hay cambios
                 ▼
         copia de recuperación en IndexedDB
```

## Decisiones clave

### 1. Subrayado con el editor nativo de PDF.js

No dibujamos los subrayados por nuestra cuenta: usamos `HighlightEditor` de
PDF.js. Así heredamos la geometría exacta del texto (zoom, rotación, tamaños
de página), la serialización a `/Highlight` y el deshacer/rehacer.

- El `AnnotationEditorUIManager` queda **siempre en modo HIGHLIGHT**, lo que
  permite subrayar en cualquier momento sin cambiar de herramienta.
- PDF.js subraya automáticamente al soltar el ratón en ese modo. Interceptamos
  `uiManager.highlightSelection` en la instancia: las llamadas que vienen de
  PDF.js (`main_toolbar`) solo se aceptan con el **subrayado continuo** (`H`)
  activo. Las de la aplicación (teclas `1`–`5`, menú flotante) siempre se
  aceptan.
- El **resaltado manual** de PDF.js (a mano alzada) se activa solo con `M`. Un
  `pointerdown` en fase de captura desactiva el dibujo cuando el clic cae en un
  espacio sin texto, para que no se creen trazos por accidente.
- Envolvemos `addEditor`, `removeEditor` y `updateParams` para mantener un
  registro de editores y emitir eventos de cambio al panel y al guardado.
- **Comentarios:** `editor.comment = texto` envuelto en
  `uiManager.addCommands`, así que también se deshacen. PDF.js los serializa en
  `/Contents` con un `/Popup`.

### 2. Selección entre páginas y en varias columnas

`highlightSelection` de PDF.js trabaja con una sola capa de texto. Si la
selección abarca varias páginas:

1. Se divide por `.textLayer`.
2. Cada tramo se recorta a los nodos de texto (`clipRangeToText`, excluyendo
   `.endOfContent`).
3. Se crea un subrayado por página: **una anotación por página**, como pide el
   formato PDF.

En páginas con columnas, el `Range` del DOM ya sigue el orden de contenido, y
los rectángulos salen de `getClientRects()` de cada línea, por lo que no se
cubre la columna vecina.

### 3. Persistencia

`PDFDocumentProxy.saveDocument()` genera en el worker de PDF.js una
**actualización incremental** (`/Prev`) con:

- `/Type /Annot`, `/Subtype /Highlight`
- `/Rect`, `/QuadPoints`, `/C`, `/CA`
- `/CreationDate`
- `/Contents` y `/Popup` cuando hay comentario
- `/AP`, un *appearance stream* con modo de fusión Multiply

Los bytes originales se conservan intactos: texto, enlaces, índice, metadatos y
anotaciones de otros lectores. Las anotaciones que no se tocaron no se
reescriben.

El estado «pendiente» se detecta comparando
`annotationStorage.serializable.hash` con el hash del último guardado
correcto. No hay banderas manuales, así que deshacer hasta el estado guardado
vuelve a «Guardado».

### 4. Texto de los subrayados

Un `/Highlight` no contiene el texto subrayado: `/Contents` es el comentario.
Para mostrar y exportar el fragmento, tanto de anotaciones propias como de
otros lectores, `TextExtractor` lo **reconstruye desde la geometría**:

1. Toma `page.getTextContent()` (posición, fuente y avance de cada tramo).
2. Calcula el centro de cada glifo, midiendo el tramo con `canvas.measureText`
   y escalándolo al avance real, igual que hace la capa de texto de PDF.js.
3. Un glifo pertenece al fragmento si su centro cae dentro de algún
   cuadrilátero de `/QuadPoints`. Los cuadriláteros se reordenan porque cada
   productor escribe las esquinas en un orden distinto.
4. Une los trozos: los saltos de línea se convierten en espacios, los guiones
   visibles se conservan y los guiones blandos se eliminan.

Resultado: `ok`, `partial` (algún cuadrilátero no contiene texto),
`unavailable` o `no-text-layer` (página escaneada). Nunca se inventa texto:
la exportación muestra el aviso correspondiente.

### 5. Guardado robusto (`SaveManager`)

- **Cola serial:** nunca hay dos escrituras a la vez. Las solicitudes que
  llegan durante una escritura se agrupan en **una** escritura posterior.
- **Autoguardado:** 2,5 s después del último cambio, solo hacia destinos que
  no necesitan un gesto del usuario (archivo con permiso concedido o Drive con
  sesión activa).
- **Recuperación:** a los 1,2 s de un cambio, y siempre que una escritura
  falla, se guarda en IndexedDB una copia completa del PDF con las
  anotaciones. Al abrir el mismo documento se ofrece recuperarla.
- **Errores:**
  - Error genérico: reintento con espera creciente (5 s, 15 s, 45 s… hasta
    2 min).
  - Sin conexión: estado «offline» y subida al reconectar.
  - Conflicto: espera la decisión del usuario.
  - Permiso: pide `Ctrl+S`.
- **Conflicto en archivo local:** antes de escribir se compara
  `lastModified`. Si otro programa modificó el archivo, se pregunta antes de
  sobrescribir.
- **Honestidad:** el destino «descarga» siempre termina en el estado «Copia
  descargada», nunca en «Guardado».

### 6. Teclado

- Un único `keydown` en `window`, en fase de captura, traduce cada evento a
  una combinación canónica (`Ctrl+Shift+Z`, `?`, `Space`) y busca la acción en
  un `Map`.
  - La tecla Mayús solo cuenta en letras y teclas con nombre: en `?` o `+` es
    parte de la distribución del teclado.
  - Hay un respaldo por código físico (`Digit1`, `Numpad1`) para teclados
    AZERTY.
- Si el foco está en un campo de texto, un *guard* a nivel de `document`
  detiene la propagación. Así ni la aplicación ni el manejador global de PDF.js
  reaccionan mientras escribes.
- Las preferencias guardan solo las diferencias con los valores por defecto.
  Una lista vacía significa «acción desactivada».

### 7. Pantalla completa

- Se usa `requestFullscreen()` sobre el **contenedor de la aplicación**, no el
  modo presentación de PDF.js. Así, dentro de la pantalla completa siguen
  existiendo la selección de texto, los menús, los paneles superpuestos, los
  diálogos y los atajos.
- La barra de herramientas se oculta. Aparece con `T` o al acercar el puntero
  al borde superior (configurable).
- En Chromium se pide `navigator.keyboard.lock(["Escape"])` para que `Esc`
  cierre paneles en lugar de salir.
- Si la API no existe o falla (iOS Safari, iframes), se usa un **modo
  inmersivo CSS** equivalente.
- Al cambiar de zoom, de modo de vista o de pantalla completa se conserva la
  posición de lectura. Los modos «ajustar al ancho / a la página / a la
  altura» se recalculan al redimensionar.

### 8. Rendimiento

- PDF.js ya virtualiza: solo se renderizan las páginas visibles y un pequeño
  búfer.
- Las miniaturas son perezosas (`IntersectionObserver`, como máximo 120 en
  caché).
- El extractor de texto guarda hasta 60 páginas (LRU).

Medido con `samples/libro-largo-1000.pdf` (1000 páginas, Chromium headless):

| Métrica | Valor |
| --- | --- |
| Primera página visible | ~1,1 s |
| Salto a la página 900 | ~80 ms |
| Lienzos vivos | 2–10 |
| Montículo JS | ~35 MB |

### 9. Temas

El modo sepia y el oscuro se aplican con `filter` CSS sobre los lienzos de las
páginas (`--page-filter`). En el modo oscuro, los subrayados usan
`mix-blend-mode: screen` para seguir siendo legibles. El PDF nunca cambia.

### 10. Drive

`DriveClient` mantiene el token **solo en memoria**. Cada petición pasa por
`request()`:

- Un 401 provoca la renovación del token y un reintento.
- 429 y 5xx se reintentan con espera.
- Un fallo de red se convierte en `OfflineError`.

`update()` compara `md5Checksum`/`version` con lo último visto y, si difieren,
lanza `ConflictError` en lugar de sobrescribir. `create()` (subida multipart)
sirve para «guardar una copia».

## Pruebas

| Capa | Herramienta | Qué cubre |
| --- | --- | --- |
| Unitarias | Vitest (`tests/unit`) | Geometría, atajos, exportadores, fechas, capítulos, cola de guardado |
| Extremo a extremo | Playwright + Chromium (`tests/e2e`) | Flujos reales con ratón y teclado; File System Access simulado en memoria; Google simulado |
| PDF independiente | pypdf (`tests/pdf/inspect_pdf.py`) | Lee el PDF guardado **fuera del navegador** y comprueba el subtipo, el color, QuadPoints, `/Contents`, `/AP`, la actualización incremental y que el índice, los enlaces, los metadatos y las anotaciones previas se conservan |

Los identificadores de almacenamiento (base IndexedDB `active-reader` y claves
`active-reader:*` de LocalStorage) conservan el nombre original del proyecto
para no perder datos guardados.

El objeto `window.__activeReader` (`controller` y `session`) se expone para
que las pruebas consulten el estado interno sin depender de detalles visuales.
