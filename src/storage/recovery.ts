/**
 * Recovery copies of documents with unsaved changes (IndexedDB).
 *
 * The copy is the full PDF produced by PDF.js' saveDocument(), i.e. the same
 * bytes that would be written to the file, with the annotations embedded
 * natively. It is a safety net only: it is deleted as soon as the document is
 * written successfully to its real destination.
 */
import { idb } from "./idb";

export interface RecoveryEntry {
  key: string; // document fingerprint
  name: string;
  bytes: Uint8Array;
  savedAt: number;
  annotationsHash: string;
  /** Version of the destination the changes are based on (Drive md5 / file lastModified). */
  baseVersion: string | null;
}

export async function writeRecovery(entry: RecoveryEntry) {
  await idb.set("recovery", entry.key, entry);
}

export async function readRecovery(key: string) {
  try {
    return await idb.get<RecoveryEntry>("recovery", key);
  } catch {
    return undefined;
  }
}

export async function clearRecovery(key: string) {
  try {
    await idb.delete("recovery", key);
  } catch {
    /* ignore */
  }
}

export async function listRecovery(): Promise<Omit<RecoveryEntry, "bytes">[]> {
  try {
    const all = await idb.all<RecoveryEntry>("recovery");
    return all.map(({ bytes: _bytes, ...rest }) => rest);
  } catch {
    return [];
  }
}
