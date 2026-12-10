import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ReaderController, type FindState, type ScrollKind, type SelectionInfo, type SpreadKind, type ZoomMode } from "./pdf/ReaderController";
import type { AnnotationItem } from "./pdf/AnnotationStore";
import type { OutlineNode } from "./pdf/outline";
import { DocSession, downloadTarget, driveTarget, fileTarget } from "./app/session";
import { loadPrefs, loadViewState, savePrefs, saveViewState, type Preferences } from "./storage/prefs";
import { forgetRecent, getRecentCopy, listRecents, rememberRecent, touchRecentPage, type DocSource, type RecentDoc } from "./storage/recents";
import { clearRecovery, readRecovery, type RecoveryEntry } from "./storage/recovery";
import type { SaveState } from "./save/SaveManager";
import { downloadBytes, fsAccessSupported, noInPlaceSaveReason, pickPdfHandle, pickSaveHandle, readHandle, requestReadPermission, requestWritePermission, saveAsSupported } from "./save/localFile";
import { drive, isDriveConfigured, type DriveFileMeta } from "./drive/drive";
import { ACTION_BY_ID, buildLookup, isTypingTarget, matchEvent, resolveBindings, type ActionId } from "./keyboard/shortcuts";
import { Toolbar } from "./ui/Toolbar";
import { StartScreen } from "./ui/StartScreen";
import { OutlinePanel } from "./ui/OutlinePanel";
import { ThumbnailsPanel } from "./ui/ThumbnailsPanel";
import { AnnotationsPanel } from "./ui/AnnotationsPanel";
import { AnnotationMenu, CommentEditor, SearchBar, SelectionMenu } from "./ui/Floating";
import { SettingsDialog } from "./ui/SettingsDialog";
import { ExportDialog } from "./ui/ExportDialog";
import { ConfirmCloseDialog, ConflictDialog, DriveSetupDialog, ErrorDialog, GoToDialog, HelpDialog, RecoveryDialog } from "./ui/Dialogs";
import { SaveIndicator } from "./ui/SaveIndicator";
import { Icon } from "./ui/Icon";
import type { MenuItem } from "./ui/Menu";

type ModalState =
  | { type: "settings"; tab?: "shortcuts" | "colors" | "general" }
  | { type: "export" }
  | { type: "help" }
  | { type: "goto" }
  | { type: "conflict" }
  | { type: "recovery"; entry: RecoveryEntry; resolve: (ok: boolean) => void }
  | { type: "drive-setup" }
  | { type: "confirm-close"; resolve: (choice: "save" | "discard" | "cancel") => void }
  | { type: "error"; message: string };

interface Toast {
  id: number;
  text: string;
}

interface CommentState {
  editorId: string;
  anchor: DOMRect | null;
  quote: string | null;
  initial: string;
}

const SAMPLE_URL = `${import.meta.env.BASE_URL}samples/libro-de-prueba.pdf`;
const isSmallScreen = () => window.matchMedia("(max-width: 760px)").matches;

function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

export default function App() {
  const appRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<ReaderController | null>(null);
  const sessionRef = useRef<DocSession | null>(null);
  const unsubRef = useRef<(() => void)[]>([]);

  const [prefs, setPrefsState] = useState<Preferences>(loadPrefs);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const [session, setSession] = useState<DocSession | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [pageInfo, setPageInfo] = useState({ page: 1, total: 0, label: null as string | null });
  const [scaleInfo, setScaleInfo] = useState<{ scale: number; zoom: ZoomMode }>({ scale: 1, zoom: "auto" });
  const [layout, setLayout] = useState<{ spread: SpreadKind; scroll: ScrollKind; coverAlone: boolean }>({ spread: "single", scroll: "continuous", coverAlone: true });
  const [leftPanel, setLeftPanel] = useState<"outline" | "thumbnails" | null>(null);
  const [rightPanel, setRightPanel] = useState(false);
  const [immersive, setImmersive] = useState<null | "fullscreen" | "css">(null);
  const [toolbarHidden, setToolbarHidden] = useState(false);
  const [immersiveToolbar, setImmersiveToolbar] = useState<"hidden" | "peek" | "pinned">("hidden");
  const [continuous, setContinuous] = useState(false);
  const [freehand, setFreehand] = useState(false);
  const [annotations, setAnnotations] = useState<AnnotationItem[]>([]);
  const [saveState, setSaveState] = useState<SaveState | null>(null);
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [pointerDown, setPointerDown] = useState(false);
  const [selectedEditorId, setSelectedEditorId] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findState, setFindState] = useState<FindState>({ query: "", current: 0, total: 0, status: "idle" });
  const [modal, setModal] = useState<ModalState | null>(null);
  const [comment, setComment] = useState<CommentState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [recents, setRecents] = useState<RecentDoc[]>([]);
  const [manualSelection, setManualSelection] = useState<Set<string>>(new Set());
  const [canBack, setCanBack] = useState(false);
  const [scrollTick, setScrollTick] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [scannedBanner, setScannedBanner] = useState(false);

  const bindings = useMemo(() => resolveBindings(prefs.shortcuts), [prefs.shortcuts]);
  const lookup = useMemo(() => buildLookup(bindings), [bindings]);
  const palette = prefs.palette;
  const activeColor = palette.find((c) => c.id === prefs.activeColorId) ?? palette[0];

  const setPrefs = useCallback((p: Preferences) => {
    setPrefsState(p);
    savePrefs(p);
    sessionRef.current?.save.configure({ autosave: p.autosave, autosaveDelayMs: p.autosaveDelayMs });
  }, []);

  const toast = useCallback((text: string, ms = 3200) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);

  const refreshRecents = useCallback(() => void listRecents().then(setRecents), []);

  // ------------------------------------------------------------ controller
  useEffect(() => {
    const controller = new ReaderController(containerRef.current!, viewerRef.current!);
    controllerRef.current = controller;
    const viewSave = { t: 0 as ReturnType<typeof setTimeout> | 0 };
    const pageSave = { t: 0 as ReturnType<typeof setTimeout> | 0 };
    const offs = [
      controller.on("page", (p) => {
        setPageInfo(p);
        clearTimeout(pageSave.t || undefined);
        pageSave.t = setTimeout(() => sessionRef.current && touchRecentPage(sessionRef.current.info.key, p.page), 1500);
      }),
      controller.on("scale", setScaleInfo),
      controller.on("layout", setLayout),
      controller.on("annotations", () => {
        const s = sessionRef.current;
        if (!s) return;
        s.store.scheduleRebuild();
        s.save.notifyChange();
      }),
      controller.on("editorSelection", ({ editorId }) => setSelectedEditorId(editorId)),
      controller.on("textSelection", setSelection),
      controller.on("find", setFindState),
      controller.on("history", ({ canBack }) => setCanBack(canBack)),
      controller.on("viewArea", (v) => {
        clearTimeout(viewSave.t || undefined);
        viewSave.t = setTimeout(() => sessionRef.current && saveViewState(sessionRef.current.info.key, v), 400);
      }),
    ];
    (window as unknown as { __activeReader: unknown }).__activeReader = {
      controller,
      get session() {
        return sessionRef.current;
      },
    };
    refreshRecents();
    return () => {
      offs.forEach((o) => o());
      controller.destroy();
    };
  }, [refreshRecents]);

  // Theme
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.style.colorScheme = prefs.theme === "dark" ? "dark" : "light";
  }, [prefs.theme]);

  // Keep the controller's active color in sync
  useEffect(() => {
    if (activeColor) controllerRef.current?.setActiveColor(activeColor.hex);
  }, [activeColor, session]);

  // ------------------------------------------------------------- sessions
  const teardownSession = useCallback(() => {
    unsubRef.current.forEach((u) => u());
    unsubRef.current = [];
    sessionRef.current?.destroy();
    sessionRef.current = null;
    setSession(null);
    setAnnotations([]);
    setSaveState(null);
    setSelection(null);
    setSelectedEditorId(null);
    setComment(null);
    setManualSelection(new Set());
    setScannedBanner(false);
    setFindOpen(false);
  }, []);

  const askRecovery = (entry: RecoveryEntry) => new Promise<boolean>((resolve) => setModal({ type: "recovery", entry, resolve }));
  const askClose = () => new Promise<"save" | "discard" | "cancel">((resolve) => setModal({ type: "confirm-close", resolve }));

  /** Returns false when the user cancelled. */
  const confirmLeaveDocument = useCallback(async (): Promise<boolean> => {
    const s = sessionRef.current;
    if (!s || !s.save.isDirty) return true;
    const choice = await askClose();
    setModal(null);
    if (choice === "cancel") return false;
    if (choice === "save") {
      const ok = await saveNowRef.current();
      if (!ok) return false;
    } else {
      s.save.flush();
    }
    return true;
  }, []);

  const openDocument = useCallback(
    async (bytes: Uint8Array, source: DocSource, fileName: string, extra: { lastModified?: number; driveMeta?: DriveFileMeta; recovered?: RecoveryEntry; skipConfirm?: boolean } = {}): Promise<void> => {
      const controller = controllerRef.current;
      if (!controller) return;
      if (!extra.skipConfirm && !(await confirmLeaveDocument())) return;
      setLoading(`Abriendo ${fileName}…`);
      try {
        teardownSession();
        const p = prefsRef.current;
        const small = isSmallScreen();
        const doc = await controller.open(bytes, p.palette, (d) => {
          const saved = loadViewState(d.fingerprints[0] ?? fileName);
          if (saved) return small ? { ...saved, spread: "single" } : saved;
          return { spread: small ? "single" : p.defaultSpread, coverAlone: p.coverAlone, scroll: p.defaultScroll };
        });
        const s = new DocSession(doc, controller, source, fileName);
        await s.init(p);

        if (!extra.recovered) {
          const rec = await readRecovery(s.info.key);
          if (rec && !sameBytes(rec.bytes, bytes)) {
            setLoading(null);
            const ok = await askRecovery(rec);
            setModal(null);
            if (ok) {
              s.destroy();
              return openDocument(rec.bytes, source, fileName, { ...extra, recovered: rec, skipConfirm: true });
            }
            await clearRecovery(s.info.key);
          } else if (rec) await clearRecovery(s.info.key);
        }

        const base = extra.recovered?.baseVersion ?? null;
        if (source.kind === "local-handle") s.save.setTarget(fileTarget(source.handle, base ? Number(base) : (extra.lastModified ?? null)));
        else if (source.kind === "drive" && extra.driveMeta) s.save.setTarget(driveTarget(base ? { ...extra.driveMeta, md5Checksum: base } : extra.driveMeta));
        else s.save.setTarget(null);

        unsubRef.current.push(
          s.store.on("change", (items) => setAnnotations(items)),
          s.save.on("state", (st) => {
            setSaveState(st);
            if (st.status === "conflict") setModal({ type: "conflict" });
          }),
        );
        setSaveState(s.save.state);
        if (extra.recovered) s.save.markDirty();
        else s.save.notifyChange();
        sessionRef.current = s;
        setSession(s);
        setPageInfo({ page: controller.viewer?.currentPageNumber ?? 1, total: doc.numPages, label: controller.viewer?.currentPageLabel ?? null });
        controller.setContinuous(continuousRef.current);
        controller.setFreehand(s.scanned);
        setFreehand(s.scanned);
        setScannedBanner(s.scanned);
        const act = prefsRef.current.palette.find((c) => c.id === prefsRef.current.activeColorId) ?? prefsRef.current.palette[0];
        controller.setActiveColor(act.hex);
        await rememberRecent(
          { key: s.info.key, name: fileName, title: s.info.title, source, lastOpened: Date.now(), numPages: doc.numPages, page: controller.viewer?.currentPageNumber ?? 1 },
          source.kind === "local-copy" ? bytes : undefined,
        );
        refreshRecents();
        if (extra.recovered) toast("Cambios recuperados: guarda para escribirlos en el archivo");
      } catch (e) {
        const err = e as Error;
        teardownSession();
        await controller.close();
        const msg = err?.name === "PasswordException" ? "Se necesita una contraseña válida para abrir este PDF." : err?.name === "InvalidPDFException" ? "El archivo no es un PDF válido o está dañado." : err?.message || String(e);
        setModal({ type: "error", message: `No se pudo abrir «${fileName}»: ${msg}` });
      } finally {
        setLoading(null);
      }
    },
    [confirmLeaveDocument, refreshRecents, teardownSession, toast],
  );

  const continuousRef = useRef(continuous);
  continuousRef.current = continuous;

  const closeDocument = useCallback(async () => {
    if (!(await confirmLeaveDocument())) return;
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    setImmersive(null);
    teardownSession();
    await controllerRef.current?.close();
    refreshRecents();
  }, [confirmLeaveDocument, refreshRecents, teardownSession]);

  // ------------------------------------------------------------- opening
  const openLocal = useCallback(async () => {
    if (!fsAccessSupported()) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const handle = await pickPdfHandle();
      if (!handle) return;
      const { bytes, lastModified, name } = await readHandle(handle);
      // Ask once for write access so autosave can write in place.
      await requestWritePermission(handle).catch(() => false);
      await openDocument(bytes, { kind: "local-handle", handle }, name, { lastModified });
    } catch (e) {
      setModal({ type: "error", message: `No se pudo abrir el archivo: ${(e as Error).message}` });
    }
  }, [openDocument]);

  const openSample = useCallback(async () => {
    setLoading("Cargando el PDF de prueba…");
    try {
      const res = await fetch(SAMPLE_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      await openDocument(bytes, { kind: "sample", url: SAMPLE_URL }, "libro-de-prueba.pdf");
    } catch (e) {
      setLoading(null);
      setModal({ type: "error", message: `No se pudo cargar el PDF de prueba: ${(e as Error).message}` });
    }
  }, [openDocument]);

  const openDrive = useCallback(async () => {
    if (!isDriveConfigured()) {
      setModal({ type: "drive-setup" });
      return;
    }
    try {
      // The Picker lives outside the fullscreen element.
      if (document.fullscreenElement) await document.exitFullscreen();
      const picked = await drive.pickPdf();
      if (!picked) return;
      setLoading(`Descargando ${picked.name} de Google Drive…`);
      const meta = await drive.getMetadata(picked.id, true);
      const bytes = await drive.download(picked.id, true);
      await openDocument(bytes, { kind: "drive", fileId: meta.id }, meta.name, { driveMeta: meta });
    } catch (e) {
      setLoading(null);
      setModal({ type: "error", message: `Google Drive: ${(e as Error).message}` });
    }
  }, [openDocument]);

  const openRecent = useCallback(
    async (r: RecentDoc) => {
      try {
        if (r.source.kind === "local-handle") {
          const handle = r.source.handle;
          if (!(await requestReadPermission(handle))) throw new Error("No se otorgó permiso para leer el archivo");
          const { bytes, lastModified, name } = await readHandle(handle);
          await requestWritePermission(handle).catch(() => false);
          await openDocument(bytes, { kind: "local-handle", handle }, name, { lastModified });
        } else if (r.source.kind === "local-copy") {
          const bytes = await getRecentCopy(r.key);
          if (!bytes) throw new Error("La copia local ya no está disponible");
          await openDocument(bytes, { kind: "local-copy" }, r.name);
        } else if (r.source.kind === "sample") {
          await openSample();
        } else if (r.source.kind === "drive") {
          if (!isDriveConfigured()) return setModal({ type: "drive-setup" });
          setLoading(`Descargando ${r.name} de Google Drive…`);
          const meta = await drive.getMetadata(r.source.fileId, true);
          const bytes = await drive.download(r.source.fileId, true);
          await openDocument(bytes, { kind: "drive", fileId: meta.id }, meta.name, { driveMeta: meta });
        }
      } catch (e) {
        setLoading(null);
        setModal({ type: "error", message: `No se pudo abrir «${r.name}»: ${(e as Error).message}` });
      }
    },
    [openDocument, openSample],
  );

  const onFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await openDocument(new Uint8Array(await file.arrayBuffer()), { kind: "local-copy" }, file.name, { lastModified: file.lastModified });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const item = [...e.dataTransfer.items].find((i) => i.kind === "file");
    if (!item) return;
    // Both calls must happen synchronously inside the drop event.
    const handlePromise = (item as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }).getAsFileSystemHandle?.();
    const file = item.getAsFile();
    void (async () => {
      if (!file || !(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
        toast("Solo se pueden abrir archivos PDF");
        return;
      }
      const handle = (await handlePromise?.catch(() => null)) ?? null;
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (handle && handle.kind === "file") {
        await requestWritePermission(handle as FileSystemFileHandle).catch(() => false);
        await openDocument(bytes, { kind: "local-handle", handle: handle as FileSystemFileHandle }, file.name, { lastModified: file.lastModified });
      } else await openDocument(bytes, { kind: "local-copy" }, file.name, { lastModified: file.lastModified });
    })();
  };

  // ------------------------------------------------------------- saving
  const saveAs = useCallback(async (): Promise<boolean> => {
    const s = sessionRef.current;
    if (!s) return false;
    const name = s.info.fileName;
    if (saveAsSupported()) {
      let handle: FileSystemFileHandle | null = null;
      try {
        handle = await pickSaveHandle(name);
      } catch (e) {
        setModal({ type: "error", message: `No se pudo elegir el destino: ${(e as Error).message}` });
        return false;
      }
      if (!handle) return false;
      s.save.setTarget(fileTarget(handle, null));
      s.source = { kind: "local-handle", handle };
      const ok = await s.save.save({ interactive: true, force: true });
      if (ok) {
        await rememberRecent({ key: s.info.key, name: handle.name, title: s.info.title, source: s.source, lastOpened: Date.now(), numPages: s.info.numPages, page: pageInfo.page });
        toast(`Guardado en ${handle.name}`);
      }
      return ok;
    }
    s.save.setTarget(downloadTarget(name));
    const ok = await s.save.save({ interactive: true, force: true });
    if (ok) toast(`Se descargó el PDF anotado. ${noInPlaceSaveReason()}.`, 10_000);
    return ok;
  }, [pageInfo.page, toast]);

  const saveNow = useCallback(async (): Promise<boolean> => {
    const s = sessionRef.current;
    if (!s) return false;
    const target = s.save.getTarget();
    if (!target || target.kind === "download") return saveAs();
    if (target.kind === "drive" && !drive.signedIn) {
      try {
        await drive.getToken(true);
      } catch (e) {
        setModal({ type: "error", message: `Google Drive: ${(e as Error).message}` });
        return false;
      }
    }
    const ok = await s.save.save({ interactive: true });
    if (ok) toast(target.kind === "drive" ? "Guardado en Google Drive" : "Guardado");
    return ok;
  }, [saveAs, toast]);
  const saveNowRef = useRef(saveNow);
  saveNowRef.current = saveNow;

  const downloadCopy = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    try {
      downloadBytes(await controllerRef.current!.saveBytes(), s.info.fileName);
      toast("Se descargó una copia anotada; el archivo original no se modificó");
    } catch (e) {
      setModal({ type: "error", message: `No se pudo generar el PDF: ${(e as Error).message}` });
    }
  }, [toast]);

  // Warn before closing with pending changes
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      const s = sessionRef.current;
      if (s?.save.isDirty) {
        s.save.flush();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") sessionRef.current?.save.flush();
    };
    window.addEventListener("beforeunload", onBefore);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", onBefore);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  // ------------------------------------------------------------- fullscreen
  useEffect(() => {
    const onChange = () => {
      const el = appRef.current;
      if (document.fullscreenElement === el) {
        setImmersive("fullscreen");
        setImmersiveToolbar("hidden");
      } else setImmersive((v) => (v === "fullscreen" ? null : v));
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = appRef.current!;
    if (immersive === "fullscreen") {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    if (immersive === "css") {
      setImmersive(null);
      return;
    }
    if (document.fullscreenEnabled && el.requestFullscreen) {
      try {
        await el.requestFullscreen({ navigationUI: "hide" });
        // Keep Esc for the app (close panels…); a long press still exits.
        const kb = (navigator as Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void> } }).keyboard;
        await kb?.lock?.(["Escape"]).catch(() => {});
        return;
      } catch {
        /* fall back to CSS immersive mode */
      }
    }
    setImmersive("css");
    setImmersiveToolbar("hidden");
  }, [immersive]);

  // --------------------------------------------------------------- actions
  const ensureEditor = useCallback(async (it: AnnotationItem) => {
    const c = controllerRef.current!;
    if (it.editorId && c.getEditor(it.editorId)) return c.getEditor(it.editorId);
    if (it.annotationId) return c.editorForAnnotation(it.annotationId, it.pageIndex);
    return null;
  }, []);

  const openCommentFor = useCallback(
    (editorId: string, anchor?: DOMRect | null, quote?: string | null) => {
      const c = controllerRef.current!;
      const ed = c.getEditor(editorId);
      const item = sessionRef.current?.store.list.find((a) => a.editorId === editorId);
      setComment({
        editorId,
        anchor: anchor ?? ed?.div?.getBoundingClientRect() ?? null,
        quote: quote ?? item?.text ?? null,
        initial: (ed?.hasComment ? ed.comment?.text : null) ?? item?.comment ?? "",
      });
    },
    [],
  );

  const applyColor = useCallback(
    (index: number) => {
      const c = controllerRef.current;
      const color = prefsRef.current.palette[index];
      if (!c || !color || !sessionRef.current) return;
      if (c.hasTextSelection()) {
        c.highlightSelection(color.hex);
        setPrefs({ ...prefsRef.current, activeColorId: color.id });
        return;
      }
      const sel = c.selectedEditor;
      if (sel) {
        c.recolorEditor(sel.id, color.hex);
        return;
      }
      setPrefs({ ...prefsRef.current, activeColorId: color.id });
      c.setActiveColor(color.hex);
      toast(`Color activo: ${color.name}`);
    },
    [setPrefs, toast],
  );

  const commentAction = useCallback(() => {
    const c = controllerRef.current;
    if (!c || !sessionRef.current) return;
    if (c.hasTextSelection()) {
      const info = c.getSelectionInfo();
      const ids = c.highlightSelection(activeColor.hex);
      if (ids.length) openCommentFor(ids[ids.length - 1], info?.rect ?? null, info?.text ?? null);
      return;
    }
    const sel = c.selectedEditor;
    if (sel) return openCommentFor(sel.id);
    toast("Selecciona texto o un subrayado para comentar");
  }, [activeColor, openCommentFor, toast]);

  const openSearch = useCallback(() => {
    setFindOpen(true);
    setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 0);
  }, []);

  const closeSearch = useCallback(() => {
    setFindOpen(false);
    controllerRef.current?.closeFind();
    containerRef.current?.focus({ preventScroll: true });
  }, []);

  const toggleToolbar = useCallback(() => {
    if (immersive) setImmersiveToolbar((s) => (s === "pinned" ? "hidden" : "pinned"));
    else setToolbarHidden((h) => !h);
  }, [immersive]);

  const escape = useCallback(() => {
    const c = controllerRef.current;
    if (modal) return setModal(null);
    if (comment) return setComment(null);
    if (findOpen) return closeSearch();
    if (c?.hasTextSelection()) return c.clearTextSelection();
    if (leftPanel || rightPanel) {
      setLeftPanel(null);
      setRightPanel(false);
      return;
    }
    if (c?.selectedEditor) return c.unselectEditors();
    if (immersive && immersiveToolbar !== "hidden") return setImmersiveToolbar("hidden");
    if (freehand && !sessionRef.current?.scanned) {
      setFreehand(false);
      c?.setFreehand(false);
      return;
    }
    if (continuous) {
      setContinuous(false);
      c?.setContinuous(false);
      return;
    }
    if (immersive) void toggleFullscreen();
  }, [modal, comment, findOpen, closeSearch, immersive, immersiveToolbar, leftPanel, rightPanel, freehand, continuous, toggleFullscreen]);

  const run = useCallback(
    (action: ActionId) => {
      const c = controllerRef.current;
      const hasDoc = !!sessionRef.current && !!c;
      if (!hasDoc && !["file.open", "help", "escape"].includes(action)) return;
      switch (action) {
        case "highlight.c1":
        case "highlight.c2":
        case "highlight.c3":
        case "highlight.c4":
        case "highlight.c5":
          return applyColor(Number(action.slice(-1)) - 1);
        case "mode.continuous": {
          const on = !continuous;
          setContinuous(on);
          c!.setContinuous(on);
          if (on && c!.hasTextSelection()) c!.highlightSelection(activeColor.hex);
          toast(on ? `Subrayado continuo activado (${activeColor.name})` : "Subrayado continuo desactivado");
          return;
        }
        case "mode.freehand": {
          const on = !freehand;
          setFreehand(on);
          c!.setFreehand(on);
          toast(on ? "Resaltado manual: arrastra sobre la página fuera del texto" : "Resaltado manual desactivado");
          return;
        }
        case "view.fullscreen":
          return void toggleFullscreen();
        case "view.spread":
          return c!.toggleSpread();
        case "view.scrollMode":
          return c!.setScroll(c!.layout.scroll === "paged" ? "continuous" : "paged");
        case "view.toolbar":
          return toggleToolbar();
        case "panel.outline":
          return setLeftPanel((p) => (p === "outline" ? null : "outline"));
        case "panel.thumbnails":
          return setLeftPanel((p) => (p === "thumbnails" ? null : "thumbnails"));
        case "panel.annotations":
          return setRightPanel((r) => !r);
        case "annotation.comment":
          return commentAction();
        case "annotation.delete":
          if (c!.deleteSelected()) toast("Anotación eliminada (Ctrl+Z para deshacer)");
          return;
        case "export":
          return setModal({ type: "export" });
        case "file.save":
          return void saveNow();
        case "file.saveAs":
          return void saveAs();
        case "file.open":
          return void openLocal();
        case "edit.undo":
          return c!.undo();
        case "edit.redo":
          return c!.redo();
        case "search":
          return openSearch();
        case "zoom.in":
          return c!.zoomIn();
        case "zoom.out":
          return c!.zoomOut();
        case "zoom.fitWidth":
          return c!.setZoom("page-width");
        case "zoom.fitPage":
          return c!.setZoom("page-fit");
        case "zoom.fitHeight":
          return c!.setZoom("page-height");
        case "nav.prevPage":
          return c!.previousPage();
        case "nav.nextPage":
          return c!.nextPage();
        case "nav.scrollUp":
          return c!.scrollLines(-1);
        case "nav.scrollDown":
          return c!.scrollLines(1);
        case "nav.forward":
          return c!.advance(1);
        case "nav.back":
          return c!.advance(-1);
        case "nav.first":
          return c!.firstPage();
        case "nav.last":
          return c!.lastPage();
        case "nav.goto":
          return setModal({ type: "goto" });
        case "history.back":
          return c!.historyBack();
        case "history.forward":
          return c!.historyForward();
        case "escape":
          return escape();
        case "help":
          return setModal({ type: "help" });
      }
    },
    [applyColor, continuous, freehand, activeColor, toggleFullscreen, toggleToolbar, commentAction, saveNow, saveAs, openLocal, openSearch, escape, toast],
  );

  // ---------------------------------------------------------- keyboard
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest?.("[data-capture]")) return; // shortcut capture box in settings
    const action = matchEvent(e, lookup);
    if (!action) return;
    const def = ACTION_BY_ID.get(action)!;
    const typing = isTypingTarget(target);
    if (typing && !def.allowInInputs) return;
    if (action === "escape" && typing) {
      // Fields with their own Esc handling (comment, search) take care of it.
      if (target?.closest(".comment-editor, .search-bar")) return;
      target?.blur();
      e.preventDefault();
      return;
    }
    if (modal && action !== "escape") return; // dialogs own the keyboard
    if (e.repeat && !action.startsWith("nav.") && !action.startsWith("zoom.") && !action.startsWith("edit.")) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    run(action);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    // Keys typed in our own fields must not reach PDF.js' window listener.
    const guard = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) && appRef.current?.contains(e.target as Node)) e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    document.addEventListener("keydown", guard);
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      document.removeEventListener("keydown", guard);
    };
  }, []);

  // Pointer state (selection menu only appears once the drag ended)
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (containerRef.current?.contains(e.target as Node)) setPointerDown(true);
    };
    const up = () => setPointerDown(false);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);

  // Reposition the annotation menu while scrolling
  useEffect(() => {
    const el = containerRef.current;
    if (!el || (!selectedEditorId && !comment)) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setScrollTick((t) => t + 1));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [selectedEditorId, comment]);

  // ------------------------------------------------------- panel handlers
  const smallOrImmersive = () => isSmallScreen() || !!immersive;
  const navigateToAnnotation = useCallback(
    async (it: AnnotationItem) => {
      const c = controllerRef.current!;
      c.revealPdfPoint(it.pageIndex, it.left, it.top);
      if (smallOrImmersive()) setRightPanel(false);
      if (!it.editable) return;
      const ed = await ensureEditor(it);
      if (ed) {
        c.selectEditor(ed.id);
        c.revealPdfPoint(it.pageIndex, it.left, it.top);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ensureEditor, immersive],
  );

  const navigateOutline = useCallback(
    (n: OutlineNode) => {
      const c = controllerRef.current!;
      if (n.dest) c.goToDestination(n.dest);
      else if (n.pageIndex !== null) c.goToPage(n.pageIndex + 1);
      else if (n.url) window.open(n.url, "_blank", "noopener");
      if (smallOrImmersive()) setLeftPanel(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [immersive],
  );

  // --------------------------------------------------------- derived UI
  const selectedItem = useMemo(() => annotations.find((a) => a.editorId === selectedEditorId) ?? null, [annotations, selectedEditorId]);
  const toolbarVisible = !!session && (immersive ? immersiveToolbar !== "hidden" : !toolbarHidden || immersiveToolbar === "peek");
  const floatingToolbar = !!immersive || toolbarHidden;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const onAppMouseMove = (e: React.MouseEvent) => {
    if (!session || !prefs.revealToolbarOnEdge) return;
    if (!(immersive || toolbarHidden)) return;
    if (e.clientY <= 6 && immersiveToolbar === "hidden") {
      clearTimeout(hideTimer.current);
      setImmersiveToolbar("peek");
    }
  };

  const menuItems: MenuItem[] = [
    { label: "Abrir…", hint: "Ctrl+O", onSelect: () => void openLocal() },
    { label: "Abrir desde Google Drive…", onSelect: () => void openDrive() },
    { separator: true, label: "" },
    { label: "Guardar", hint: "Ctrl+S", onSelect: () => void saveNow() },
    { label: "Guardar como…", hint: "Ctrl+Mayús+S", onSelect: () => void saveAs() },
    { label: "Descargar PDF anotado", onSelect: () => void downloadCopy() },
    { label: "Exportar anotaciones…", hint: "E", onSelect: () => setModal({ type: "export" }) },
    { separator: true, label: "" },
    { label: "Deshacer", hint: "Ctrl+Z", onSelect: () => controllerRef.current?.undo() },
    { label: "Rehacer", hint: "Ctrl+Mayús+Z", onSelect: () => controllerRef.current?.redo() },
    { label: "Ir a la página…", hint: "G", onSelect: () => setModal({ type: "goto" }) },
    { separator: true, label: "" },
    { label: "Tema claro", checked: prefs.theme === "light", onSelect: () => setPrefs({ ...prefs, theme: "light" }) },
    { label: "Tema sepia", checked: prefs.theme === "sepia", onSelect: () => setPrefs({ ...prefs, theme: "sepia" }) },
    { label: "Tema oscuro", checked: prefs.theme === "dark", onSelect: () => setPrefs({ ...prefs, theme: "dark" }) },
    { label: "Portada sola en dos páginas", checked: layout.coverAlone, onSelect: () => controllerRef.current?.setSpread(layout.spread, !layout.coverAlone) },
    { label: "Ocultar herramientas", hint: "T", onSelect: () => toggleToolbar() },
    { separator: true, label: "" },
    { label: "Configuración…", onSelect: () => setModal({ type: "settings" }) },
    { label: "Atajos de teclado", hint: "?", onSelect: () => setModal({ type: "help" }) },
    { label: "Cerrar documento", onSelect: () => void closeDocument() },
  ];

  const showSelectionMenu = !!session && !!selection && !pointerDown && !continuous && prefs.showSelectionMenu && !modal && !comment;
  const showAnnotationMenu = !!session && !!selectedEditorId && !selection && !modal && !comment;
  const bookMeta = session ? { title: session.info.title, author: session.info.author, fileName: session.info.fileName, numPages: session.info.numPages } : null;
  const loadAll = useCallback(() => sessionRef.current!.store.complete(), []);

  return (
    <div
      ref={appRef}
      className={`app ${immersive ? "immersive" : ""} ${immersive === "css" ? "immersive-css" : ""} ${toolbarVisible ? "" : "no-toolbar"} ${floatingToolbar ? "floating-toolbar" : ""}`}
      data-theme={prefs.theme}
      data-testid="app"
      data-immersive={immersive ?? undefined}
      onMouseMove={onAppMouseMove}
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={onDrop}
    >
      {toolbarVisible && session && (
        <Toolbar
          floating={floatingToolbar}
          title={session.info.title}
          page={pageInfo.page}
          total={pageInfo.total || session.info.numPages}
          pageLabel={pageInfo.label}
          scale={scaleInfo.scale}
          zoom={scaleInfo.zoom}
          spread={layout.spread}
          scroll={layout.scroll}
          coverAlone={layout.coverAlone}
          palette={palette}
          activeColorId={activeColor.id}
          continuous={continuous}
          freehand={freehand}
          leftPanel={leftPanel}
          rightPanel={rightPanel}
          immersive={!!immersive}
          saveState={saveState}
          bindings={bindings}
          canBack={canBack}
          menuItems={menuItems}
          onAction={run}
          onColor={(id) => applyColor(palette.findIndex((c) => c.id === id))}
          onGoTo={(label) => {
            if (!controllerRef.current?.goToPageLabel(label)) toast("Página no encontrada");
          }}
          onZoom={(z) => controllerRef.current?.setZoom(z)}
          onSaveClick={() => void saveNow()}
          onPointerEnter={() => clearTimeout(hideTimer.current)}
          onPointerLeave={() => {
            if (immersiveToolbar !== "peek") return;
            clearTimeout(hideTimer.current);
            hideTimer.current = setTimeout(() => {
              if (!appRef.current?.querySelector("[data-menu-open]")) setImmersiveToolbar("hidden");
            }, 900);
          }}
        />
      )}

      <div className="workspace">
        {session && leftPanel && (
          <aside className="panel left" aria-label={leftPanel === "outline" ? "Índice" : "Miniaturas"}>
            <div className="panel-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={leftPanel === "outline"} className={`tab ${leftPanel === "outline" ? "active" : ""}`} onClick={() => setLeftPanel("outline")}>
                Índice
              </button>
              <button type="button" role="tab" aria-selected={leftPanel === "thumbnails"} className={`tab ${leftPanel === "thumbnails" ? "active" : ""}`} onClick={() => setLeftPanel("thumbnails")}>
                Miniaturas
              </button>
              <button type="button" className="icon-btn sm panel-close" onClick={() => setLeftPanel(null)} aria-label="Cerrar panel">
                <Icon name="x" size={15} />
              </button>
            </div>
            {leftPanel === "outline" ? (
              <OutlinePanel outline={session.outline} currentPage={pageInfo.page} onNavigate={navigateOutline} />
            ) : (
              <ThumbnailsPanel
                doc={session.doc}
                currentPage={pageInfo.page}
                onNavigate={(n) => {
                  controllerRef.current?.goToPage(n);
                  if (smallOrImmersive()) setLeftPanel(null);
                }}
              />
            )}
          </aside>
        )}

        <main className="reader" ref={readerRef} aria-label="Área de lectura">
          <div ref={containerRef} className="viewerContainer" tabIndex={-1} data-testid="viewer-container">
            <div ref={viewerRef} className="pdfViewer" />
          </div>
          {!session && !loading && (
            <StartScreen
              recents={recents}
              driveConfigured={isDriveConfigured()}
              onOpenLocal={() => void openLocal()}
              onOpenDrive={() => void openDrive()}
              onOpenSample={() => void openSample()}
              onOpenRecent={(r) => void openRecent(r)}
              onForgetRecent={(r) => void forgetRecent(r.key).then(refreshRecents)}
              onHelp={() => setModal({ type: "help" })}
              onSettings={() => setModal({ type: "settings" })}
            />
          )}
          {findOpen && session && (
            <SearchBar
              state={findState}
              inputRef={searchInputRef}
              onSearch={(q, opts) => controllerRef.current?.find(q, opts)}
              onClose={closeSearch}
            />
          )}
          {scannedBanner && (
            <div className="banner" role="status">
              Este documento no tiene capa de texto (parece escaneado). Puedes resaltar a mano alzada (M), pero la extracción del texto subrayado requiere OCR, que esta versión no incluye.
              <button type="button" className="icon-btn sm" onClick={() => setScannedBanner(false)} aria-label="Cerrar aviso">
                <Icon name="x" size={14} />
              </button>
            </div>
          )}
          {showSelectionMenu && (
            <SelectionMenu
              anchor={selection!.rect}
              container={readerRef.current}
              palette={palette}
              onColor={(_hex, id) => applyColor(palette.findIndex((c) => c.id === id))}
              onComment={commentAction}
              onCopy={async () => {
                try {
                  await navigator.clipboard.writeText(selection!.text);
                  toast("Texto copiado");
                } catch {
                  toast("El navegador no permitió copiar");
                }
              }}
            />
          )}
          {showAnnotationMenu && (
            <AnnotationMenu
              getAnchor={() => controllerRef.current?.getEditor(selectedEditorId!)?.div?.getBoundingClientRect() ?? null}
              container={readerRef.current}
              palette={palette}
              currentColor={controllerRef.current?.getEditor(selectedEditorId!)?.color ?? null}
              scrollTick={scrollTick + annotations.length}
              onColor={(hex) => controllerRef.current?.recolorEditor(selectedEditorId!, hex)}
              onComment={() => openCommentFor(selectedEditorId!)}
              onDelete={() => {
                controllerRef.current?.deleteEditor(selectedEditorId!);
                toast("Anotación eliminada (Ctrl+Z para deshacer)");
              }}
            />
          )}
          {comment && (
            <CommentEditor
              key={comment.editorId}
              anchor={comment.anchor}
              container={readerRef.current}
              initial={comment.initial}
              quote={comment.quote}
              onCancel={() => setComment(null)}
              onSave={(text) => {
                controllerRef.current?.setEditorComment(comment.editorId, text);
                setComment(null);
                toast(text.trim() ? "Comentario guardado" : "Comentario eliminado");
              }}
            />
          )}
          {loading && (
            <div className="loading" role="status">
              <span className="spinner" /> {loading}
            </div>
          )}
          {session && immersive && !toolbarVisible && saveState && saveState.status !== "saved" && (
            <div className="immersive-status">
              <SaveIndicator state={saveState} compact onClick={() => void saveNow()} />
            </div>
          )}
          {session && immersive && !toolbarVisible && (
            <button type="button" className="toolbar-handle" onClick={() => setImmersiveToolbar("pinned")} aria-label="Mostrar herramientas (T)" title="Mostrar herramientas (T)">
              <Icon name="down" size={14} />
            </button>
          )}
        </main>

        {session && rightPanel && (
          <aside className="panel right">
            <AnnotationsPanel
              items={annotations}
              palette={palette}
              selectedKey={selectedItem?.key ?? null}
              manualSelection={manualSelection}
              onToggleManual={(k) =>
                setManualSelection((s) => {
                  const n = new Set(s);
                  if (n.has(k)) n.delete(k);
                  else n.add(k);
                  return n;
                })
              }
              onSetManual={setManualSelection}
              onNavigate={(it) => void navigateToAnnotation(it)}
              onComment={async (it) => {
                const ed = await ensureEditor(it);
                if (ed) openCommentFor(ed.id, null, it.text);
                else toast("No se pudo editar esta anotación");
              }}
              onRecolor={async (it, hex) => {
                const ed = await ensureEditor(it);
                if (ed) controllerRef.current?.recolorEditor(ed.id, hex);
              }}
              onDelete={async (it) => {
                const ed = await ensureEditor(it);
                if (ed) {
                  controllerRef.current?.deleteEditor(ed.id);
                  toast("Anotación eliminada (Ctrl+Z para deshacer)");
                }
              }}
              onExport={() => setModal({ type: "export" })}
            />
          </aside>
        )}
      </div>

      {dragOver && <div className="drop-overlay">Suelta el PDF para abrirlo</div>}

      {modal?.type === "settings" && <SettingsDialog prefs={prefs} onChange={setPrefs} onClose={() => setModal(null)} initialTab={modal.tab} />}
      {modal?.type === "help" && <HelpDialog bindings={bindings} onClose={() => setModal(null)} onEdit={() => setModal({ type: "settings", tab: "shortcuts" })} />}
      {modal?.type === "export" && session && bookMeta && (
        <ExportDialog load={loadAll} meta={bookMeta} palette={palette} manualSelection={manualSelection} onClose={() => setModal(null)} onToast={toast} />
      )}
      {modal?.type === "goto" && session && <GoToDialog total={session.info.numPages} onGo={(l) => controllerRef.current!.goToPageLabel(l)} onClose={() => setModal(null)} />}
      {modal?.type === "drive-setup" && <DriveSetupDialog onClose={() => setModal(null)} />}
      {modal?.type === "error" && <ErrorDialog message={modal.message} onClose={() => setModal(null)} />}
      {modal?.type === "recovery" && (
        <RecoveryDialog
          name={modal.entry.name}
          savedAt={modal.entry.savedAt}
          onRecover={() => modal.resolve(true)}
          onDiscard={() => modal.resolve(false)}
        />
      )}
      {modal?.type === "confirm-close" && (
        <ConfirmCloseDialog onSave={() => modal.resolve("save")} onDiscard={() => modal.resolve("discard")} onCancel={() => modal.resolve("cancel")} />
      )}
      {modal?.type === "conflict" && session && saveState?.conflict && (
        <ConflictDialog
          info={saveState.conflict}
          kind={session.save.getTarget()?.kind === "drive" ? "drive" : "file"}
          onCancel={() => {
            session.save.resolveConflict();
            setModal(null);
          }}
          onOverwrite={() => {
            setModal(null);
            session.save.resolveConflict();
            void session.save.save({ interactive: true, force: true });
          }}
          onDownload={() => {
            void downloadCopy();
          }}
          onCopy={async () => {
            setModal(null);
            session.save.resolveConflict();
            const t = session.save.getTarget() as ReturnType<typeof driveTarget> | null;
            if (t?.kind === "drive") {
              try {
                const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
                const bytes = await controllerRef.current!.saveBytes();
                const created = await drive.create(`${t.meta.name.replace(/\.pdf$/i, "")} (copia ${stamp}).pdf`, bytes, t.meta.parents);
                session.save.setTarget(driveTarget(created));
                session.source = { kind: "drive", fileId: created.id };
                await session.save.save({ interactive: true, force: true });
                toast(`Copia creada en Google Drive: ${created.name}`);
              } catch (e) {
                setModal({ type: "error", message: `No se pudo crear la copia: ${(e as Error).message}` });
              }
            } else void saveAs();
          }}
        />
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
      </div>
      <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" hidden onChange={onFileInput} data-testid="file-input" />
    </div>
  );
}
