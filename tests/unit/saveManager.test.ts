import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const recovery = vi.hoisted(() => ({ writes: [] as unknown[], clears: 0 }));
vi.mock("../../src/storage/recovery", () => ({
  writeRecovery: async (e: unknown) => void recovery.writes.push(e),
  clearRecovery: async () => void recovery.clears++,
}));

import { SaveManager, type SaveTarget } from "../../src/save/SaveManager";
import { ConflictError, NeedsPermissionError } from "../../src/save/errors";

let hash = "h0";
function manager(autosave = true) {
  return new SaveManager({
    docKey: "doc",
    docName: "doc.pdf",
    getBytes: async () => new TextEncoder().encode(`%PDF ${hash}`),
    getHash: () => hash,
    autosave,
    autosaveDelayMs: 1000,
  });
}
function target(write: SaveTarget["write"], kind: SaveTarget["kind"] = "file"): SaveTarget & { writes: string[] } {
  const writes: string[] = [];
  return {
    kind,
    label: "doc.pdf",
    writes,
    canAutosave: () => true,
    write: async (b, o) => {
      writes.push(new TextDecoder().decode(b));
      await write(b, o);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  hash = "h0";
  recovery.writes = [];
  recovery.clears = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SaveManager", () => {
  it("is clean right after opening and becomes dirty on changes", () => {
    const m = manager();
    expect(m.isDirty).toBe(false);
    hash = "h1";
    expect(m.isDirty).toBe(true);
  });

  it("autosaves after the debounce, once, and clears the recovery copy", async () => {
    const m = manager();
    const t = target(async () => {});
    m.setTarget(t);
    hash = "h1";
    m.notifyChange();
    hash = "h2";
    m.notifyChange();
    expect(m.state.status).toBe("dirty");
    await vi.advanceTimersByTimeAsync(999);
    expect(t.writes).toEqual([]);
    await vi.advanceTimersByTimeAsync(5);
    expect(t.writes).toEqual(["%PDF h2"]);
    expect(m.state.status).toBe("saved");
    expect(m.isDirty).toBe(false);
    expect(recovery.clears).toBeGreaterThan(0);
  });

  it("never runs two writes at once and coalesces requests", async () => {
    const m = manager(false);
    let running = 0;
    let max = 0;
    const t = target(async () => {
      running++;
      max = Math.max(max, running);
      await new Promise((r) => setTimeout(r, 100));
      running--;
    });
    m.setTarget(t);
    hash = "h1";
    const a = m.save({ interactive: true });
    expect(m.save({ interactive: true })).toBe(a); // not started yet: same write
    await vi.advanceTimersByTimeAsync(10); // first write running
    hash = "h2";
    const b = m.save({ interactive: true }); // queued behind the running write
    const c = m.save({ interactive: true }); // coalesced with b
    expect(c).toBe(b);
    await vi.advanceTimersByTimeAsync(500);
    await Promise.all([a, b, c]);
    expect(max).toBe(1);
    expect(t.writes).toEqual(["%PDF h1", "%PDF h2"]);
  });

  it("re-saves changes made during a write", async () => {
    const m = manager();
    const t = target(async () => {
      hash = "h2"; // user highlights while writing
      await new Promise((r) => setTimeout(r, 50));
    });
    m.setTarget(t);
    hash = "h1";
    m.notifyChange();
    await vi.advanceTimersByTimeAsync(1100);
    expect(m.state.status).toBe("dirty");
    await vi.advanceTimersByTimeAsync(1200);
    expect(t.writes).toEqual(["%PDF h1", "%PDF h2"]);
    expect(m.state.status).toBe("saved");
  });

  it("keeps a recovery copy and retries with backoff on errors", async () => {
    const m = manager();
    let fail = 2;
    const t = target(async () => {
      if (fail-- > 0) throw new Error("disco lleno");
    });
    m.setTarget(t);
    hash = "h1";
    m.notifyChange();
    await vi.advanceTimersByTimeAsync(1100);
    expect(m.state.status).toBe("error");
    expect(m.state.message).toContain("disco lleno");
    expect(recovery.writes.length).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(5000); // retry 1 fails
    expect(t.writes.length).toBe(2);
    await vi.advanceTimersByTimeAsync(15000); // retry 2 succeeds
    expect(m.state.status).toBe("saved");
  });

  it("stops on conflicts until the user decides", async () => {
    const m = manager();
    const t = target(async () => {
      throw new ConflictError({ remoteModified: null, remoteVersion: "7", detail: "Cambió en otro dispositivo" });
    });
    m.setTarget(t);
    hash = "h1";
    m.notifyChange();
    await vi.advanceTimersByTimeAsync(1100);
    expect(m.state.status).toBe("conflict");
    expect(m.state.conflict?.remoteVersion).toBe("7");
    hash = "h2";
    m.notifyChange();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.writes.length).toBe(1); // no silent overwrite
    m.resolveConflict();
    expect(m.state.status).toBe("dirty");
  });

  it("pauses autosave when the browser needs a gesture to write", async () => {
    const m = manager();
    const t = target(async () => {
      throw new NeedsPermissionError();
    });
    m.setTarget(t);
    hash = "h1";
    m.notifyChange();
    await vi.advanceTimersByTimeAsync(1100);
    expect(m.state.status).toBe("dirty");
    expect(m.state.message).toMatch(/permiso/);
  });

  it("downloads are reported as copies, never as an overwrite", async () => {
    const m = manager();
    const t = target(async () => {}, "download");
    m.setTarget(t);
    hash = "h1";
    m.notifyChange();
    expect(m.state.status).toBe("new");
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.writes).toEqual([]); // no autosave to downloads
    await m.save({ interactive: true });
    expect(m.state.status).toBe("copy");
    expect(m.state.message).toContain("no se modificó");
  });

  it("marks recovered documents as dirty even if the hash matches", () => {
    const m = manager();
    m.setTarget(target(async () => {}));
    m.markDirty();
    expect(m.isDirty).toBe(true);
    expect(m.state.status).toBe("dirty");
  });
});
