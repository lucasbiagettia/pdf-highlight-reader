export interface PaletteColor {
  id: string; // stable id: yellow, green, blue, red, purple, ...
  name: string; // display name (Spanish)
  hex: string; // #RRGGBB
}

export const DEFAULT_PALETTE: PaletteColor[] = [
  { id: "yellow", name: "Amarillo", hex: "#FFE14D" },
  { id: "green", name: "Verde", hex: "#7EE08A" },
  { id: "blue", name: "Azul", hex: "#7CC2FF" },
  { id: "red", name: "Rojo", hex: "#FF7A7A" },
  { id: "purple", name: "Violeta", hex: "#C7A0FF" },
];

export function normalizeHex(hex: string): string {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return "#000000";
  return `#${h.toUpperCase()}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = normalizeHex(hex).slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex(rgb: ArrayLike<number>): string {
  const [r, g, b] = [rgb[0], rgb[1], rgb[2]];
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/** Name of the closest palette color, or a generic name when nothing is close. */
export function nearestPaletteColor(hex: string | null, palette: PaletteColor[]): PaletteColor | null {
  if (!hex) return null;
  const [r, g, b] = hexToRgb(hex);
  let best: PaletteColor | null = null;
  let bestD = Infinity;
  for (const p of palette) {
    const [pr, pg, pb] = hexToRgb(p.hex);
    const d = Math.hypot(r - pr, g - pg, b - pb);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return bestD <= 140 ? best : null;
}

/** Generic Spanish color name from hue, for colors that do not match the palette. */
export function genericColorName(hex: string | null): string {
  if (!hex) return "Sin color";
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 0.08) return max > 0.85 ? "Blanco" : max < 0.2 ? "Negro" : "Gris";
  let h = 0;
  const d = max - min;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 15 || h >= 340) return "Rojo";
  if (h < 40) return "Naranja";
  if (h < 70) return "Amarillo";
  if (h < 165) return "Verde";
  if (h < 200) return "Celeste";
  if (h < 255) return "Azul";
  if (h < 300) return "Violeta";
  return "Rosa";
}

export function colorLabel(hex: string | null, palette: PaletteColor[]): string {
  return nearestPaletteColor(hex, palette)?.name ?? genericColorName(hex);
}
