/**
 * Save pipeline:
 *  - dirty tracking: compares PDF.js' annotationStorage hash with the hash
 *    of the last successful write;
 *  - a single serial write queue (never two concurrent writes; requests
 *    made while a write is running are coalesced into one follow-up write);
 *  - debounced autosave to targets that can be written without a gesture;
 *  - recovery copy in IndexedDB while changes are pending or a write failed.
 */
import { Emitter } from "../util/emitter";
import { clearRecovery, writeRecovery } from "../storage/recovery";
import { AuthError, ConflictError, NeedsPermissionError, OfflineError, type ConflictInfo } from "./errors";

export type SaveStatus = "saved" | "saving" | "dirty" | "offline" | "error" | "copy" | "conflict" | "new";

export interface SaveTarget {
  kind: "file" | "drive" | "download";
  label: string;
  /** Whether the target can be written by autosave (no user gesture). */
  canAutosave(): Promise<boolean> | boolean;
  write(bytes: Uint8Array, opts: { interactive: boolean; force?: boolean }): Promise<void>;
}

export interface SaveState {
  status: SaveStatus;
  message: string;
  targetLabel: string | null;
  targetKind: SaveTarget["kind"] | null;
  lastSavedAt: number | null;
  conflict: ConflictInfo | null;
}

interface Options {
  docKey: string;
  docName: string;
  getBytes: () => Promise<Uint8Array>;
  getHash: () => string;
  autosave: boolean;
  autosaveDelayMs: number;
  getBaseVersion?: () => string | null;
}

export class SaveManager extends Emitter<{ state: SaveState }> {
  private target: SaveTarget | null = null;
  private savedHash: string;
  private forceDirty = false;
  private queue: Promise<unknown> = Promise.resolve();
  private pendingSave: Promise<boolean> | null = null;
  private autosaveTimer: ReturnType<typeof setTimeout> | undefined;
  private recoveryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryDelay = 5000;
  private inFlight = false;
  private destroyed = false;
  private abort = new AbortController();
  state: SaveState = { status: "saved", message: "", targetLabel: null, targetKind: null, lastSavedAt: null, conflict: null };

  constructor(private opts: Options) {
    super();
    this.savedHash = opts.getHash();
    window.addEventListener("online", () => this.onOnline(), { signal: this.abort.signal });
    window.addEventListener("offline", () => this.notifyChange(), { signal: this.abort.signal });
  }

  destroy() {
    this.destroyed = true;
    this.abort.abort();
    clearTimeout(this.autosaveTimer);
    clearTimeout(this.recoveryTimer);
    clearTimeout(this.retryTimer);
  }

  configure(p: { autosave?: boolean; autosaveDelayMs?: number }) {
    Object.assign(this.opts, p);
    this.notifyChange();
  }

  setTarget(target: SaveTarget | null) {
    this.target = target;
    this.set({ targetLabel: target?.label ?? null, targetKind: target?.kind ?? null });
    this.notifyChange();
  }

  getTarget() {
    return this.target;
  }

  /** The opened bytes contain changes that are not in the destination yet (recovery). */
  markDirty() {
    this.forceDirty = true;
    this.notifyChange();
  }

  get isDirty() {
    return this.forceDirty || this.opts.getHash() !== this.savedHash;
  }

  private set(p: Partial<SaveState>) {
    this.state = { ...this.state, ...p };
    this.emit("state", this.state);
  }

  /** Call whenever annotations may have changed. */
  notifyChange() {
    if (this.destroyed) return;
    if (this.inFlight) return; // re-evaluated when the write finishes
    if (!this.isDirty) {
      clearTimeout(this.autosaveTimer);
      clearTimeout(this.recoveryTimer);
      if (this.state.status === "dirty" || this.state.status === "offline" || this.state.status === "new") {
        this.set({ status: this.state.targetKind === "download" ? "copy" : "saved", message: "" });
        void clearRecovery(this.opts.docKey);
      }
      return;
    }
    if (this.state.status === "conflict") return; // waiting for the user's decision
    const offline = typeof navigator !== "undefined" && navigator.onLine === false && this.target?.kind === "drive";
    if (this.state.status !== "error") {
      this.set({
        status: offline ? "offline" : this.target && this.target.kind !== "download" ? "dirty" : "new",
        message: offline
          ? "Sin conexión: los cambios se guardan localmente y se subirán al reconectar"
          : this.target && this.target.kind !== "download"
            ? "Cambios pendientes"
            : "Cambios sin guardar en un archivo: usa Guardar (Ctrl+S)",
      });
    }
    this.scheduleRecovery();
    this.scheduleAutosave();
  }

  private scheduleRecovery() {
    clearTimeout(this.recoveryTimer);
    this.recoveryTimer = setTimeout(() => void this.enqueue(() => this.writeRecoveryNow()), 1200);
  }

  private async scheduleAutosave() {
    clearTimeout(this.autosaveTimer);
    if (!this.opts.autosave || !this.target) return;
    if (this.target.kind === "download") return;
    this.autosaveTimer = setTimeout(async () => {
      if (!this.target || !(await this.target.canAutosave())) {
        this.set({ message: "Autoguardado en pausa: presiona Ctrl+S para autorizar la escritura" });
        return;
      }
      void this.save({ interactive: false });
    }, this.opts.autosaveDelayMs);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async writeRecoveryNow(bytes?: Uint8Array) {
    if (!this.isDirty) return;
    try {
      const data = bytes ?? (await this.opts.getBytes());
      await writeRecovery({
        key: this.opts.docKey,
        name: this.opts.docName,
        bytes: data,
        savedAt: Date.now(),
        annotationsHash: this.opts.getHash(),
        baseVersion: this.opts.getBaseVersion?.() ?? null,
      });
    } catch (e) {
      console.warn("No se pudo escribir la copia de recuperación", e);
    }
  }

  /**
   * Saves to the current target. Concurrent calls are coalesced: at most one
   * write runs and at most one more is queued.
   */
  save(opts: { interactive: boolean; force?: boolean }): Promise<boolean> {
    if (this.pendingSave && !opts.force) return this.pendingSave;
    const p = this.enqueue(() => {
      this.pendingSave = null;
      return this.doSave(opts);
    });
    this.pendingSave = p;
    return p;
  }

  private async doSave(opts: { interactive: boolean; force?: boolean }): Promise<boolean> {
    const target = this.target;
    if (!target) return false;
    clearTimeout(this.autosaveTimer);
    clearTimeout(this.retryTimer);
    const hash = this.opts.getHash();
    const wasForced = this.forceDirty;
    if (!wasForced && hash === this.savedHash && !opts.interactive && this.state.status !== "error") return true;
    this.inFlight = true;
    this.set({ status: "saving", message: target.kind === "drive" ? "Guardando en Google Drive…" : "Guardando…" });
    let bytes: Uint8Array | undefined;
    try {
      bytes = await this.opts.getBytes();
      await target.write(bytes, opts);
      this.savedHash = hash;
      if (wasForced) this.forceDirty = false;
      this.retryDelay = 5000;
      this.inFlight = false;
      const now = Date.now();
      this.set({
        status: target.kind === "download" ? "copy" : "saved",
        message: target.kind === "download" ? "Copia descargada: el archivo original no se modificó" : "",
        lastSavedAt: now,
        conflict: null,
      });
      await clearRecovery(this.opts.docKey);
      // Changes made while writing: schedule another round.
      if (this.isDirty) this.notifyChange();
      return true;
    } catch (e) {
      this.inFlight = false;
      if (bytes) await this.writeRecoveryNow(bytes);
      if (e instanceof ConflictError) {
        this.set({ status: "conflict", message: e.message, conflict: e.info });
      } else if (e instanceof NeedsPermissionError) {
        this.set({ status: "dirty", message: e.message });
      } else if (e instanceof OfflineError || (typeof navigator !== "undefined" && navigator.onLine === false)) {
        this.set({ status: "offline", message: "Sin conexión: los cambios quedan guardados localmente" });
      } else if (e instanceof AuthError) {
        this.set({ status: "error", message: `${e.message}. Vuelve a conectar Google Drive y guarda.` });
      } else {
        console.error("Error al guardar", e);
        this.set({ status: "error", message: `Error al guardar: ${(e as Error).message || e}` });
        this.scheduleRetry();
      }
      return false;
    }
  }

  private scheduleRetry() {
    if (!this.opts.autosave || !this.target || this.target.kind === "download") return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.save({ interactive: false }), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 3, 120_000);
  }

  private onOnline() {
    if (this.isDirty && this.target?.kind === "drive") {
      this.set({ status: "dirty", message: "Conexión restablecida" });
      void this.save({ interactive: false });
    }
  }

  /** Writes the recovery copy now (e.g. when the page is being hidden). */
  flush() {
    clearTimeout(this.recoveryTimer);
    if (this.isDirty) void this.enqueue(() => this.writeRecoveryNow());
  }

  /** Called after the user resolves a conflict. */
  resolveConflict() {
    this.set({ status: "dirty", conflict: null, message: "Cambios pendientes" });
  }
}
