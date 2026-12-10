/**
 * A DocSession groups everything that belongs to one open document:
 * the PDF.js document, annotation store, save manager and save target.
 */
import type { PDFDocumentProxy } from "../pdf/pdfjs";
import { AnnotationStore } from "../pdf/AnnotationStore";
import { ChapterLocator, loadOutline, type OutlineNode } from "../pdf/outline";
import type { ReaderController } from "../pdf/ReaderController";
import { SaveManager, type SaveTarget } from "../save/SaveManager";
import { downloadBytes, hasWritePermission, writeHandle } from "../save/localFile";
import { drive, type DriveFileMeta } from "../drive/drive";
import type { DocSource } from "../storage/recents";
import type { Preferences } from "../storage/prefs";

export interface DocInfo {
  key: string; // fingerprint
  fileName: string;
  title: string;
  author: string | null;
  numPages: number;
}

export function fileTarget(handle: FileSystemFileHandle, initialLastModified: number | null): SaveTarget & { lastModified: number | null } {
  const t = {
    kind: "file" as const,
    label: `${handle.name} (archivo local)`,
    lastModified: initialLastModified,
    canAutosave: () => hasWritePermission(handle),
    async write(bytes: Uint8Array, opts: { interactive: boolean; force?: boolean }) {
      t.lastModified = await writeHandle(handle, bytes, { interactive: opts.interactive, expectedLastModified: t.lastModified, force: opts.force });
    },
  };
  return t;
}

export function driveTarget(meta: DriveFileMeta): SaveTarget & { meta: DriveFileMeta } {
  const t = {
    kind: "drive" as const,
    label: `${meta.name} (Google Drive)`,
    meta,
    canAutosave: () => drive.signedIn,
    async write(bytes: Uint8Array, opts: { interactive: boolean; force?: boolean }) {
      t.meta = { ...t.meta, ...(await drive.update(t.meta.id, bytes, t.meta, opts)) };
    },
  };
  return t;
}

export function downloadTarget(fileName: string): SaveTarget {
  return {
    kind: "download",
    label: "Descarga de una copia",
    canAutosave: () => false,
    async write(bytes: Uint8Array) {
      downloadBytes(bytes, fileName);
    },
  };
}

export class DocSession {
  outline: OutlineNode[] = [];
  store!: AnnotationStore;
  save!: SaveManager;
  scanned = false;
  info: DocInfo;

  constructor(
    readonly doc: PDFDocumentProxy,
    readonly controller: ReaderController,
    public source: DocSource,
    fileName: string,
  ) {
    this.info = { key: doc.fingerprints[0] ?? fileName, fileName, title: fileName.replace(/\.pdf$/i, ""), author: null, numPages: doc.numPages };
  }

  async init(prefs: Preferences) {
    const meta = await this.doc.getMetadata().catch(() => null);
    const info = (meta?.info ?? {}) as { Title?: string; Author?: string };
    const xmpTitle = meta?.metadata?.get("dc:title");
    const xmpAuthor = meta?.metadata?.get("dc:creator");
    this.info.title = (info.Title?.trim() || (typeof xmpTitle === "string" ? xmpTitle : "") || this.info.title).trim();
    this.info.author = (info.Author?.trim() || (typeof xmpAuthor === "string" ? xmpAuthor : "") || "").trim() || null;
    this.outline = await loadOutline(this.doc).catch(() => []);
    this.store = new AnnotationStore(this.doc, this.controller, new ChapterLocator(this.outline));
    this.save = new SaveManager({
      docKey: this.info.key,
      docName: this.info.fileName,
      getBytes: () => this.controller.saveBytes(),
      getHash: () => this.controller.changesHash(),
      autosave: prefs.autosave,
      autosaveDelayMs: prefs.autosaveDelayMs,
      getBaseVersion: () => {
        const t = this.save?.getTarget() as (SaveTarget & { meta?: DriveFileMeta; lastModified?: number | null }) | null;
        if (t?.kind === "drive") return t.meta?.md5Checksum ?? t.meta?.version ?? null;
        if (t?.kind === "file") return t.lastModified != null ? String(t.lastModified) : null;
        return null;
      },
    });
    // Scanned document detection: no text on the first pages.
    const sample = Math.min(this.doc.numPages, 5);
    let withText = 0;
    for (let i = 0; i < sample; i++) if (await this.store.textExtractor.hasText(i).catch(() => false)) withText++;
    this.scanned = withText === 0;
  }

  destroy() {
    this.save?.destroy();
  }
}
