# Próximos pasos

Este documento es el plan para llevar Marginalia de «funciona en mi
computadora» a **una app online que cualquiera puede usar**, con **Google
Drive conectado de verdad**.

Está ordenado por fases. Cada fase deja algo usable y se puede hacer sola.

| Fase | Resultado | Esfuerzo estimado |
| --- | --- | --- |
| [1. Publicar online](#fase-1--publicar-online) | Marginalia en una URL pública, con HTTPS y despliegue automático | ½ día |
| [2. Drive para uso personal](#fase-2--google-drive-para-uso-personal) | Drive funcionando en la versión online para vos y hasta 100 personas de prueba | ½ día |
| [3. Validar Drive con cuentas reales](#fase-3--validar-drive-con-cuentas-reales) | La lista de pruebas manuales que hoy falta (Drive solo se probó con simulaciones) | ½ día |
| [4. Drive para todo el mundo](#fase-4--drive-para-todo-el-mundo) | Cualquier persona puede conectar su Drive, sin la pantalla de «app no verificada» | 1–2 semanas, sobre todo de espera |
| [5. Mejoras opcionales](#fase-5--mejoras-opcionales) | «Abrir con Marginalia» desde Drive, inglés, OCR, app de escritorio | Variable |

---

## Punto de partida

Lo que ya está resuelto y no hay que rehacer:

- **Es una SPA estática, sin backend.** `npm run build` genera `dist/`, que
  se puede servir desde cualquier hosting estático.
- **Ya es una PWA.** Tiene `manifest.webmanifest` y `sw.js`, que guarda la
  app para usarla sin conexión. Se puede «instalar» desde el navegador.
- **Drive ya está implementado** en `src/drive/drive.ts`:
  - autenticación con Google Identity Services y alcance `drive.file`;
  - selector oficial (Google Picker);
  - guardado en el mismo `fileId` con autoguardado;
  - detección de conflictos, reintentos y renovación del token;
  - el token vive solo en memoria.
- **Las credenciales de Google son identificadores públicos**
  (`VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_API_KEY`, `VITE_GOOGLE_APP_ID`) y se
  leen al compilar. No hay ningún *client secret*.

Lo que **no** está validado: Drive contra cuentas reales de Google (fase 3).

---

## Fase 1 — Publicar online

### 1.1 Elegir hosting

| Opción | URL | Ventajas | Cuidado |
| --- | --- | --- | --- |
| **Cloudflare Pages** (recomendada) | `marginalia.pages.dev` o dominio propio | Gratis, CDN global, permite cabeceras HTTP propias (`_headers`), *preview* por cada PR | Hay que crear la cuenta y conectar el repo |
| **GitHub Pages** | `lucasbiagettia.github.io/marginalia/` | Todo queda en GitHub | Sirve la app en un **subdirectorio** (ver 1.2) y no permite cabeceras HTTP propias |
| **Netlify / Vercel** | `*.netlify.app` / `*.vercel.app` | Igual de simples que Cloudflare | Límites del plan gratuito |

Un **dominio propio** (por ejemplo `marginalia.app`, unos USD 10–20 al año) no
es obligatorio, pero simplifica la fase 4: Google exige verificar la propiedad
del dominio para publicar la app de Drive.

### 1.2 Que la app funcione en un subdirectorio (solo GitHub Pages)

Hoy la app asume que vive en la raíz (`/`). El código ya usa
`import.meta.env.BASE_URL` para PDF.js, el libro de prueba y el registro del
service worker, pero quedan rutas absolutas:

| Archivo | Qué cambiar |
| --- | --- |
| `vite.config.ts` | `base: process.env.BASE_PATH ?? "/"`, para compilar con `BASE_PATH=/marginalia/` |
| `index.html` | `href="/icons/…"` y `href="/manifest.webmanifest"` → rutas relativas (`icons/…`) o `%BASE_URL%` |
| `public/manifest.webmanifest` | `start_url`, `scope` e `icons[].src` → relativos (`"./"`, `"icons/icon.svg"`) |
| `public/sw.js` | `"/"`, `"/assets/"`, `"/pdfjs/"` e `"/icons/"` están fijos. Hay que calcularlos desde `self.registration.scope` |

Con Cloudflare Pages, Netlify o un dominio propio la app vive en la raíz y
este paso se puede saltear.

### 1.3 Despliegue automático con GitHub Actions

Conviene agregar dos workflows: uno que corre las pruebas en cada push y PR, y
otro que publica `main`. Esqueleto para GitHub Pages (revisá las versiones
vigentes de cada *action* antes de usarlo):

```yaml
# .github/workflows/deploy.yml
name: CI y despliegue
on:
  push: { branches: [main] }
  pull_request:
permissions: { contents: read, pages: write, id-token: write }
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run test:setup      # pypdf + Chromium
      - run: npm run test:all
  deploy:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: { name: github-pages, url: "${{ steps.deploy.outputs.page_url }}" }
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run build
        env:
          BASE_PATH: /marginalia/
          VITE_GOOGLE_CLIENT_ID: ${{ vars.VITE_GOOGLE_CLIENT_ID }}
          VITE_GOOGLE_API_KEY:   ${{ vars.VITE_GOOGLE_API_KEY }}
          VITE_GOOGLE_APP_ID:    ${{ vars.VITE_GOOGLE_APP_ID }}
      - uses: actions/upload-pages-artifact@v3
        with: { path: dist }
      - id: deploy
        uses: actions/deploy-pages@v4
```

Notas:

- Las tres `VITE_GOOGLE_*` van como **variables** del repositorio (*Settings →
  Secrets and variables → Actions → Variables*). Son públicas por diseño:
  terminan dentro del JavaScript publicado. Sin ellas la app compila igual, en
  modo local.
- Las pruebas de extremo a extremo levantan su propio servidor en el puerto
  5174, así que no hace falta configurar nada más en CI.

### 1.4 Service worker y actualizaciones

- **Versionar la caché en cada despliegue.** Hoy se llama `marginalia-v1`, fija
  en `public/sw.js`. Conviene inyectar el hash del commit al compilar.
- **Avisar que hay una versión nueva.** Cuando el SW detecta una actualización,
  mostrar «Hay una versión nueva · Recargar» en lugar de esperar a que el
  usuario cierre todas las pestañas.

### 1.5 Cabeceras de seguridad (Cloudflare, Netlify, Vercel)

Ejemplo de archivo `public/_headers` para Cloudflare Pages o Netlify. Los
dominios de Google solo hacen falta si Drive está activo:

```
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' https://accounts.google.com https://apis.google.com; connect-src 'self' https://www.googleapis.com https://accounts.google.com; frame-src https://accounts.google.com https://docs.google.com https://drive.google.com; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; font-src 'self' data:
  Referrer-Policy: strict-origin-when-cross-origin
  X-Content-Type-Options: nosniff
  Permissions-Policy: camera=(), microphone=(), geolocation=()
/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

**Probá la CSP en un *preview* antes de pasarla a producción.** PDF.js usa
*workers*, *blobs* y WebAssembly, y algunos PDF necesitan `wasm-unsafe-eval`
en `script-src`.

### 1.6 Qué cambia para quien usa la versión online

- **Guardar sobre el archivo original.** Funciona en Edge y Chrome. En Brave
  requiere activar `brave://flags/#file-system-access-api`: el truco del perfil
  propio del icono de escritorio solo existe en local. Firefox y Safari
  descargan una copia.
  - **Mejora sugerida:** detectar Brave (`navigator.brave`) y mostrar una vez
    un aviso con esas instrucciones.
- **Instalar como app.** Con HTTPS, Chrome, Edge y Brave ofrecen «Instalar
  Marginalia», que abre una ventana propia como el icono de escritorio local.
  Vale la pena explicarlo en la pantalla de inicio.
- **Datos por origen.** Los recientes, las preferencias y las copias de
  recuperación se guardan por origen: los de `localhost:5173` no aparecen en la
  versión online. Una opción para más adelante: exportar e importar las
  preferencias desde Configuración.

### 1.7 Checklist de la fase 1

- [ ] Hosting elegido. Si es GitHub Pages: Settings → Pages → Source:
      *GitHub Actions*.
- [ ] Rutas relativas (1.2), si corresponde.
- [ ] Workflow de CI y despliegue (1.3).
- [ ] Cabeceras `_headers` (1.5), si el hosting las admite.
- [ ] Prueba manual en la URL pública:
  - [ ] Abrir el PDF de prueba, subrayar con `1`–`5`, `F` y `D`.
  - [ ] Abrir un PDF propio, `Ctrl+S` y verificar que se sobrescribió.
  - [ ] Recargar sin conexión: la app abre gracias al service worker.
- [ ] Link a la versión online en el README.

---

## Fase 2 — Google Drive para uso personal

Objetivo: que vos (y hasta 100 cuentas de prueba) puedan usar Drive en la
versión online. El paso a paso de Google Cloud ya está en
[GOOGLE_DRIVE_SETUP.md](GOOGLE_DRIVE_SETUP.md). Para la versión publicada,
cambia lo siguiente:

1. **Orígenes autorizados del Client ID.** Agregá la URL pública, por ejemplo
   `https://lucasbiagettia.github.io` (el origen es solo esquema + host, sin
   `/marginalia/`) o `https://marginalia.pages.dev`. Dejá también
   `http://localhost:5173` para desarrollo.
2. **Restricciones de la API key.** Agregá la URL pública con comodín, por
   ejemplo `https://lucasbiagettia.github.io/marginalia/*`, y dejá la key
   restringida a la *Google Picker API*.
3. **Variables en GitHub.** Cargá las tres `VITE_GOOGLE_*` como variables del
   repositorio (1.3) y volvé a desplegar.
4. **Consentimiento en modo Testing.** Agregá como *test users* a las personas
   que quieras invitar (máximo 100). Las demás verán «acceso bloqueado» hasta
   la fase 4.

Con esto, el botón «Google Drive» deja de decir «(configurar)» y abre el
selector de Google.

---

## Fase 3 — Validar Drive con cuentas reales

Hoy Drive solo está probado con simulaciones (`tests/e2e/drive.spec.ts`), que
interceptan Google Identity Services, el Picker y la API REST. Antes de
anunciarlo hay que recorrer esta lista **con una cuenta real**, en Chrome, Edge
y Brave:

| # | Prueba | Resultado esperado |
| --- | --- | --- |
| 1 | Abrir desde Drive un PDF propio | Se abre; el indicador dice «Destino: Google Drive» |
| 2 | Subrayar y esperar unos 3 s | Autoguardado; en drive.google.com el archivo muestra una versión nueva y **no** aparece un duplicado |
| 3 | Descargar ese archivo desde Drive y abrirlo en otro lector | Los subrayados están |
| 4 | Abrir el mismo archivo en dos pestañas o computadoras, subrayar en una y luego en la otra | La segunda muestra el diálogo de conflicto. «Guardar una copia» crea `… (copia …).pdf` en la misma carpeta |
| 5 | Desconectar la red, subrayar y reconectar | Estado «Sin conexión»; al volver la conexión sube solo |
| 6 | Dejar la pestaña abierta más de 1 hora (el token vence) y subrayar | Renueva el token y guarda. Si Google pide la ventana de inicio de sesión, aparece y luego guarda |
| 7 | Recargar la página y abrir el libro desde Recientes | Vuelve a pedir acceso (el token no se guarda) y abre el archivo |
| 8 | PDF compartido con vos **solo con permiso de lectura** | Al guardar, el error lo explica y ofrece guardar una copia |
| 9 | PDF dentro de una **unidad compartida** | Se abre y se guarda (`supportsAllDrives=true`) |
| 10 | Un PDF grande (más de 50 MB) | Se guarda; si es lento, conviene pasar a subida *resumable* (5.2) |
| 11 | Brave con Shields en su nivel por defecto | Brave puede bloquear el inicio de sesión de Google en sitios de terceros. Si pasa, documentar el ajuste «Allow Google login buttons on third-party sites» |
| 12 | Bloqueador de ventanas emergentes activo | El inicio de sesión de Google usa una ventana emergente: el aviso debe ser claro |

Por cada falla encontrada:

1. Agregar el caso a `tests/e2e/drive.spec.ts` con el formato exacto de la
   respuesta real de Google.
2. Corregir `src/drive/drive.ts`.
3. Actualizar la nota «solo simulaciones» del README y de
   GOOGLE_DRIVE_SETUP.md cuando la lista completa esté en verde.

---

## Fase 4 — Drive para todo el mundo

Para que cualquier persona (no solo las cuentas de prueba) pueda conectar su
Drive, hay que pasar la pantalla de consentimiento a **In production**.

**Buena noticia:** `drive.file` es un alcance **no sensible**. No requiere la
evaluación de seguridad que Google exige para los alcances restringidos (como
`drive`, con acceso a todo el Drive), así que el trámite es corto.

| Requisito | Qué hacer en Marginalia |
| --- | --- |
| **Dominio verificado** | Verificar en Google Search Console el dominio donde se publica. Con dominio propio es directo; con `github.io` verificá que Google acepte tu subdominio antes de depender de él |
| **Página de inicio** | La propia app, o una página `/acerca` que explique qué hace |
| **Política de privacidad** | Página pública. Contenido: los PDF no salen del dispositivo salvo hacia tu propio Drive; sin servidores propios; sin analítica; el token vive en memoria; el acceso se limita a `drive.file` |
| **Términos de servicio** | Opcionales para alcances no sensibles; conviene una página breve |
| **Logo y nombre** | Mostrar el nombre y el logo en la pantalla de consentimiento requiere **verificación de marca**, que suele tardar unos días hábiles |
| **Correo de soporte** | Uno que revises |

Pasos:

1. Publicar la política de privacidad y la página de inicio en el mismo
   dominio verificado.
2. En *Google Auth Platform → Branding*, completar los enlaces, el logo y los
   dominios autorizados.
3. En *Audience*, pulsar **Publish app**.
4. Enviar a verificación de marca y responder los correos de Google si piden
   ajustes. Suelen pedir que el nombre coincida en todos lados.

Los requisitos exactos de Google cambian con el tiempo: revisá la documentación
vigente de *OAuth app verification* antes de empezar.

---

## Fase 5 — Mejoras opcionales

### 5.1 Integración en Drive

- **«Abrir con → Marginalia» desde drive.google.com.** Se configura en *Drive
  UI integration* (Google Cloud Console). Drive abre la app con
  `?state={"ids":["…"],"action":"open"}` y la app debe leer ese parámetro al
  iniciar y llamar a `openDocument` con ese `fileId`. Para aparecer en «Abrir
  con» para cualquier usuario suele hacer falta publicar en Google Workspace
  Marketplace; para uso personal alcanza con haber autorizado la app.
- **Guardar en Drive un PDF local.** «Guardar en Drive…» crearía el archivo con
  `create()` (ya existe en `drive.ts`) y elegiría la carpeta con el Picker
  (`setSelectFolderEnabled`).
- **Respaldo opcional de las notas exportadas** (Markdown) en una carpeta
  «Marginalia» del Drive.

### 5.2 Robustez

- **Subida *resumable*** (`uploadType=resumable`) para PDF de más de unos
  30 MB, con progreso visible.
- **Condición de carrera en conflictos.** Hoy se compara `md5Checksum` antes de
  subir. Entre la comprobación y la subida queda una ventana mínima: si Google
  agrega escritura condicional para contenido, usarla.

### 5.3 Producto

- **Interfaz en inglés.** Los textos están en español en los componentes.
  Habría que extraerlos a un diccionario y detectar el idioma del navegador.
- **OCR para PDF escaneados** con `tesseract.js`, generando una capa de texto
  (por ejemplo con el modo *invisible text* de pdf-lib) para poder subrayar.
- **App de escritorio con Tauri.** Guardaría sobre el archivo original en
  cualquier sistema y navegador, sin depender de la API de acceso a archivos.
  También permitiría asociarse a los `.pdf` para abrirlos con doble clic.
- **Sincronizar preferencias** (atajos, paleta) mediante exportar e importar.

---

## Resumen: primeros cinco pasos

1. Elegir hosting (recomendado: Cloudflare Pages con dominio propio) y
   publicar la versión estática.
2. Agregar el workflow de CI y despliegue con las `VITE_GOOGLE_*` como
   variables.
3. Sumar la URL pública a los orígenes del Client ID y a las restricciones de
   la API key.
4. Recorrer la lista de la fase 3 con una cuenta real y corregir lo que falle.
5. Publicar la política de privacidad y pasar la app a *In production*.
