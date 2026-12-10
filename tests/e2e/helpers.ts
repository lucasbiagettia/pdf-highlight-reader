import { expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "../..");
export const SAMPLE = resolve(ROOT, "public/samples/libro-de-prueba.pdf");
export const PYTHON = process.platform === "win32" ? resolve(ROOT, ".venv-test/Scripts/python.exe") : resolve(ROOT, ".venv-test/bin/python");

export interface Item {
  key: string;
  kind: string;
  pageIndex: number;
  color: string | null;
  text: string | null;
  textStatus: string;
  comment: string | null;
  chapter: string | null;
  editorId: string | null;
  annotationId: string | null;
}

/**
 * Mocks the File System Access API with in-memory handles so that
 * "Guardar como" and in-place writes run through the real code path without
 * native dialogs. Written files are exposed in window.__savedFiles.
 */
export async function installFsMock(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const saved: Record<string, number[]> = {};
    w.__savedFiles = saved;
    w.__writeCount = 0;
    const makeHandle = (name: string, initial?: Uint8Array) => {
      const h = {
        kind: "file",
        name,
        _data: initial ?? new Uint8Array(),
        _mtime: Date.now(),
        async getFile() {
          return new File([h._data as BlobPart], h.name, { type: "application/pdf", lastModified: h._mtime });
        },
        async createWritable() {
          const chunks: Uint8Array[] = [];
          return {
            async write(d: Uint8Array | ArrayBuffer) {
              chunks.push(d instanceof Uint8Array ? new Uint8Array(d) : new Uint8Array(d));
            },
            async close() {
              const total = chunks.reduce((n, c) => n + c.length, 0);
              const out = new Uint8Array(total);
              let o = 0;
              for (const c of chunks) {
                out.set(c, o);
                o += c.length;
              }
              h._data = out;
              h._mtime = Date.now() + 2000;
              saved[h.name] = Array.from(out);
              (w.__writeCount as number)++;
            },
            async abort() {},
          };
        },
        async queryPermission() {
          return "granted";
        },
        async requestPermission() {
          return "granted";
        },
      };
      return h;
    };
    w.__makeHandle = makeHandle;
    w.showSaveFilePicker = async (opts?: { suggestedName?: string }) => makeHandle(opts?.suggestedName ?? "salida.pdf");
    w.showOpenFilePicker = async () => {
      const next = w.__nextOpenHandle;
      if (!next) throw new DOMException("cancel", "AbortError");
      return [next];
    };
  });
}

export async function openSample(page: Page) {
  await page.goto("/");
  await page.getByTestId("open-sample").click();
  await waitForDocument(page);
}

export async function waitForDocument(page: Page) {
  await expect(page.getByTestId("toolbar")).toBeVisible();
  await page.waitForFunction(() => {
    const ar = (window as unknown as { __activeReader?: { session: unknown } }).__activeReader;
    return !!ar?.session;
  });
  await page.locator(".page .textLayer span").first().waitFor({ state: "attached" });
}

export async function openBytes(page: Page, bytes: Buffer, name = "guardado.pdf") {
  await page.getByTestId("file-input").setInputFiles({ name, mimeType: "application/pdf", buffer: bytes });
  await waitForDocument(page);
}

export async function goToPage(page: Page, n: number) {
  await page.evaluate((p) => (window as unknown as { __activeReader: { controller: { goToPage(n: number): void } } }).__activeReader.controller.goToPage(p), n);
  await page.locator(`.page[data-page-number="${n}"] .textLayer span`).first().waitFor({ state: "attached" });
  await page.waitForTimeout(300);
}

/** Selects text with the real mouse, from the first char of `start` to the last char of `end`. */
export async function dragSelect(page: Page, pageNumber: number, start: string, end = start) {
  const pts = await page.evaluate(
    ([n, s, e]) => {
      const spans = [...document.querySelectorAll(`.page[data-page-number="${n}"] .textLayer span`)];
      const find = (needle: string, atEnd: boolean, after?: { span: Element; idx: number }) => {
        let started = !after;
        for (const sp of spans) {
          if (!started) {
            if (sp === after!.span) started = true;
            else continue;
          }
          const t = sp.firstChild as Text | null;
          if (!t || t.nodeType !== 3) continue;
          const i = t.data.indexOf(needle, after && sp === after.span ? after.idx : 0);
          if (i < 0) continue;
          const r = document.createRange();
          if (atEnd) {
            r.setStart(t, i + needle.length - 1);
            r.setEnd(t, i + needle.length);
          } else {
            r.setStart(t, i);
            r.setEnd(t, i + 1);
          }
          const b = r.getBoundingClientRect();
          return { x: atEnd ? b.right - 1 : b.left + 1, y: b.top + b.height / 2, span: sp, idx: i };
        }
        return null;
      };
      const a = find(s as string, false);
      if (!a) return null;
      const b = find(e as string, true, { span: a.span, idx: a.idx });
      if (!b) return null;
      return { a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } };
    },
    [pageNumber, start, end] as const,
  );
  if (!pts) throw new Error(`Text not found on page ${pageNumber}: ${start} … ${end}`);
  await page.mouse.move(pts.a.x, pts.a.y);
  await page.mouse.down();
  await page.mouse.move((pts.a.x + pts.b.x) / 2, (pts.a.y + pts.b.y) / 2, { steps: 6 });
  await page.mouse.move(pts.b.x, pts.b.y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(150);
}

export async function selectionText(page: Page) {
  return page.evaluate(() => document.getSelection()?.toString() ?? "");
}

export async function items(page: Page): Promise<Item[]> {
  await page.waitForTimeout(250);
  return page.evaluate(async () => {
    const ar = (window as unknown as { __activeReader: { session: { store: { complete(): Promise<Item[]> } } } }).__activeReader;
    const list = await ar.session.store.complete();
    return list.map((i) => ({
      key: i.key,
      kind: i.kind,
      pageIndex: i.pageIndex,
      color: i.color,
      text: i.text,
      textStatus: i.textStatus,
      comment: i.comment,
      chapter: i.chapter,
      editorId: i.editorId,
      annotationId: i.annotationId,
    }));
  });
}

export function hexClose(a: string | null, b: string, tol = 10) {
  if (!a) return false;
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return x.every((v, i) => Math.abs(v - y[i]) <= tol);
}

export function writeOut(path: string, data: Buffer | string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

/** Runs the independent pypdf inspector. Returns the parsed report. */
export function inspectPdf(file: string, expectations?: object) {
  if (!existsSync(PYTHON)) throw new Error("Falta el entorno de pruebas de Python: ejecuta `npm run test:setup`");
  const args = [resolve(ROOT, "tests/pdf/inspect_pdf.py"), file];
  if (expectations) {
    const expFile = `${file}.expect.json`;
    writeFileSync(expFile, JSON.stringify(expectations));
    args.push("--expect", expFile);
  }
  try {
    return JSON.parse(execFileSync(PYTHON, args, { encoding: "utf-8" }));
  } catch (e) {
    const err = e as { stdout?: string; status?: number };
    const rep = err.stdout ? JSON.parse(err.stdout) : null;
    throw new Error(`pypdf: verificación fallida: ${JSON.stringify(rep?.failures ?? err, null, 1)}`);
  }
}

export async function savedFile(page: Page, name: string): Promise<Buffer> {
  const arr = await page.evaluate((n) => (window as unknown as { __savedFiles: Record<string, number[]> }).__savedFiles[n], name);
  if (!arr) throw new Error(`No se escribió ${name}`);
  return Buffer.from(arr);
}
