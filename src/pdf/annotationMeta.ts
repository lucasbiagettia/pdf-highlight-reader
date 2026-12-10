/** Dependency-free annotation metadata helpers (unit-testable without PDF.js). */

export type AnnotationKind = "highlight" | "underline" | "strikeout" | "squiggly" | "freehand" | "note" | "freetext" | "ink";

export const KIND_LABEL: Record<AnnotationKind, string> = {
  highlight: "Subrayado",
  underline: "Línea inferior",
  strikeout: "Tachado",
  squiggly: "Ondulado",
  freehand: "Resaltado manual",
  note: "Nota",
  freetext: "Texto libre",
  ink: "Dibujo",
};

/** Parses PDF dates: D:YYYYMMDDHHmmSSOHH'mm' */
export function parsePdfDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const m = /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Z+-])?(\d{2})?'?(\d{2})?'?/.exec(s);
  if (!m) return null;
  const [, y, mo = "01", d = "01", h = "00", mi = "00", se = "00", tz, th = "00", tm = "00"] = m;
  let iso = `${y}-${mo}-${d}T${h}:${mi}:${se}`;
  if (tz === "Z" || !tz) iso += "Z";
  else iso += `${tz}${th}:${tm}`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}
