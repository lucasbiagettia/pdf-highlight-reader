# Configurar Google Drive

La integración es **opcional**. Sin configurarla, Marginalia funciona
completo con archivos locales, y el botón «Abrir desde Google Drive» muestra
cómo activarla.

> **Estado de validación:** el flujo de Drive se probó con simulaciones
> (`tests/e2e/drive.spec.ts`): Google Identity Services, Picker y los endpoints
> REST de Drive v3 interceptados. **No** se probó contra cuentas reales de
> Google. Si algo falla con credenciales reales, el mensaje de error de Google se
> muestra tal cual en la aplicación.

## Qué hace la aplicación con Drive

| Aspecto | Implementación |
| --- | --- |
| Autenticación | Google Identity Services, *token model* (`initTokenClient`), sin backend |
| Alcance | `https://www.googleapis.com/auth/drive.file`: solo los archivos que eliges en el selector o que crea la aplicación. No pide acceso a todo tu Drive |
| Elegir archivo | Google Picker oficial, filtrado a `application/pdf` |
| Leer | `GET files/{id}?alt=media` |
| Guardar | `PATCH upload/drive/v3/files/{id}?uploadType=media`: el **mismo** `fileId`, sin crear duplicados |
| Autoguardado | Igual que en local (2,5 s después del último cambio, en una cola serial) |
| Token | Solo en memoria. Nunca va a LocalStorage ni a IndexedDB |
| Token vencido | Ante un 401 se renueva el token (sin ventana si Google lo permite) y se reintenta |
| Errores temporales | Reintentos con espera creciente ante 429 y 5xx |
| Cambios remotos | Antes de cada subida compara `md5Checksum`/`version`. Si el archivo cambió en otro dispositivo, ofrece **sobrescribir**, **guardar una copia** (archivo nuevo en la misma carpeta) o **conservar los cambios locales** |
| Sin conexión | Estado «Sin conexión». Los cambios quedan en la copia de recuperación (IndexedDB) y se suben al reconectar |

## Pasos

Necesitas una cuenta de Google y unos 10 minutos. No tiene costo.

1. **Crear un proyecto.** En <https://console.cloud.google.com/>, ve a *Select a
   project* → *New project*.

2. **Habilitar las APIs.** En *APIs & Services* → *Library*, habilita:
   - **Google Drive API**
   - **Google Picker API**

3. **Pantalla de consentimiento.** En *Google Auth Platform* (o *OAuth consent
   screen*):
   - Tipo de usuario: **External**.
   - Completa el nombre de la app y los correos de contacto.
   - En *Data access* agrega el alcance `.../auth/drive.file`. Es un alcance no
     sensible, así que no requiere la verificación de Google.
   - En *Audience*, deja la app en modo **Testing** y agrega tu cuenta como
     *test user*. En modo de prueba solo esas cuentas pueden iniciar sesión.

4. **ID de cliente OAuth.** En *Credentials* → *Create credentials* → *OAuth
   client ID*:
   - Tipo: **Web application**.
   - *Authorized JavaScript origins*: `http://localhost:5173`, más el origen
     donde publiques la app (por ejemplo `https://tu-dominio`). Si usas
     `npm run preview`, agrega también `http://localhost:4173`.
   - No hace falta ninguna *redirect URI*: el *token model* usa una ventana
     emergente.
   - Copia el **Client ID**.

5. **Clave de API.** En *Credentials* → *Create credentials* → *API key*.
   Restríngela así:
   - *Application restrictions*: **Websites**, con `http://localhost:5173/*` y
     tus otros orígenes.
   - *API restrictions*: **Google Picker API**.

   La clave solo la usa el selector.

6. **Número de proyecto.** En *IAM & Admin* → *Settings*, copia el **Project
   number** (numérico, no el *project ID*). Google lo usa para que los archivos
   elegidos en el selector queden autorizados para la aplicación con
   `drive.file`.

7. **Configurar la app:**

   ```bash
   cp .env.example .env.local
   ```

   Contenido de `.env.local`:

   ```ini
   VITE_GOOGLE_CLIENT_ID=1234567890-abc...apps.googleusercontent.com
   VITE_GOOGLE_API_KEY=AIza...
   VITE_GOOGLE_APP_ID=1234567890
   ```

   Reinicia `npm run dev`.

## ¿Hay secretos en el frontend?

No. El *Client ID*, la *API key* y el número de proyecto son **identificadores
públicos**: Google los diseñó para incluirse en aplicaciones web. La seguridad
depende de los **orígenes autorizados** y de las **restricciones de la clave**,
no de ocultarlos. La aplicación no usa ningún *client secret*. `.env.local`
está en `.gitignore` igualmente, para no publicar tu configuración por error.

## Uso

1. Pulsa «Abrir desde Google Drive», en la pantalla de inicio o en el menú `⋯`.
2. Inicia sesión y autoriza el acceso a los archivos que elijas.
3. Elige el PDF.

El indicador de guardado muestra «Destino: Google Drive». Los subrayados se
guardan en el mismo archivo de Drive con autoguardado.

Si recargas la página, el token se pierde porque solo vive en memoria. El
documento reciente se reabre desde Drive y, al guardar, Google puede volver a
pedir el acceso con una ventana emergente.

## Solución de problemas

| Síntoma | Causa probable |
| --- | --- |
| `idpiframe_initialization_failed` u «origin not allowed» | Falta el origen en *Authorized JavaScript origins* (el puerto exacto importa) |
| El selector muestra «The API developer key is invalid» | La clave no tiene habilitada la Picker API o el *referrer* no coincide |
| `403 insufficientFilePermissions` al guardar | El archivo es de otra persona y solo tienes acceso de lectura. Usa «Guardar una copia» |
| `404` al abrir un archivo que se ve en el selector | Falta `VITE_GOOGLE_APP_ID` o no es el número del proyecto del Client ID |
| «Access blocked: app not verified» | Tu cuenta no está en la lista de *test users* |
