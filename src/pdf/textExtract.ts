/**
 * Reconstructs the text covered by highlight-like annotations from their
 * QuadPoints and the page's text content.
 *
 * Native PDF annotations do not store the highlighted text (/Contents holds
 * the comment, if anything), so for annotations created by us *or* by other
 * readers we recover it geometrically: every glyph whose center falls inside
 * one of the annotation quads belongs to the fragment.
 *
 * PDF.js' text content only gives the total advance of each text run, so
 * per-glyph positions are estimated the same way PDF.js' TextLayer lays out
 * its selectable spans: by measuring the run in the fallback font and
 * scaling it horizontally to the real advance. Boundaries therefore coincide
 * with what the user could select on screen.
 */
import type { PDFDocumentProxy } from "./pdfjs";
import { joinPieces, orderConvex, pointInConvex, splitQuads, type Point, type TextPiece } from "./geometry";

export type TextStatus = "ok" | "partial" | "unavailable" | "no-text-layer";

export interface ExtractResult {
  text: string | null;
  status: TextStatus;
}

interface Glyph {
  ch: string;
  c: Point; // center in user space
}

interface PreparedItem {
  index: number;
  eol: boolean;
  glyphs: Glyph[];
}

interface PreparedPage {
  items: PreparedItem[];
  hasText: boolean;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function ctx(): CanvasRenderingContext2D | null {
  if (measureCtx) return measureCtx;
  if (typeof document === "undefined") return null;
  measureCtx = document.createElement("canvas").getContext("2d");
  return measureCtx;
}

export class TextExtractor {
  private pages = new Map<number, Promise<PreparedPage>>();
  private order: number[] = [];
  constructor(private doc: PDFDocumentProxy, private maxCachedPages = 60) {}

  private prepare(pageIndex: number): Promise<PreparedPage> {
    let p = this.pages.get(pageIndex);
    if (p) return p;
    p = this.load(pageIndex);
    this.pages.set(pageIndex, p);
    this.order.push(pageIndex);
    if (this.order.length > this.maxCachedPages) {
      const evict = this.order.shift()!;
      this.pages.delete(evict);
    }
    return p;
  }

  private async load(pageIndex: number): Promise<PreparedPage> {
    const page = await this.doc.getPage(pageIndex + 1);
    const content = await page.getTextContent();
    const items: PreparedItem[] = [];
    const c = ctx();
    let hasText = false;
    content.items.forEach((raw, index) => {
      if (!("str" in raw)) return; // marked content
      const item = raw;
      const str = item.str;
      if (str.trim()) hasText = true;
      const chars = Array.from(str);
      if (!chars.length) {
        items.push({ index, eol: !!item.hasEOL, glyphs: [] });
        return;
      }
      const [a, b, cc, d, e, f] = item.transform as number[];
      const style = content.styles[item.fontName] ?? { fontFamily: "sans-serif", ascent: 0.8, descent: -0.2, vertical: false };
      const fontHeight = Math.hypot(cc, d) || Math.hypot(a, b) || 1;
      let ux: number, uy: number;
      let vx: number, vy: number;
      let advance: number;
      if (style.vertical) {
        // Vertical text: glyphs advance downwards.
        ux = 0; uy = -1; vx = 1; vy = 0;
        advance = item.height;
      } else {
        const angle = Math.atan2(b, a);
        ux = Math.cos(angle); uy = Math.sin(angle);
        vx = -uy; vy = ux;
        advance = item.width;
      }
      const ascent = style.ascent ?? 0.8;
      const descent = style.descent ?? -0.2;
      const mid = ((ascent + descent) / 2) * fontHeight;
      // Glyph offsets along the baseline.
      const offsets: number[] = [];
      if (c) {
        c.font = `100px ${style.fontFamily || "sans-serif"}`;
        const total = c.measureText(str).width || 1;
        let acc = "";
        offsets.push(0);
        for (const ch of chars) {
          acc += ch;
          offsets.push((c.measureText(acc).width / total) * advance);
        }
      } else {
        for (let i = 0; i <= chars.length; i++) offsets.push((i / chars.length) * advance);
      }
      const glyphs: Glyph[] = chars.map((ch, i) => {
        const along = (offsets[i] + offsets[i + 1]) / 2;
        return { ch, c: [e + ux * along + vx * mid, f + uy * along + vy * mid] };
      });
      items.push({ index, eol: !!item.hasEOL, glyphs });
    });
    return { items, hasText };
  }

  async hasText(pageIndex: number): Promise<boolean> {
    return (await this.prepare(pageIndex)).hasText;
  }

  async extract(pageIndex: number, quadPoints: ArrayLike<number> | null): Promise<ExtractResult> {
    if (!quadPoints || quadPoints.length < 8) return { text: null, status: "unavailable" };
    const page = await this.prepare(pageIndex);
    if (!page.hasText) return { text: null, status: "no-text-layer" };
    const quads = splitQuads(quadPoints).map(orderConvex);
    // Tolerance proportional to the quad height (helps with tight quads).
    const hits = new Array(quads.length).fill(false);
    const pieces: TextPiece[] = [];
    for (const item of page.items) {
      let text = "";
      for (const g of item.glyphs) {
        let inside = false;
        // Quads may overlap (e.g. element + text boxes of the same line):
        // credit every quad that contains the glyph, emit the glyph once.
        for (let qi = 0; qi < quads.length; qi++) {
          if (pointInConvex(quads[qi], g.c, 0.75)) {
            inside = true;
            hits[qi] = true;
          }
        }
        if (inside) text += g.ch;
      }
      if (text) pieces.push({ text, eol: item.eol, index: item.index });
      else if (pieces.length && item.glyphs.length === 0) {
        // Empty EOL markers: propagate the line break to the previous piece.
        const last = pieces[pieces.length - 1];
        if (last.index === item.index - 1 && item.eol) last.eol = true;
      }
    }
    const text = joinPieces(pieces);
    if (!text) return { text: null, status: "unavailable" };
    // Quads too small to contain a glyph (zero-width line ends) don't count.
    const allHit = hits.every((hit, qi) => hit || quadArea(quads[qi]) < 4);
    return { text, status: allHit ? "ok" : "partial" };
  }
}

function quadArea(q: Point[]): number {
  let a = 0;
  for (let i = 0; i < q.length; i++) {
    const [x1, y1] = q[i];
    const [x2, y2] = q[(i + 1) % q.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}
