/**
 * Centralized keyboard shortcut registry.
 *
 * Bindings are strings in a canonical form: modifiers in the order
 * Ctrl, Alt, Shift followed by the key, e.g. "Ctrl+Shift+Z", "Shift+Space",
 * "1", "?", "ArrowLeft". "Ctrl" also matches ⌘ on macOS. Shift is only part
 * of the combo for letters and named keys: for symbols ("?", "+") it is
 * implied by the keyboard layout.
 */

export type ActionId =
  | "highlight.c1" | "highlight.c2" | "highlight.c3" | "highlight.c4" | "highlight.c5"
  | "mode.continuous" | "mode.freehand"
  | "view.fullscreen" | "view.spread" | "view.scrollMode" | "view.toolbar"
  | "panel.outline" | "panel.annotations" | "panel.thumbnails"
  | "annotation.comment" | "annotation.delete"
  | "export" | "file.save" | "file.saveAs" | "file.open"
  | "edit.undo" | "edit.redo"
  | "search"
  | "zoom.in" | "zoom.out" | "zoom.fitWidth" | "zoom.fitPage" | "zoom.fitHeight"
  | "nav.prevPage" | "nav.nextPage" | "nav.scrollUp" | "nav.scrollDown"
  | "nav.forward" | "nav.back" | "nav.first" | "nav.last" | "nav.goto"
  | "history.back" | "history.forward"
  | "escape" | "help";

export interface ActionDef {
  id: ActionId;
  label: string;
  group: "Subrayado" | "Vista" | "Paneles" | "Anotaciones" | "Archivo" | "Edición" | "Navegación" | "Zoom" | "General";
  defaults: string[];
  /** Runs even while typing in a text field. */
  allowInInputs?: boolean;
}

export const ACTIONS: ActionDef[] = [
  { id: "highlight.c1", label: "Subrayar con el color 1 (amarillo)", group: "Subrayado", defaults: ["1"] },
  { id: "highlight.c2", label: "Subrayar con el color 2 (verde)", group: "Subrayado", defaults: ["2"] },
  { id: "highlight.c3", label: "Subrayar con el color 3 (azul)", group: "Subrayado", defaults: ["3"] },
  { id: "highlight.c4", label: "Subrayar con el color 4 (rojo)", group: "Subrayado", defaults: ["4"] },
  { id: "highlight.c5", label: "Subrayar con el color 5 (violeta)", group: "Subrayado", defaults: ["5"] },
  { id: "mode.continuous", label: "Activar o desactivar subrayado continuo", group: "Subrayado", defaults: ["H"] },
  { id: "mode.freehand", label: "Resaltado manual (a mano alzada)", group: "Subrayado", defaults: ["M"] },
  { id: "view.fullscreen", label: "Alternar pantalla completa", group: "Vista", defaults: ["F"] },
  { id: "view.spread", label: "Alternar una o dos páginas", group: "Vista", defaults: ["D"] },
  { id: "view.scrollMode", label: "Alternar desplazamiento continuo / página por página", group: "Vista", defaults: ["P"] },
  { id: "view.toolbar", label: "Mostrar u ocultar herramientas", group: "Vista", defaults: ["T"] },
  { id: "panel.outline", label: "Mostrar u ocultar índice", group: "Paneles", defaults: ["I"] },
  { id: "panel.annotations", label: "Mostrar u ocultar anotaciones", group: "Paneles", defaults: ["A"] },
  { id: "panel.thumbnails", label: "Mostrar u ocultar miniaturas", group: "Paneles", defaults: ["Shift+I"] },
  { id: "annotation.comment", label: "Agregar comentario", group: "Anotaciones", defaults: ["C"] },
  { id: "annotation.delete", label: "Eliminar anotación seleccionada", group: "Anotaciones", defaults: ["Delete", "Backspace"] },
  { id: "export", label: "Exportar anotaciones", group: "Anotaciones", defaults: ["E"] },
  { id: "file.save", label: "Guardar", group: "Archivo", defaults: ["Ctrl+S"], allowInInputs: true },
  { id: "file.saveAs", label: "Guardar como…", group: "Archivo", defaults: ["Ctrl+Shift+S"], allowInInputs: true },
  { id: "file.open", label: "Abrir documento", group: "Archivo", defaults: ["Ctrl+O"] },
  { id: "edit.undo", label: "Deshacer", group: "Edición", defaults: ["Ctrl+Z"] },
  { id: "edit.redo", label: "Rehacer", group: "Edición", defaults: ["Ctrl+Shift+Z", "Ctrl+Y"] },
  { id: "search", label: "Buscar dentro del libro", group: "General", defaults: ["Ctrl+F"], allowInInputs: true },
  { id: "zoom.in", label: "Aumentar zoom", group: "Zoom", defaults: ["+", "="] },
  { id: "zoom.out", label: "Disminuir zoom", group: "Zoom", defaults: ["-"] },
  { id: "zoom.fitWidth", label: "Ajustar al ancho", group: "Zoom", defaults: ["W"] },
  { id: "zoom.fitPage", label: "Ajustar página completa", group: "Zoom", defaults: ["0"] },
  { id: "zoom.fitHeight", label: "Ajustar a la altura", group: "Zoom", defaults: ["Shift+H"] },
  { id: "nav.prevPage", label: "Página (o par de páginas) anterior", group: "Navegación", defaults: ["ArrowLeft", "PageUp"] },
  { id: "nav.nextPage", label: "Página (o par de páginas) siguiente", group: "Navegación", defaults: ["ArrowRight", "PageDown"] },
  { id: "nav.scrollUp", label: "Desplazar hacia arriba", group: "Navegación", defaults: ["ArrowUp"] },
  { id: "nav.scrollDown", label: "Desplazar hacia abajo", group: "Navegación", defaults: ["ArrowDown"] },
  { id: "nav.forward", label: "Avanzar según el modo de lectura", group: "Navegación", defaults: ["Space"] },
  { id: "nav.back", label: "Retroceder según el modo de lectura", group: "Navegación", defaults: ["Shift+Space"] },
  { id: "nav.first", label: "Primera página", group: "Navegación", defaults: ["Home"] },
  { id: "nav.last", label: "Última página", group: "Navegación", defaults: ["End"] },
  { id: "nav.goto", label: "Ir a la página…", group: "Navegación", defaults: ["G"] },
  { id: "history.back", label: "Atrás en el historial de navegación", group: "Navegación", defaults: ["Alt+ArrowLeft"] },
  { id: "history.forward", label: "Adelante en el historial de navegación", group: "Navegación", defaults: ["Alt+ArrowRight"] },
  { id: "escape", label: "Cerrar paneles o salir de modos activos", group: "General", defaults: ["Escape"], allowInInputs: true },
  { id: "help", label: "Mostrar listado de atajos", group: "General", defaults: ["?"] },
];

export const ACTION_BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));

/** Combos the browser/OS keeps for itself (cannot be overridden reliably). */
export const RESERVED: Record<string, string> = {
  "Ctrl+W": "Cierra la pestaña",
  "Ctrl+T": "Abre una pestaña",
  "Ctrl+N": "Abre una ventana",
  "Ctrl+Shift+N": "Ventana privada",
  "Ctrl+Shift+T": "Reabre la pestaña",
  "Ctrl+Tab": "Cambia de pestaña",
  "Ctrl+Shift+Tab": "Cambia de pestaña",
  "Ctrl+Q": "Cierra el navegador (Linux)",
  "Alt+F4": "Cierra la ventana",
  F11: "Pantalla completa del navegador",
  "Ctrl+L": "Barra de direcciones (en algunos navegadores)",
};

const NAMED: Record<string, string> = {
  " ": "Space",
  Spacebar: "Space",
  Esc: "Escape",
  Del: "Delete",
  Left: "ArrowLeft",
  Right: "ArrowRight",
  Up: "ArrowUp",
  Down: "ArrowDown",
};

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta", "AltGraph", "OS", "Hyper", "Super", "CapsLock", "Fn"]);

export function isModifierKey(key: string) {
  return MODIFIER_KEYS.has(key);
}

/** Canonical combo for a keyboard event, or null for lone modifiers. */
export function comboFromEvent(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): string | null {
  let key = NAMED[e.key] ?? e.key;
  if (!key || isModifierKey(key) || key === "Dead" || key === "Unidentified") return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  const single = [...key].length === 1;
  if (single) {
    if (/\p{L}/u.test(key)) {
      key = key.toUpperCase();
      if (e.shiftKey) parts.push("Shift");
    }
    // Digits and symbols: Shift is a property of the layout, not of the combo.
  } else if (e.shiftKey) parts.push("Shift");
  parts.push(key);
  return parts.join("+");
}

/** Normalizes a user-typed binding ("ctrl+shift+z" → "Ctrl+Shift+Z"). */
export function normalizeCombo(s: string): string {
  const raw = s.trim();
  if (!raw) return "";
  // Allow "+" as key: "Ctrl++" or "+".
  const tokens = raw === "+" ? ["+"] : raw.endsWith("++") ? [...raw.slice(0, -2).split("+"), "+"] : raw.split("+");
  const key = tokens.pop() ?? "";
  const mods = new Set(tokens.map((t) => t.trim().toLowerCase()));
  return (
    comboFromEvent({
      key: key.length === 1 ? (mods.has("shift") ? key.toUpperCase() : key.toLowerCase()) : (NAMED[key] ?? key),
      ctrlKey: mods.has("ctrl") || mods.has("control") || mods.has("cmd") || mods.has("meta"),
      metaKey: false,
      altKey: mods.has("alt") || mods.has("option"),
      shiftKey: mods.has("shift"),
    }) ?? ""
  );
}

const KEY_LABELS: Record<string, string> = {
  Space: "Espacio",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Escape: "Esc",
  Delete: "Supr",
  Backspace: "Retroceso",
  PageUp: "RePág",
  PageDown: "AvPág",
  Home: "Inicio",
  End: "Fin",
  Enter: "Intro",
};

export function prettyCombo(combo: string): string {
  if (!combo) return "—";
  const parts = combo === "+" ? ["+"] : combo.endsWith("++") ? [...combo.slice(0, -2).split("+"), "+"] : combo.split("+");
  return parts.map((p) => (p === "Ctrl" ? "Ctrl" : p === "Shift" ? "Mayús" : KEY_LABELS[p] ?? p)).join(" + ");
}

export type Bindings = Record<ActionId, string[]>;

export function resolveBindings(overrides: Record<string, string[]>): Bindings {
  const out = {} as Bindings;
  for (const a of ACTIONS) out[a.id] = (overrides[a.id] ?? a.defaults).map(normalizeCombo).filter(Boolean);
  return out;
}

/** combo -> actions bound to it (more than one = conflict). */
export function findConflicts(bindings: Bindings): Map<string, ActionId[]> {
  const map = new Map<string, ActionId[]>();
  for (const [id, combos] of Object.entries(bindings) as [ActionId, string[]][]) {
    for (const c of combos) map.set(c, [...(map.get(c) ?? []), id]);
  }
  return new Map([...map].filter(([, ids]) => ids.length > 1));
}

export function buildLookup(bindings: Bindings): Map<string, ActionId> {
  const map = new Map<string, ActionId>();
  for (const a of ACTIONS) for (const c of bindings[a.id] ?? []) if (!map.has(c)) map.set(c, a.id);
  return map;
}

/** Matches an event against the lookup, with a physical-digit fallback (AZERTY…). */
export function matchEvent(e: KeyboardEvent, lookup: Map<string, ActionId>): ActionId | null {
  const combo = comboFromEvent(e);
  if (combo && lookup.has(combo)) return lookup.get(combo)!;
  const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
  if (m && !e.ctrlKey && !e.metaKey && !e.altKey && lookup.has(m[1])) return lookup.get(m[1])!;
  return null;
}

export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (el as HTMLInputElement).type;
    return !["button", "checkbox", "radio", "range", "color", "submit", "reset", "file"].includes(type);
  }
  return false;
}
