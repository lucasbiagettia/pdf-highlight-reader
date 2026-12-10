/**
 * Builds the list of annotations shown in the side panel and exported.
 *
 * Sources:
 *  1. Annotations present in the file when it was opened (any reader):
 *     Highlight, Underline, StrikeOut, Squiggly, Text (sticky notes),
 *     FreeText and Ink, read with PDFDocumentProxy.getAnnotationsByType().
 *  2. Live PDF.js editors (new highlights, and existing highlights that the
 *     editor has taken over to allow recoloring/deleting).
 *
 * Editors win over file data for the same annotation; deleted annotations
 * are dropped. Text is reconstructed from QuadPoints (TextExtractor).
 */
import { AnnotationType, type PDFDocumentProxy } from "./pdfjs";
import { quadsBBox } from "./geometry";
import { TextExtractor, type TextStatus } from "./textExtract";
import { ChapterLocator } from "./outline";
import type { PdfEditor, ReaderController } from "./ReaderController";
import { rgbToHex } from "../util/color";
import { Emitter } from "../util/emitter";
import type { AnnotationKind } from "./annotationMeta";

export { KIND_LABEL, parsePdfDate, type AnnotationKind } from "./annotationMeta";
import { parsePdfDate } from "./annotationMeta";


export interface AnnotationItem {
  key: string;
  editorId: string | null;
  annotationId: string | null;
  pageIndex: number;
  pageLabel: string;
  kind: AnnotationKind;
  color: string | null;
  quadPoints: number[] | null;
  rect: [number, number, number, number] | null;
  comment: string | null;
  createdAt: Date | null;
  modifiedAt: Date | null;
  author: string | null;
  /** Can be recolored / deleted / commented in the app. */
  editable: boolean;
  text: string | null;
  textStatus: TextStatus | "pending";
  chapter: string | null;
  section: string | null;
  /** Top of the annotation in PDF user space (for ordering/navigation). */
  top: number;
  left: number;
}

interface FileAnnotation {
  id: string;
  annotationType: number;
  pageIndex: number;
  quadPoints?: Float32Array | number[] | null;
  rect: number[];
  color?: Uint8ClampedArray | number[] | null;
  contentsObj?: { str: string } | null;
  titleObj?: { str: string } | null;
  creationDate?: string | null;
  modificationDate?: string | null;
  textContent?: string[] | null;
  isEditable?: boolean;
  noHTML?: boolean;
  popupRef?: string | null;
}

const KIND_BY_TYPE: Record<number, AnnotationKind> = {
  [AnnotationType.HIGHLIGHT]: "highlight",
  [AnnotationType.UNDERLINE]: "underline",
  [AnnotationType.STRIKEOUT]: "strikeout",
  [AnnotationType.SQUIGGLY]: "squiggly",
  [AnnotationType.TEXT]: "note",
  [AnnotationType.FREETEXT]: "freetext",
  [AnnotationType.INK]: "ink",
};

function rectTopLeft(rect: number[] | null | undefined, quads: ArrayLike<number> | null): { top: number; left: number } {
  const bb = quads && quads.length >= 8 ? quadsBBox(quads) : rect && rect.length === 4 ? (rect as [number, number, number, number]) : null;
  if (!bb) return { top: 0, left: 0 };
  return { top: Math.max(bb[1], bb[3]), left: Math.min(bb[0], bb[2]) };
}

export class AnnotationStore extends Emitter<{ change: AnnotationItem[] }> {
  private fileAnnotations: FileAnnotation[] = [];
  private textCache = new Map<string, { text: string | null; status: TextStatus }>();
  private items: AnnotationItem[] = [];
  private extractor: TextExtractor;
  private locator: ChapterLocator;
  private pageLabels: string[] | null = null;
  private rebuildTimer: ReturnType<typeof setTimeout> | undefined;
  private generation = 0;
  ready: Promise<void>;

  constructor(
    private doc: PDFDocumentProxy,
    private controller: ReaderController,
    locator: ChapterLocator,
  ) {
    super();
    this.extractor = new TextExtractor(doc);
    this.locator = locator;
    this.ready = this.loadFileAnnotations();
  }

  get textExtractor() {
    return this.extractor;
  }

  private async loadFileAnnotations() {
    try {
      this.pageLabels = await this.doc.getPageLabels();
    } catch {
      this.pageLabels = null;
    }
    const types = new Set(Object.keys(KIND_BY_TYPE).map(Number));
    try {
      const all = (await this.doc.getAnnotationsByType(types, null as never)) as unknown as FileAnnotation[];
      this.fileAnnotations = all.filter(Boolean);
    } catch (e) {
      console.warn("No se pudieron leer las anotaciones existentes", e);
      this.fileAnnotations = [];
    }
    this.rebuildNow();
  }

  get list() {
    return this.items;
  }

  scheduleRebuild() {
    clearTimeout(this.rebuildTimer);
    this.rebuildTimer = setTimeout(() => this.rebuildNow(), 60);
  }

  pageLabel(pageIndex: number) {
    return this.pageLabels?.[pageIndex] || String(pageIndex + 1);
  }

  rebuildNow() {
    const gen = ++this.generation;
    const editors = this.controller.editors;
    const byElement = new Map<string, PdfEditor>();
    for (const e of editors) if (e.annotationElementId) byElement.set(e.annotationElementId, e);

    const items: AnnotationItem[] = [];
    for (const fa of this.fileAnnotations) {
      if (this.controller.isDeletedAnnotation(fa.id)) continue;
      const ed = byElement.get(fa.id);
      if (ed?.deleted) continue;
      const kind = KIND_BY_TYPE[fa.annotationType] ?? "highlight";
      const quads = fa.quadPoints ? Array.from(fa.quadPoints) : null;
      const { top, left } = rectTopLeft(fa.rect, quads);
      let comment = fa.contentsObj?.str?.trim() || null;
      let color = fa.color && fa.color.length >= 3 ? rgbToHex(fa.color) : null;
      if (ed) {
        color = ed.color ? ed.color.toUpperCase() : color;
        comment = ed.hasComment ? ed.comment?.text?.trim() || null : ed.comment?.deleted ? null : comment;
      }
      const freeInk = kind === "ink" && !!ed; // ink edited as freehand highlight
      items.push({
        key: fa.id,
        editorId: ed?.id ?? null,
        annotationId: fa.id,
        pageIndex: fa.pageIndex,
        pageLabel: this.pageLabel(fa.pageIndex),
        kind: freeInk ? "freehand" : kind,
        color,
        quadPoints: quads,
        rect: fa.rect?.length === 4 ? (fa.rect as [number, number, number, number]) : null,
        comment,
        createdAt: parsePdfDate(fa.creationDate) ,
        modifiedAt: parsePdfDate(fa.modificationDate),
        author: fa.titleObj?.str || null,
        editable: kind === "highlight" || freeInk,
        text: kind === "freetext" ? (fa.textContent?.join(" ") ?? fa.contentsObj?.str ?? null) : null,
        textStatus: kind === "note" || kind === "freetext" || kind === "ink" ? "unavailable" : "pending",
        ...this.locator.locate(fa.pageIndex, top),
        top,
        left,
      });
    }

    for (const ed of editors) {
      if (ed.annotationElementId || ed.deleted || ed.isEmpty()) continue;
      let serialized: ReturnType<PdfEditor["serialize"]> = null;
      try {
        serialized = ed.serialize(false);
      } catch {
        serialized = null;
      }
      const quads = serialized?.quadPoints ? Array.from(serialized.quadPoints) : null;
      const rect = (serialized?.rect as [number, number, number, number] | undefined) ?? null;
      const { top, left } = rectTopLeft(rect, quads);
      const created = this.controller.editorCreatedAt(ed.id);
      const isFree = !quads;
      items.push({
        key: ed.id,
        editorId: ed.id,
        annotationId: null,
        pageIndex: ed.pageIndex,
        pageLabel: this.pageLabel(ed.pageIndex),
        kind: isFree ? "freehand" : "highlight",
        color: ed.color ? ed.color.toUpperCase() : null,
        quadPoints: quads,
        rect,
        comment: ed.hasComment ? ed.comment?.text?.trim() || null : null,
        createdAt: created ? new Date(created) : null,
        modifiedAt: null,
        author: null,
        editable: true,
        text: null,
        textStatus: isFree ? "unavailable" : "pending",
        ...this.locator.locate(ed.pageIndex, top),
        top,
        left,
      });
    }

    items.sort(comparePosition);
    // Fill text from cache; compute missing asynchronously.
    const missing: AnnotationItem[] = [];
    for (const it of items) {
      if (it.textStatus !== "pending") continue;
      const cached = this.textCache.get(cacheKey(it));
      if (cached) {
        it.text = cached.text;
        it.textStatus = cached.status;
      } else missing.push(it);
    }
    this.items = items;
    this.emit("change", items);
    if (missing.length) void this.fillText(missing, gen);
  }

  private async fillText(missing: AnnotationItem[], gen: number) {
    for (const it of missing) {
      let res: { text: string | null; status: TextStatus };
      try {
        res = await this.extractor.extract(it.pageIndex, it.quadPoints);
      } catch {
        res = { text: null, status: "unavailable" };
      }
      if (res.status === "unavailable" && it.editorId) {
        // Fall back to the text captured from the selection, if we have it.
        const captured = this.controller.editorCapturedText(it.editorId);
        if (captured?.trim()) res = { text: captured.replace(/\s+/g, " ").trim(), status: "ok" };
      }
      this.textCache.set(cacheKey(it), res);
    }
    if (gen !== this.generation) return; // a newer rebuild will pick the cache up
    let changed = false;
    this.items = this.items.map((it) => {
      if (it.textStatus !== "pending") return it;
      const cached = this.textCache.get(cacheKey(it));
      if (!cached) return it;
      changed = true;
      return { ...it, text: cached.text, textStatus: cached.status };
    });
    if (changed) this.emit("change", this.items);
  }

  /** Resolves text for every item (used before exporting). */
  async complete(): Promise<AnnotationItem[]> {
    await this.ready;
    clearTimeout(this.rebuildTimer);
    this.rebuildNow();
    const pending = this.items.filter((i) => i.textStatus === "pending");
    if (pending.length) await this.fillText(pending, this.generation);
    return this.items;
  }
}

function cacheKey(it: AnnotationItem) {
  return `${it.pageIndex}:${it.quadPoints?.map((n) => n.toFixed(1)).join(",") ?? it.key}`;
}

export function comparePosition(a: AnnotationItem, b: AnnotationItem) {
  if (a.pageIndex !== b.pageIndex) return a.pageIndex - b.pageIndex;
  if (Math.abs(a.top - b.top) > 2) return b.top - a.top;
  return a.left - b.left;
}
