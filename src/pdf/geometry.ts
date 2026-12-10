/**
 * Pure geometry helpers (PDF user-space coordinates, y axis pointing up).
 * Kept free of DOM/PDF.js dependencies so they are unit-testable.
 */
export type Point = [number, number];

/** Splits a flat QuadPoints array into quads of 4 points. */
export function splitQuads(quadPoints: ArrayLike<number>): Point[][] {
  const quads: Point[][] = [];
  for (let i = 0; i + 7 < quadPoints.length; i += 8) {
    quads.push([
      [quadPoints[i], quadPoints[i + 1]],
      [quadPoints[i + 2], quadPoints[i + 3]],
      [quadPoints[i + 4], quadPoints[i + 5]],
      [quadPoints[i + 6], quadPoints[i + 7]],
    ]);
  }
  return quads;
}

/**
 * Orders the 4 corners counter-clockwise around their centroid. PDF writers
 * disagree on corner order (the spec says counter-clockwise, Acrobat and
 * PDF.js write UL, UR, LL, LR), so we never rely on it.
 */
export function orderConvex(points: Point[]): Point[] {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
  const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  return [...points].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
}

/** Point-in-convex-polygon test with a small tolerance (in user units). */
export function pointInConvex(poly: Point[], p: Point, tolerance = 0.5): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1;
    // Signed distance of p to edge a->b (positive = left side).
    const dist = (ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / len;
    if (Math.abs(dist) <= tolerance) continue;
    const s = Math.sign(dist);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

export function quadsBBox(quadPoints: ArrayLike<number>): [number, number, number, number] | null {
  if (!quadPoints || quadPoints.length < 8) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i < quadPoints.length; i += 2) {
    x1 = Math.min(x1, quadPoints[i]);
    x2 = Math.max(x2, quadPoints[i]);
    y1 = Math.min(y1, quadPoints[i + 1]);
    y2 = Math.max(y2, quadPoints[i + 1]);
  }
  return [x1, y1, x2, y2];
}

export interface TextPiece {
  text: string;
  /** True when the source item ended a line (PDF.js `hasEOL`). */
  eol: boolean;
  /** Index of the source item, to detect non-contiguous items. */
  index: number;
}

/**
 * Joins extracted pieces into readable text: line breaks become spaces,
 * hyphenation at the end of a line is preserved verbatim (we never invent or
 * remove visible characters), soft hyphens (U+00AD) are dropped, whitespace
 * is collapsed.
 */
export function joinPieces(pieces: TextPiece[]): string {
  let out = "";
  let prev: TextPiece | null = null;
  for (const piece of pieces) {
    if (prev) {
      const brokeLine = prev.eol || piece.index !== prev.index + 1;
      if (brokeLine) {
        if (/­$/.test(out)) out = out.slice(0, -1);
        else if (!/[-‐‑]$/.test(out)) out += " ";
      }
    }
    out += piece.text;
    prev = piece;
  }
  return out.replace(/­/g, "").replace(/\s+/g, " ").trim();
}
