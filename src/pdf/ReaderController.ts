/**
 * ReaderController wraps the PDF.js viewer components (PDFViewer, EventBus,
 * PDFLinkService, PDFFindController, PDFHistory) and PDF.js' annotation
 * editor (AnnotationEditorUIManager + HighlightEditor).
 *
 * Design notes (see ARCHITECTURE.md):
 *  - The editor UI manager is kept permanently in HIGHLIGHT mode. In that
 *    mode every highlight (new ones and the ones already present in the file)
 *    is a live HighlightEditor: selectable, re-colorable, deletable, with
 *    undo/redo, and serialized by PDF.js' saveDocument() into native
 *    /Highlight annotations (QuadPoints, Rect, C, CA, AP, Contents/Popup).
 *  - PDF.js highlights automatically on every text selection while in
 *    HIGHLIGHT mode. We gate that automatic path to implement two modes:
 *    "normal" (select, then press a key / pick a color) and "continuous".
 *  - PDF.js only highlights selections inside a single text layer. We split
 *    multi-page selections into one range per page and create one native
 *    annotation per page.
 *  - Freehand highlighting (for scanned pages) is opt-in.
 */
import { EventBus, LinkTarget, PDFFindController, PDFHistory, PDFLinkService, PDFViewer, ScrollMode, SpreadMode } from "./viewer";
import { AnnotationEditorParamsType, AnnotationEditorType, AnnotationMode, DOCUMENT_PARAMS, getDocument, type PDFDocumentProxy } from "./pdfjs";
import { StaticL10n } from "./l10n";
import { Emitter } from "../util/emitter";
import type { PaletteColor } from "../util/color";

export type ZoomMode = "auto" | "page-width" | "page-fit" | "page-height" | "page-actual" | number;
export type SpreadKind = "single" | "double";
export type ScrollKind = "continuous" | "paged";

export interface ViewState {
  page: number;
  zoom: ZoomMode;
  spread: SpreadKind;
  coverAlone: boolean;
  scroll: ScrollKind;
  top: number | null;
  left: number | null;
}

export interface SelectionInfo {
  text: string;
  rect: DOMRect;
}

export interface FindState {
  query: string;
  current: number;
  total: number;
  status: "idle" | "found" | "notfound" | "pending" | "wrapped";
}

type Events = {
  page: { page: number; total: number; label: string | null };
  scale: { scale: number; zoom: ZoomMode };
  layout: { spread: SpreadKind; scroll: ScrollKind; coverAlone: boolean };
  annotations: void;
  editorSelection: { editorId: string | null };
  textSelection: SelectionInfo | null;
  find: FindState;
  viewArea: ViewState;
  history: { canBack: boolean; canForward: boolean };
};

// Minimal structural typings for the PDF.js editor internals we use.
export interface PdfEditor {
  id: string;
  uid: string;
  pageIndex: number;
  annotationElementId: string | null;
  deleted: boolean;
  color: string;
  div: HTMLElement | null;
  isEmpty(): boolean;
  serialize(isForCopying?: boolean): { quadPoints?: ArrayLike<number> | null; rect?: number[]; color?: number[] } | null;
  getPDFRect?(): number[];
  hasComment: boolean;
  comment: { text: string | null; deleted: boolean } | null;
  constructor: { _type?: string };
  _drawOutlines?: { isFree?: boolean };
}

interface UIManager {
  highlightSelection(method?: string, comment?: boolean): void;
  updateParams(type: number, value: unknown): void;
  unselectAll(): void;
  setSelected(editor: PdfEditor): void;
  delete(): void;
  undo(): void;
  redo(): void;
  getEditor(id: string): PdfEditor | undefined;
  addEditor(editor: PdfEditor): void;
  removeEditor(editor: PdfEditor): void;
  getLayer(pageIndex: number): { disableTextSelection(): void; enableTextSelection(): void } | undefined;
  isDeletedAnnotationElement(id: string): boolean;
  addCommands(params: { cmd: () => void; undo: () => void; mustExec: boolean; type?: number }): void;
  get firstSelectedEditor(): PdfEditor | undefined;
  get hasSelection(): boolean;
  getMode(): number;
}

const AUTO_METHOD = "main_toolbar";
const APP_METHOD = "active_reader";

export class ReaderController extends Emitter<Events> {
  readonly eventBus = new EventBus();
  readonly linkService: PDFLinkService;
  readonly findController: PDFFindController;
  readonly history: PDFHistory;
  viewer: PDFViewer | null = null;
  doc: PDFDocumentProxy | null = null;
  private uiManager: UIManager | null = null;
  private registry = new Map<string, PdfEditor>();
  private createdAt = new Map<string, number>();
  private capturedText = new Map<string, string>();
  private continuous = false;
  private freehand = false;
  private activeColor = "#FFE14D";
  private zoomMode: ZoomMode = "auto";
  private spread: SpreadKind = "single";
  private coverAlone = false;
  private scroll: ScrollKind = "continuous";
  private lastLocation: { pageNumber: number; top: number; left: number } | null = null;
  private resizeObserver: ResizeObserver;
  private resizeRaf = 0;
  private ready: Promise<void> = Promise.resolve();
  private abort = new AbortController();
  private findState: FindState = { query: "", current: 0, total: 0, status: "idle" };
  private selectionRaf = 0;

  constructor(
    readonly container: HTMLDivElement,
    private readonly viewerEl: HTMLDivElement,
  ) {
    super();
    this.linkService = new PDFLinkService({
      eventBus: this.eventBus,
      externalLinkTarget: LinkTarget.BLANK,
      externalLinkRel: "noopener noreferrer nofollow",
    });
    this.findController = new PDFFindController({ eventBus: this.eventBus, linkService: this.linkService });
    this.history = new PDFHistory({ linkService: this.linkService, eventBus: this.eventBus });
    this.linkService.setHistory(this.history);
    this.bindEventBus();
    this.resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(this.resizeRaf);
      this.resizeRaf = requestAnimationFrame(() => this.onResize());
    });
    this.resizeObserver.observe(container);
    this.bindDom();
  }

  // ---------------------------------------------------------------- lifecycle

  async open(
    data: Uint8Array,
    palette: PaletteColor[],
    view: Partial<ViewState> | ((doc: PDFDocumentProxy) => Partial<ViewState>),
  ): Promise<PDFDocumentProxy> {
    await this.close();
    // PDF.js transfers the buffer to the worker: give it a private copy.
    const task = getDocument({ ...DOCUMENT_PARAMS, data: data.slice() });
    const doc = await task.promise;
    this.doc = doc;
    this.registry.clear();
    this.createdAt.clear();
    this.capturedText.clear();

    this.viewerEl.replaceChildren();
    const viewer = new PDFViewer({
      container: this.container,
      viewer: this.viewerEl,
      eventBus: this.eventBus,
      linkService: this.linkService,
      findController: this.findController,
      l10n: new StaticL10n() as never,
      annotationMode: AnnotationMode.ENABLE_FORMS,
      annotationEditorMode: AnnotationEditorType.NONE,
      annotationEditorHighlightColors: palette.map((c) => `${c.id}=${c.hex}`).join(","),
      supportsPinchToZoom: true,
      enableAutoLinking: true,
      maxCanvasPixels: 2 ** 25,
      removePageBorders: true,
    });
    this.viewer = viewer;
    this.linkService.setViewer(viewer);

    const pagesInit = new Promise<void>((resolve) => this.eventBus.on("pagesinit", () => resolve(), { once: true }));
    viewer.setDocument(doc);
    this.linkService.setDocument(doc, null);
    this.history.initialize({ fingerprint: doc.fingerprints[0] ?? "doc", resetHistory: true, updateUrl: false });

    const initialView = typeof view === "function" ? view(doc) : view;
    this.ready = pagesInit.then(async () => {
      this.applyLayout(initialView);
      // Enter permanent highlight-editing mode (see file header).
      viewer.annotationEditorMode = { mode: AnnotationEditorType.HIGHLIGHT };
      this.setActiveColor(this.activeColor);
    });
    await this.ready;
    return doc;
  }

  async close() {
    this.findController.setDocument?.(null as never);
    if (this.viewer) {
      this.viewer.setDocument(null as never);
      this.linkService.setDocument(null as never);
    }
    this.viewer = null;
    this.uiManager = null;
    const doc = this.doc;
    this.doc = null;
    this.registry.clear();
    this.viewerEl.replaceChildren();
    if (doc) await doc.loadingTask.destroy();
  }

  destroy() {
    this.abort.abort();
    this.resizeObserver.disconnect();
    void this.close();
  }

  get numPages() {
    return this.doc?.numPages ?? 0;
  }

  // ------------------------------------------------------------- event wiring

  private bindEventBus() {
    const bus = this.eventBus;
    bus.on("annotationeditoruimanager", ({ uiManager }: { uiManager: UIManager }) => this.installUIManager(uiManager));
    bus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => {
      this.emit("page", { page: pageNumber, total: this.numPages, label: this.viewer?.currentPageLabel ?? null });
      this.scheduleRecenter();
    });
    bus.on("scalechanging", ({ scale }: { scale: number }) => {
      this.emit("scale", { scale, zoom: this.zoomMode });
      this.scheduleRecenter();
    });
    bus.on("spreadmodechanged", () => this.scheduleRecenter());
    bus.on("updateviewarea", ({ location }: { location: { pageNumber: number; top: number; left: number } }) => {
      this.lastLocation = location;
      this.emit("viewArea", this.getViewState());
      this.emitHistory();
    });
    bus.on("annotationeditorstateschanged", ({ details }: { details: { hasSelectedEditor?: boolean } }) => {
      if ("hasSelectedEditor" in details) {
        this.emit("editorSelection", { editorId: this.uiManager?.firstSelectedEditor?.id ?? null });
      }
      this.emit("annotations", undefined);
    });
    bus.on("editorsrendered", () => this.emit("annotations", undefined));
    bus.on("updatefindmatchescount", ({ matchesCount }: { matchesCount: { current: number; total: number } }) => {
      this.findState = { ...this.findState, current: matchesCount.current, total: matchesCount.total };
      this.emit("find", this.findState);
    });
    bus.on("updatefindcontrolstate", ({ state, matchesCount, previous }: { state: number; matchesCount: { current: number; total: number }; previous: boolean }) => {
      // FindState: FOUND 0, NOT_FOUND 1, WRAPPED 2, PENDING 3
      const status = (["found", "notfound", "wrapped", "pending"] as const)[state] ?? "idle";
      void previous;
      this.findState = { ...this.findState, status, current: matchesCount?.current ?? 0, total: matchesCount?.total ?? 0 };
      this.emit("find", this.findState);
    });
  }

  private recenterFrame = 0;

  /**
   * Keeps the current page (or pair of pages) horizontally centered when it
   * fits in the window. PDF.js aligns pages to the left edge whenever the
   * document is wider than the window somewhere (e.g. a landscape spread),
   * which leaves the reading area off-center in two-page mode. Rows wider
   * than the window (zoomed in) keep the normal horizontal scrolling.
   */
  private scheduleRecenter() {
    if (this.recenterFrame) return;
    this.recenterFrame = requestAnimationFrame(() => {
      this.recenterFrame = 0;
      this.recenterRow();
    });
  }

  private recenterRow() {
    const v = this.viewer;
    if (!v || (v.scrollMode !== ScrollMode.VERTICAL && v.scrollMode !== ScrollMode.PAGE)) return;
    const page = v.getPageView(v.currentPageNumber - 1)?.div as HTMLElement | undefined;
    if (!page) return;
    const row = page.parentElement?.classList.contains("spread") ? [...page.parentElement.children] as HTMLElement[] : [page];
    const left = Math.min(...row.map((el) => el.offsetLeft));
    const right = Math.max(...row.map((el) => el.offsetLeft + el.offsetWidth));
    const { clientWidth, scrollWidth } = this.container;
    if (right - left > clientWidth || scrollWidth <= clientWidth) return;
    const target = Math.max(0, Math.round((left + right) / 2 - clientWidth / 2));
    if (Math.abs(this.container.scrollLeft - target) > 1) this.container.scrollLeft = target;
  }

  private installUIManager(ui: UIManager) {
    this.uiManager = ui;
    // Gate PDF.js' automatic "highlight on selection" behaviour.
    const original = Object.getPrototypeOf(ui).highlightSelection as UIManager["highlightSelection"];
    const self = this;
    ui.highlightSelection = function (method = "", comment = false) {
      if (method === AUTO_METHOD) {
        if (self.continuous) self.highlightSelection(self.activeColor);
        return;
      }
      return original.call(ui, method, comment);
    };
    // Keep a registry of live editors (all pages, rendered or not).
    const addEditor = Object.getPrototypeOf(ui).addEditor as UIManager["addEditor"];
    const removeEditor = Object.getPrototypeOf(ui).removeEditor as UIManager["removeEditor"];
    ui.addEditor = function (editor: PdfEditor) {
      addEditor.call(ui, editor);
      self.registry.set(editor.id, editor);
      if (!editor.annotationElementId && !self.createdAt.has(editor.id)) self.createdAt.set(editor.id, Date.now());
      self.emit("annotations", undefined);
    };
    ui.removeEditor = function (editor: PdfEditor) {
      removeEditor.call(ui, editor);
      self.registry.delete(editor.id);
      self.emit("annotations", undefined);
    };
    const updateParams = Object.getPrototypeOf(ui).updateParams as UIManager["updateParams"];
    ui.updateParams = function (type: number, value: unknown) {
      updateParams.call(ui, type, value);
      self.emit("annotations", undefined);
    };
  }

  private bindDom() {
    const signal = this.abort.signal;
    // Freehand gating: PDF.js starts a freehand highlight when a pointerdown
    // hits the blank area of a text layer. Outside freehand mode we remove
    // that listener just in time, so a drag that starts between two lines
    // selects text as usual.
    this.container.addEventListener(
      "pointerdown",
      (e) => {
        const target = e.target as HTMLElement;
        const textLayer = target.closest?.(".textLayer");
        if (!textLayer || !this.uiManager) return;
        const blank =
          target === textLayer ||
          target.classList.contains("endOfContent") ||
          target.getAttribute("role") === "img" ||
          target.classList.contains("textLayerImages") ||
          target.classList.contains("textLayerImagePlaceholder");
        if (!blank || this.freehand) return;
        const pageIndex = Number((textLayer.closest(".page") as HTMLElement | null)?.dataset.pageNumber) - 1;
        this.uiManager.getLayer(pageIndex)?.disableTextSelection();
        this.uiManager.unselectAll();
      },
      { capture: true, signal },
    );
    document.addEventListener(
      "selectionchange",
      () => {
        cancelAnimationFrame(this.selectionRaf);
        this.selectionRaf = requestAnimationFrame(() => this.emit("textSelection", this.getSelectionInfo()));
      },
      { signal },
    );
  }

  private onResize() {
    if (!this.viewer || !this.doc) return;
    if (typeof this.zoomMode !== "number") this.applyZoom(true);
    else this.viewer.update();
  }

  private emitHistory() {
    const state = window.history.state as { uid?: number } | null;
    this.emit("history", { canBack: !!state && (state.uid ?? 0) > 0, canForward: true });
  }

  // ----------------------------------------------------------------- layout

  private applyLayout(view: Partial<ViewState>) {
    const v = this.viewer!;
    this.spread = view.spread ?? this.spread;
    this.coverAlone = view.coverAlone ?? this.coverAlone;
    this.scroll = view.scroll ?? this.scroll;
    v.scrollMode = this.scroll === "paged" ? ScrollMode.PAGE : ScrollMode.VERTICAL;
    v.spreadMode = this.spread === "double" ? (this.coverAlone ? SpreadMode.EVEN : SpreadMode.ODD) : SpreadMode.NONE;
    this.zoomMode = view.zoom ?? (this.spread === "double" ? "page-fit" : "auto");
    this.applyZoom(true);
    const page = Math.min(Math.max(1, view.page ?? 1), this.numPages);
    if (view.top != null && this.scroll === "continuous") {
      v.scrollPageIntoView({ pageNumber: page, destArray: [null, { name: "XYZ" }, view.left ?? 0, view.top, null], allowNegativeOffset: true });
    } else {
      v.currentPageNumber = page;
    }
    this.emit("layout", { spread: this.spread, scroll: this.scroll, coverAlone: this.coverAlone });
  }

  getViewState(): ViewState {
    return {
      page: this.viewer?.currentPageNumber ?? 1,
      zoom: this.zoomMode,
      spread: this.spread,
      coverAlone: this.coverAlone,
      scroll: this.scroll,
      top: this.lastLocation?.top ?? null,
      left: this.lastLocation?.left ?? null,
    };
  }

  /** Re-applies the zoom mode while keeping the reading position. */
  private applyZoom(keepLocation = false) {
    const v = this.viewer;
    if (!v || !v.pagesCount) return;
    const loc = keepLocation ? this.lastLocation : null;
    const z = this.zoomMode;
    if (typeof z === "number") v.currentScale = z;
    else if (z === "page-height") v.currentScale = this.pageHeightScale();
    else v.currentScaleValue = z;
    if (loc && this.scroll === "continuous") {
      v.scrollPageIntoView({ pageNumber: loc.pageNumber, destArray: [null, { name: "XYZ" }, loc.left, loc.top, null], allowNegativeOffset: true });
    }
    this.emit("scale", { scale: v.currentScale, zoom: this.zoomMode });
  }

  private pageHeightScale(): number {
    const v = this.viewer!;
    const pageView = v.getPageView(v.currentPageNumber - 1) as { viewport: { height: number } } | undefined;
    if (!pageView) return 1;
    const unscaled = pageView.viewport.height / v.currentScale;
    return Math.max(0.1, (this.container.clientHeight - 24) / unscaled);
  }

  setZoom(zoom: ZoomMode) {
    this.zoomMode = typeof zoom === "number" ? Math.min(10, Math.max(0.1, zoom)) : zoom;
    this.applyZoom(true);
    this.emit("viewArea", this.getViewState());
  }

  zoomIn() {
    if (!this.viewer) return;
    this.viewer.increaseScale();
    this.zoomMode = this.viewer.currentScale;
    this.emit("scale", { scale: this.viewer.currentScale, zoom: this.zoomMode });
  }

  zoomOut() {
    if (!this.viewer) return;
    this.viewer.decreaseScale();
    this.zoomMode = this.viewer.currentScale;
    this.emit("scale", { scale: this.viewer.currentScale, zoom: this.zoomMode });
  }

  get scale() {
    return this.viewer?.currentScale ?? 1;
  }

  setSpread(spread: SpreadKind, coverAlone = this.coverAlone) {
    const v = this.viewer;
    if (!v) return;
    const prevSpread = this.spread;
    this.spread = spread;
    this.coverAlone = coverAlone;
    const page = v.currentPageNumber;
    v.spreadMode = spread === "double" ? (coverAlone ? SpreadMode.EVEN : SpreadMode.ODD) : SpreadMode.NONE;
    // Two facing pages are only useful if both are fully visible.
    if (spread === "double" && prevSpread !== "double") this.zoomMode = "page-fit";
    else if (spread === "single" && prevSpread === "double" && this.zoomMode === "page-fit") this.zoomMode = "auto";
    this.applyZoom(false);
    v.currentPageNumber = page;
    this.emit("layout", { spread: this.spread, scroll: this.scroll, coverAlone: this.coverAlone });
    this.emit("viewArea", this.getViewState());
  }

  toggleSpread() {
    this.setSpread(this.spread === "double" ? "single" : "double");
  }

  setScroll(scroll: ScrollKind) {
    const v = this.viewer;
    if (!v) return;
    this.scroll = scroll;
    const page = v.currentPageNumber;
    v.scrollMode = scroll === "paged" ? ScrollMode.PAGE : ScrollMode.VERTICAL;
    v.currentPageNumber = page;
    if (typeof this.zoomMode !== "number") this.applyZoom(false);
    this.emit("layout", { spread: this.spread, scroll: this.scroll, coverAlone: this.coverAlone });
    this.emit("viewArea", this.getViewState());
  }

  get layout() {
    return { spread: this.spread, scroll: this.scroll, coverAlone: this.coverAlone };
  }

  // ------------------------------------------------------------- navigation

  goToPage(page: number) {
    if (!this.viewer) return;
    const p = Math.min(Math.max(1, Math.round(page)), this.numPages);
    this.linkService.goToPage(p);
  }

  goToPageLabel(label: string) {
    if (!this.viewer) return false;
    const n = Number(label);
    const labels = (this.viewer as unknown as { _pageLabels?: string[] | null })._pageLabels;
    const idx = labels?.indexOf(label) ?? -1;
    if (idx >= 0) {
      this.goToPage(idx + 1);
      return true;
    }
    if (Number.isFinite(n) && n >= 1 && n <= this.numPages) {
      this.goToPage(n);
      return true;
    }
    return false;
  }

  nextPage() {
    this.viewer?.nextPage();
  }

  previousPage() {
    this.viewer?.previousPage();
  }

  firstPage() {
    this.goToPage(1);
  }

  lastPage() {
    this.goToPage(this.numPages);
  }

  /** Space / Shift+Space: one "screen" in continuous mode, one page/spread otherwise. */
  advance(direction: 1 | -1) {
    if (!this.viewer) return;
    const c = this.container;
    if (this.scroll === "paged") {
      const atEdge = direction > 0 ? c.scrollTop + c.clientHeight >= c.scrollHeight - 2 : c.scrollTop <= 2;
      if (atEdge) {
        if (direction > 0) this.nextPage();
        else this.previousPage();
        if (direction < 0) requestAnimationFrame(() => (c.scrollTop = c.scrollHeight));
      } else c.scrollBy({ top: direction * (c.clientHeight - 48) });
      return;
    }
    c.scrollBy({ top: direction * (c.clientHeight - 48) });
  }

  scrollLines(direction: 1 | -1) {
    const c = this.container;
    if (this.scroll === "paged" && c.scrollHeight <= c.clientHeight + 2) {
      if (direction > 0) this.nextPage();
      else this.previousPage();
      return;
    }
    c.scrollBy({ top: direction * 80 });
  }

  goToDestination(dest: unknown) {
    if (dest) void this.linkService.goToDestination(dest as never);
  }

  /** Scrolls so that the given user-space point (top of an annotation) is visible. */
  revealPdfPoint(pageIndex: number, x: number, top: number) {
    this.viewer?.scrollPageIntoView({
      pageNumber: pageIndex + 1,
      destArray: [null, { name: "XYZ" }, Math.max(0, x - 36), top + 48, null],
      allowNegativeOffset: true,
    });
  }

  historyBack() {
    this.history.back();
  }

  historyForward() {
    this.history.forward();
  }

  // ------------------------------------------------------------------ find

  find(query: string, opts: { again?: boolean; previous?: boolean; highlightAll?: boolean; caseSensitive?: boolean; entireWord?: boolean } = {}) {
    this.findState = { ...this.findState, query };
    this.eventBus.dispatch("find", {
      source: this,
      type: opts.again ? "again" : "",
      query,
      caseSensitive: !!opts.caseSensitive,
      entireWord: !!opts.entireWord,
      highlightAll: opts.highlightAll ?? true,
      findPrevious: !!opts.previous,
      matchDiacritics: false,
    });
  }

  closeFind() {
    this.eventBus.dispatch("findbarclose", { source: this });
    this.findState = { query: "", current: 0, total: 0, status: "idle" };
    this.emit("find", this.findState);
  }

  // ------------------------------------------------------------- selection

  /** Text layers intersected by the current selection, with clipped ranges. */
  private selectionRanges(): { range: Range; textLayer: HTMLElement }[] {
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return [];
    const out: { range: Range; textLayer: HTMLElement }[] = [];
    for (let i = 0; i < sel.rangeCount; i++) {
      const range = sel.getRangeAt(i);
      if (!this.viewerEl.contains(range.commonAncestorContainer) && range.commonAncestorContainer !== this.viewerEl) {
        // A selection that merely touches the viewer is ignored.
        if (!this.viewerEl.contains(range.startContainer) && !this.viewerEl.contains(range.endContainer)) continue;
      }
      for (const tl of this.viewerEl.querySelectorAll<HTMLElement>(".textLayer")) {
        if (!range.intersectsNode(tl)) continue;
        const clipped = clipRangeToText(range, tl);
        if (clipped && clipped.toString().trim()) out.push({ range: clipped, textLayer: tl });
      }
    }
    return out;
  }

  getSelectionInfo(): SelectionInfo | null {
    const ranges = this.selectionRanges();
    if (!ranges.length) return null;
    const text = ranges.map((r) => r.range.toString()).join(" ").replace(/\s+/g, " ").trim();
    const rects = ranges.flatMap((r) => [...r.range.getClientRects()]).filter((r) => r.width > 0 && r.height > 0);
    if (!rects.length) return null;
    const top = Math.min(...rects.map((r) => r.top));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    const left = Math.min(...rects.map((r) => r.left));
    const right = Math.max(...rects.map((r) => r.right));
    return { text, rect: new DOMRect(left, top, right - left, bottom - top) };
  }

  hasTextSelection() {
    return this.selectionRanges().length > 0;
  }

  /**
   * Highlights the current text selection with `color`, creating one native
   * annotation per page touched by the selection. Returns the new editor ids.
   */
  highlightSelection(color: string): string[] {
    const ui = this.uiManager;
    const sel = document.getSelection();
    if (!ui || !sel) return [];
    const parts = this.selectionRanges();
    if (!parts.length) return [];
    ui.unselectAll();
    this.setActiveColor(color);
    const created: string[] = [];
    for (const { range } of parts) {
      const text = range.toString();
      const before = new Set(this.registry.keys());
      sel.removeAllRanges();
      sel.addRange(range);
      ui.highlightSelection(APP_METHOD);
      for (const id of this.registry.keys()) {
        if (!before.has(id)) {
          created.push(id);
          this.capturedText.set(id, text);
          this.createdAt.set(id, Date.now());
        }
      }
    }
    sel.removeAllRanges();
    ui.unselectAll();
    this.emit("annotations", undefined);
    this.emit("textSelection", null);
    return created;
  }

  clearTextSelection() {
    document.getSelection()?.removeAllRanges();
  }

  // ------------------------------------------------------- highlight modes

  /** Sets the color used by new highlights (and by continuous mode). */
  setActiveColor(color: string) {
    this.activeColor = color;
    const ui = this.uiManager;
    if (!ui) return;
    // updateParams applies to selected editors when there are any; we want
    // to change the default for new highlights only.
    if (ui.hasSelection) ui.unselectAll();
    ui.updateParams(AnnotationEditorParamsType.HIGHLIGHT_COLOR, color);
  }

  setContinuous(on: boolean) {
    this.continuous = on;
    this.container.classList.toggle("ar-continuous", on);
  }

  setFreehand(on: boolean) {
    this.freehand = on;
    this.container.classList.toggle("ar-freehand", on);
    if (on && this.uiManager && this.doc) {
      for (let i = 0; i < this.doc.numPages; i++) this.uiManager.getLayer(i)?.enableTextSelection();
    }
  }

  // ------------------------------------------------------------- editors

  get editors(): PdfEditor[] {
    const ui = this.uiManager;
    if (!ui) return [];
    return [...this.registry.values()].filter((e) => ui.getEditor(e.id) === e);
  }

  isDeletedAnnotation(annotationId: string) {
    return this.uiManager?.isDeletedAnnotationElement(annotationId) ?? false;
  }

  editorCreatedAt(id: string) {
    return this.createdAt.get(id) ?? null;
  }

  editorCapturedText(id: string) {
    return this.capturedText.get(id) ?? null;
  }

  getEditor(id: string) {
    return this.uiManager?.getEditor(id) ?? null;
  }

  get selectedEditor(): PdfEditor | null {
    return this.uiManager?.firstSelectedEditor ?? null;
  }

  selectEditor(id: string) {
    const ed = this.getEditor(id);
    if (!ed || !this.uiManager) return false;
    this.uiManager.setSelected(ed);
    return true;
  }

  unselectEditors() {
    this.uiManager?.unselectAll();
  }

  recolorEditor(id: string, color: string) {
    const ui = this.uiManager;
    const ed = this.getEditor(id);
    if (!ui || !ed) return;
    ui.setSelected(ed);
    ui.updateParams(AnnotationEditorParamsType.HIGHLIGHT_COLOR, color);
    this.emit("annotations", undefined);
  }

  deleteEditor(id: string) {
    const ui = this.uiManager;
    const ed = this.getEditor(id);
    if (!ui || !ed) return;
    ui.setSelected(ed);
    ui.delete();
    this.emit("annotations", undefined);
  }

  deleteSelected() {
    if (!this.uiManager?.hasSelection) return false;
    this.uiManager.delete();
    this.emit("annotations", undefined);
    return true;
  }

  /** Sets (or removes, with an empty string) the comment of an editor. Undoable. */
  setEditorComment(id: string, text: string) {
    const ui = this.uiManager;
    const ed = this.getEditor(id);
    if (!ui || !ed) return;
    const before = ed.hasComment ? ed.comment?.text ?? null : null;
    const after = text.trim() ? text : null;
    if (before === after) return;
    const apply = (value: string | null) => {
      const target = this.getEditor(id) ?? ed;
      target.comment = value as never;
      this.emit("annotations", undefined);
    };
    ui.addCommands({ cmd: () => apply(after), undo: () => apply(before), mustExec: true });
  }

  /**
   * Waits until the editor for an existing file annotation is available
   * (its page must have been rendered at least once).
   */
  async editorForAnnotation(annotationId: string, pageIndex: number, timeoutMs = 4000): Promise<PdfEditor | null> {
    const find = () => this.editors.find((e) => e.annotationElementId === annotationId) ?? null;
    let ed = find();
    if (ed) return ed;
    this.goToPage(pageIndex + 1);
    const start = performance.now();
    while (performance.now() - start < timeoutMs) {
      await new Promise((r) => setTimeout(r, 60));
      ed = find();
      if (ed) return ed;
    }
    return null;
  }

  undo() {
    this.uiManager?.undo();
    this.emit("annotations", undefined);
  }

  redo() {
    this.uiManager?.redo();
    this.emit("annotations", undefined);
  }

  // ------------------------------------------------------------- saving

  /** Hash of the pending annotation changes (changes when anything is edited). */
  changesHash(): string {
    const storage = this.doc?.annotationStorage as unknown as { serializable: { hash: string } } | undefined;
    return storage?.serializable.hash ?? "";
  }

  /** Serializes the document with all annotation changes (incremental update). */
  async saveBytes(): Promise<Uint8Array> {
    if (!this.doc) throw new Error("No hay documento abierto");
    // Commit any editor that is being edited before serializing.
    return this.doc.saveDocument();
  }
}

/** Clips a range to the text nodes of a text layer (never to element boxes). */
export function clipRangeToText(range: Range, textLayer: HTMLElement): Range | null {
  const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest(".endOfContent")) return NodeFilter.FILTER_REJECT;
      return node.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  let first: Text | null = null;
  let last: Text | null = null;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (range.intersectsNode(n)) {
      first ??= n;
      last = n;
    }
  }
  if (!first || !last) return null;
  const r = document.createRange();
  if (first === range.startContainer) r.setStart(first, range.startOffset);
  else r.setStart(first, 0);
  if (last === range.endContainer) r.setEnd(last, range.endOffset);
  else r.setEnd(last, last.length);
  return r.collapsed ? null : r;
}
