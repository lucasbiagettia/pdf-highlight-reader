# Atajos de teclado

Todos los atajos funcionan igual **dentro y fuera de pantalla completa**. `?`
muestra esta lista dentro de la aplicación, con tus personalizaciones.

## Cómo funcionan los números `1`–`5`

| Situación | Efecto de `1`–`5` |
| --- | --- |
| Hay texto seleccionado | Lo subraya con ese color (y ese pasa a ser el color activo) |
| Hay un subrayado seleccionado (clic sobre él) | Le cambia el color |
| No hay selección | Solo fija el **color activo** |

Con el **subrayado continuo** (`H`), cada selección de texto se subraya al
soltar el ratón con el color activo, sin pulsar ninguna tecla. `H` o `Esc` lo
desactivan.

Los números se reconocen por la tecla física (fila superior o teclado numérico),
así que también funcionan en distribuciones como AZERTY, donde la fila superior
produce `&`, `é`, `"`…

## Lista completa (valores por defecto)

### Subrayado

| Acción | Atajo(s) |
| --- | --- |
| Subrayar con el color 1 (amarillo) | `1` |
| Subrayar con el color 2 (verde) | `2` |
| Subrayar con el color 3 (azul) | `3` |
| Subrayar con el color 4 (rojo) | `4` |
| Subrayar con el color 5 (violeta) | `5` |
| Activar o desactivar subrayado continuo | `H` |
| Resaltado manual (a mano alzada) | `M` |

### Vista

| Acción | Atajo(s) |
| --- | --- |
| Alternar pantalla completa | `F` |
| Alternar una o dos páginas | `D` |
| Alternar desplazamiento continuo / página por página | `P` |
| Mostrar u ocultar herramientas | `T` |

### Paneles

| Acción | Atajo(s) |
| --- | --- |
| Mostrar u ocultar índice | `I` |
| Mostrar u ocultar anotaciones | `A` |
| Mostrar u ocultar miniaturas | `Mayús + I` |

### Anotaciones

| Acción | Atajo(s) |
| --- | --- |
| Agregar comentario | `C` |
| Eliminar anotación seleccionada | `Supr` · `Retroceso` |
| Exportar anotaciones | `E` |

### Archivo

| Acción | Atajo(s) |
| --- | --- |
| Guardar | `Ctrl + S` |
| Guardar como… | `Ctrl + Mayús + S` |
| Abrir documento | `Ctrl + O` |

### Edición

| Acción | Atajo(s) |
| --- | --- |
| Deshacer | `Ctrl + Z` |
| Rehacer | `Ctrl + Mayús + Z` · `Ctrl + Y` |

### General

| Acción | Atajo(s) |
| --- | --- |
| Buscar dentro del libro | `Ctrl + F` |

### Zoom

| Acción | Atajo(s) |
| --- | --- |
| Aumentar zoom | `+` · `=` |
| Disminuir zoom | `-` |
| Ajustar al ancho | `W` |
| Ajustar página completa | `0` |
| Ajustar a la altura | `Mayús + H` |

### Navegación

| Acción | Atajo(s) |
| --- | --- |
| Página (o par de páginas) anterior | `←` · `RePág` |
| Página (o par de páginas) siguiente | `→` · `AvPág` |
| Desplazar hacia arriba | `↑` |
| Desplazar hacia abajo | `↓` |
| Avanzar según el modo de lectura | `Espacio` |
| Retroceder según el modo de lectura | `Mayús + Espacio` |
| Primera página | `Inicio` |
| Última página | `Fin` |
| Ir a la página… | `G` |
| Atrás en el historial de navegación | `Alt + ←` |
| Adelante en el historial de navegación | `Alt + →` |

### General

| Acción | Atajo(s) |
| --- | --- |
| Cerrar paneles o salir de modos activos | `Esc` |
| Mostrar listado de atajos | `?` |


## Personalizar

En **Menú `⋯` → Configuración… → Atajos de teclado**:

- **Agregar** un atajo a una acción: pulsa «Agregar» y luego la combinación.
  Una acción puede tener varios atajos.
- **Quitar** un atajo concreto (×) o **desactivar** la acción por completo.
- **Conflictos**: si una combinación queda asignada a dos acciones, se marca en
  rojo hasta que la resuelvas. Mientras tanto gana la primera acción de la
  lista.
- **Restaurar todos los valores predeterminados** deshace todas las
  personalizaciones.

Las personalizaciones se guardan en LocalStorage y se mantienen tras recargar.

## Mientras escribes

En campos de texto (comentarios, búsqueda, número de página) los atajos están
**desactivados**, para que puedas escribir `1`, `h`, `?` o un espacio con
normalidad. Las únicas excepciones son `Ctrl+S`, `Ctrl+Mayús+S`, `Ctrl+F` y
`Esc`. En el editor de comentarios, `Ctrl+Intro` guarda.

## Orden de `Esc`

Cada pulsación cierra **una** cosa, en este orden:

1. Diálogo abierto
2. Editor de comentario
3. Barra de búsqueda
4. Selección de texto
5. Paneles (índice, anotaciones, miniaturas)
6. Subrayado seleccionado
7. Barra de herramientas flotante (en pantalla completa)
8. Resaltado manual
9. Subrayado continuo
10. Pantalla completa

## Límites del navegador

- **`Esc` en pantalla completa.** El navegador usa `Esc` para salir de la
  pantalla completa. En Chromium (Brave, Edge, Chrome) Marginalia pide la
  *Keyboard Lock API*: una pulsación corta de `Esc` llega a la aplicación (por
  ejemplo, para cerrar un panel) y **mantenerla pulsada unos 2 s** sale de la
  pantalla completa. En navegadores sin esa API, `Esc` sale directamente.
  También puedes salir con `F`.
- **`F` y `F11` son distintas.** `F` activa la pantalla completa de la
  aplicación: la interfaz queda oculta y todo sigue funcionando. `F11` es la
  pantalla completa del navegador, que solo oculta las pestañas y la barra de
  direcciones.
- **Combinaciones reservadas.** El navegador o el sistema operativo no las
  ceden a las páginas web, así que no pueden usarse como atajos (el editor lo
  advierte):

| Combinación | Uso del navegador o del sistema |
| --- | --- |
| `Ctrl + W` | Cierra la pestaña |
| `Ctrl + T` | Abre una pestaña |
| `Ctrl + N` | Abre una ventana |
| `Ctrl + Mayús + N` | Ventana privada |
| `Ctrl + Mayús + T` | Reabre la pestaña |
| `Ctrl + Tab` | Cambia de pestaña |
| `Ctrl + Mayús + Tab` | Cambia de pestaña |
| `Ctrl + Q` | Cierra el navegador (Linux) |
| `Alt + F4` | Cierra la ventana |
| `F11` | Pantalla completa del navegador |
| `Ctrl + L` | Barra de direcciones (en algunos navegadores) |


- **`Ctrl+O`, `Ctrl+S` y `Ctrl+F`** se capturan en Chromium y Firefox. En
  algunos navegadores con extensiones que usan esas teclas, la extensión puede
  tener prioridad.
- **macOS:** `Ctrl` equivale también a `⌘` (`⌘S` guarda, `⌘Z` deshace).
- **Pantalla táctil:** sin teclado, el menú flotante que aparece al
  seleccionar texto ofrece los cinco colores, el comentario y la copia.
