/**
 * Local file access: File System Access API when available (Chromium: Brave,
 * Edge, Chrome), download fallback otherwise.
 */
import { ConflictError, NeedsPermissionError } from "./errors";

type PermissionMode = { mode: "read" | "readwrite" };
interface HandleWithPermissions extends FileSystemFileHandle {
  queryPermission?(d: PermissionMode): Promise<PermissionState>;
  requestPermission?(d: PermissionMode): Promise<PermissionState>;
}

declare global {
  interface Window {
    showOpenFilePicker?: (opts?: unknown) => Promise<FileSystemFileHandle[]>;
    showSaveFilePicker?: (opts?: unknown) => Promise<FileSystemFileHandle>;
  }
}

const PDF_TYPES = [{ description: "Documentos PDF", accept: { "application/pdf": [".pdf"] } }];

export const fsAccessSupported = () => typeof window !== "undefined" && typeof window.showOpenFilePicker === "function";
export const saveAsSupported = () => typeof window !== "undefined" && typeof window.showSaveFilePicker === "function";

/** Why the original file cannot be overwritten in this browser (shown next to download fallbacks). */
export function noInPlaceSaveReason(): string {
  const isBrave = typeof navigator !== "undefined" && "brave" in navigator;
  if (isBrave) return "Brave desactiva por defecto la escritura directa de archivos. Para guardar sobre el original, activa brave://flags/#file-system-access-api y reinicia el navegador";
  return "Este navegador no permite sobrescribir archivos locales (usa Edge, Chrome o Brave con la API de acceso a archivos para guardar en el original)";
}

export async function pickPdfHandle(): Promise<FileSystemFileHandle | null> {
  if (!fsAccessSupported()) return null;
  try {
    const [handle] = await window.showOpenFilePicker!({ types: PDF_TYPES, excludeAcceptAllOption: false, multiple: false, id: "active-reader-open" });
    return handle ?? null;
  } catch (e) {
    if ((e as DOMException).name === "AbortError") return null;
    throw e;
  }
}

export async function pickSaveHandle(suggestedName: string): Promise<FileSystemFileHandle | null> {
  if (!saveAsSupported()) return null;
  try {
    return await window.showSaveFilePicker!({ suggestedName, types: PDF_TYPES, id: "active-reader-save" });
  } catch (e) {
    if ((e as DOMException).name === "AbortError") return null;
    throw e;
  }
}

export async function hasWritePermission(handle: FileSystemFileHandle) {
  const h = handle as HandleWithPermissions;
  if (!h.queryPermission) return true;
  return (await h.queryPermission({ mode: "readwrite" })) === "granted";
}

/** Must be called from a user gesture to show the browser prompt. */
export async function requestWritePermission(handle: FileSystemFileHandle) {
  const h = handle as HandleWithPermissions;
  if (!h.requestPermission) return true;
  if ((await h.queryPermission?.({ mode: "readwrite" })) === "granted") return true;
  return (await h.requestPermission({ mode: "readwrite" })) === "granted";
}

export async function requestReadPermission(handle: FileSystemFileHandle) {
  const h = handle as HandleWithPermissions;
  if (!h.requestPermission) return true;
  if ((await h.queryPermission?.({ mode: "read" })) === "granted") return true;
  return (await h.requestPermission({ mode: "read" })) === "granted";
}

export async function readHandle(handle: FileSystemFileHandle) {
  const file = await handle.getFile();
  return { bytes: new Uint8Array(await file.arrayBuffer()), lastModified: file.lastModified, name: file.name };
}

/**
 * Writes bytes to a local file handle. Detects modifications made by other
 * programs since we last read/wrote the file (lastModified changed) unless
 * `force` is set.
 */
export async function writeHandle(
  handle: FileSystemFileHandle,
  bytes: Uint8Array,
  opts: { interactive: boolean; expectedLastModified: number | null; force?: boolean },
): Promise<number> {
  let granted = await hasWritePermission(handle);
  if (!granted && opts.interactive) granted = await requestWritePermission(handle);
  if (!granted) throw new NeedsPermissionError("Presiona Ctrl+S para autorizar la escritura del archivo");
  if (!opts.force && opts.expectedLastModified != null) {
    const current = await handle.getFile();
    if (Math.abs(current.lastModified - opts.expectedLastModified) > 1000) {
      throw new ConflictError({
        remoteModified: new Date(current.lastModified).toISOString(),
        remoteVersion: null,
        detail: "El archivo fue modificado en el disco por otro programa después de abrirlo.",
      });
    }
  }
  const writable = await handle.createWritable({ keepExistingData: false });
  try {
    await writable.write(bytes as unknown as ArrayBuffer);
    await writable.close();
  } catch (e) {
    await writable.abort().catch(() => {});
    throw e;
  }
  return (await handle.getFile()).lastModified;
}

export function downloadBytes(bytes: Uint8Array, fileName: string) {
  const blob = new Blob([bytes as unknown as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function downloadText(text: string, fileName: string, mime: string) {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function annotatedName(name: string) {
  return /\.pdf$/i.test(name) ? name : `${name}.pdf`;
}
