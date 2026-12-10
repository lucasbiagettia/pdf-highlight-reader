/**
 * User preferences, persisted in LocalStorage (small, synchronous data only).
 * Access tokens are never stored here.
 */
import { DEFAULT_PALETTE, normalizeHex, type PaletteColor } from "../util/color";
import type { ViewState } from "../pdf/ReaderController";

export type Theme = "light" | "dark" | "sepia";

export interface Preferences {
  theme: Theme;
  palette: PaletteColor[];
  /** action id -> list of key combos ([] = disabled). Only overrides are stored. */
  shortcuts: Record<string, string[]>;
  autosave: boolean;
  autosaveDelayMs: number;
  defaultSpread: "single" | "double";
  coverAlone: boolean;
  defaultScroll: "continuous" | "paged";
  showSelectionMenu: boolean;
  activeColorId: string;
  /** Show the toolbar when the pointer touches the top edge in fullscreen. */
  revealToolbarOnEdge: boolean;
}

// Original project name kept on purpose: renaming would drop saved preferences.
const KEY = "active-reader:prefs:v1";
const VIEW_KEY = "active-reader:view:v1";

export const DEFAULT_PREFS: Preferences = {
  theme: "light",
  palette: DEFAULT_PALETTE,
  shortcuts: {},
  autosave: true,
  autosaveDelayMs: 2500,
  defaultSpread: "single",
  coverAlone: true,
  defaultScroll: "continuous",
  showSelectionMenu: true,
  activeColorId: "yellow",
  revealToolbarOnEdge: true,
};

export function loadPrefs(): Preferences {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT_PREFS);
    const p = { ...DEFAULT_PREFS, ...JSON.parse(raw) } as Preferences;
    p.palette = Array.isArray(p.palette) && p.palette.length
      ? p.palette.map((c, i) => ({ id: c.id || `c${i}`, name: c.name || `Color ${i + 1}`, hex: normalizeHex(c.hex) }))
      : DEFAULT_PALETTE;
    return p;
  } catch {
    return structuredClone(DEFAULT_PREFS);
  }
}

export function savePrefs(p: Preferences) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

type ViewMap = Record<string, ViewState & { at: number }>;

function loadViewMap(): ViewMap {
  try {
    return JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}") as ViewMap;
  } catch {
    return {};
  }
}

export function loadViewState(docKey: string): ViewState | null {
  return loadViewMap()[docKey] ?? null;
}

export function saveViewState(docKey: string, v: ViewState) {
  const map = loadViewMap();
  map[docKey] = { ...v, at: Date.now() };
  const entries = Object.entries(map);
  if (entries.length > 300) {
    entries.sort((a, b) => b[1].at - a[1].at);
    localStorage.setItem(VIEW_KEY, JSON.stringify(Object.fromEntries(entries.slice(0, 300))));
    return;
  }
  localStorage.setItem(VIEW_KEY, JSON.stringify(map));
}
