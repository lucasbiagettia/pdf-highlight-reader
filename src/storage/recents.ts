/**
 * Recent documents (IndexedDB).
 *  - Local files opened with the File System Access API keep their
 *    FileSystemFileHandle (structured-cloneable), so they can be reopened and
 *    saved in place after the browser asks for permission again.
 *  - Local files without a handle (Firefox, mobile, <input type=file>) keep
 *    a copy of their bytes, up to a size/count limit.
 *  - Google Drive files keep their file id.
 */
import { idb } from "./idb";

export type DocSource =
  | { kind: "local-handle"; handle: FileSystemFileHandle }
  | { kind: "local-copy" }
  | { kind: "drive"; fileId: string }
  | { kind: "sample"; url: string };

export interface RecentDoc {
  key: string; // fingerprint
  name: string;
  title: string | null;
  source: DocSource;
  lastOpened: number;
  numPages: number;
  page: number;
}

const MAX_RECENTS = 20;
const MAX_COPIES = 6;
const MAX_COPY_BYTES = 150 * 1024 * 1024;

export async function listRecents(): Promise<RecentDoc[]> {
  try {
    const all = await idb.all<RecentDoc>("recents");
    return all.sort((a, b) => b.lastOpened - a.lastOpened);
  } catch {
    return [];
  }
}

export async function rememberRecent(doc: RecentDoc, bytes?: Uint8Array) {
  try {
    await idb.set("recents", doc.key, doc);
    if (doc.source.kind === "local-copy" && bytes && bytes.byteLength <= MAX_COPY_BYTES) {
      await idb.set("files", doc.key, bytes);
    }
    await prune();
  } catch (e) {
    console.warn("No se pudo guardar el documento reciente", e);
  }
}

export async function updateRecentCopy(key: string, bytes: Uint8Array) {
  const r = await idb.get<RecentDoc>("recents", key);
  if (r?.source.kind === "local-copy" && bytes.byteLength <= MAX_COPY_BYTES) await idb.set("files", key, bytes);
}

export async function touchRecentPage(key: string, page: number) {
  try {
    const r = await idb.get<RecentDoc>("recents", key);
    if (r && r.page !== page) await idb.set("recents", key, { ...r, page });
  } catch {
    /* ignore */
  }
}

export async function getRecentCopy(key: string): Promise<Uint8Array | undefined> {
  return idb.get<Uint8Array>("files", key);
}

export async function forgetRecent(key: string) {
  await idb.delete("recents", key);
  await idb.delete("files", key);
}

async function prune() {
  const all = await listRecents();
  for (const r of all.slice(MAX_RECENTS)) await forgetRecent(r.key);
  const copies = all.filter((r) => r.source.kind === "local-copy");
  for (const r of copies.slice(MAX_COPIES)) {
    await idb.delete("files", r.key);
    await idb.delete("recents", r.key);
  }
}
