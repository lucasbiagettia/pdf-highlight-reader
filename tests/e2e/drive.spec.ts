/**
 * Google Drive flows with MOCKS (no real Google services are contacted):
 *  - window.google (Identity Services token client + Picker) is stubbed;
 *  - googleapis.com Drive v3 endpoints are intercepted with page.route.
 * This validates our client code (auth header, token refresh on 401,
 * retries on 5xx, in-place update by file id, conflict detection, save as a
 * copy), NOT the real integration, which needs real credentials.
 */
import { test, expect, type Route } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT, SAMPLE, dragSelect, goToPage, inspectPdf, items, waitForDocument, writeOut } from "./helpers";

test("Google Drive (simulado): abrir, autoguardar en el mismo archivo, renovar sesión, reintentar y resolver conflictos", async ({ page }) => {
  const md5 = (b: Buffer) => createHash("md5").update(b).digest("hex");
  const files: Record<string, { name: string; bytes: Buffer; version: number }> = {
    FILE1: { name: "libro-drive.pdf", bytes: readFileSync(SAMPLE), version: 1 },
  };
  const log: string[] = [];
  let fail401 = 1; // first upload: expired token
  let fail503 = 1; // second upload: transient error

  await page.addInitScript(() => {
    let n = 0;
    const g = {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: { callback: (r: unknown) => void }) => {
            const client = {
              callback: cfg.callback,
              requestAccessToken() {
                n++;
                setTimeout(() => client.callback({ access_token: `tok-${n}`, expires_in: 3600 }), 5);
              },
            };
            return client;
          },
          revoke: () => {},
        },
      },
      picker: {
        ViewId: { DOCS: "docs" },
        Response: { ACTION: "action", DOCUMENTS: "docs" },
        Action: { PICKED: "picked", CANCEL: "cancel" },
        Document: { ID: "id", NAME: "name" },
        DocsView: class {
          setMimeTypes() {
            return this;
          }
          setIncludeFolders() {
            return this;
          }
          setSelectFolderEnabled() {
            return this;
          }
        },
        PickerBuilder: class {
          cb: ((d: unknown) => void) | null = null;
          addView() {
            return this;
          }
          setOAuthToken() {
            return this;
          }
          setDeveloperKey() {
            return this;
          }
          setAppId() {
            return this;
          }
          setLocale() {
            return this;
          }
          setTitle() {
            return this;
          }
          setCallback(cb: (d: unknown) => void) {
            this.cb = cb;
            return this;
          }
          build() {
            const cb = this.cb!;
            return { setVisible: () => setTimeout(() => cb({ action: "picked", docs: [{ id: "FILE1", name: "libro-drive.pdf" }] }), 5) };
          }
        },
      },
    };
    (window as unknown as { google: unknown }).google = g;
  });

  const meta = (id: string) => ({
    id,
    name: files[id].name,
    mimeType: "application/pdf",
    version: String(files[id].version),
    md5Checksum: md5(files[id].bytes),
    modifiedTime: new Date().toISOString(),
    parents: ["root"],
    capabilities: { canEdit: true },
  });

  await page.route("https://www.googleapis.com/**", async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const auth = req.headers()["authorization"] ?? "";
    log.push(`${req.method()} ${url.pathname}${url.searchParams.get("alt") ? "?alt=media" : ""} ${auth}`);
    if (!auth.startsWith("Bearer tok-")) return route.fulfill({ status: 401, body: "{}" });
    const m = /\/files\/([^/?]+)$/.exec(url.pathname);
    if (req.method() === "GET" && m) {
      if (url.searchParams.get("alt") === "media") return route.fulfill({ status: 200, body: files[m[1]].bytes, contentType: "application/pdf" });
      return route.fulfill({ status: 200, json: meta(m[1]) });
    }
    if (req.method() === "PATCH" && m && url.pathname.startsWith("/upload/")) {
      if (fail401-- > 0) return route.fulfill({ status: 401, json: { error: { message: "Invalid Credentials" } } });
      if (fail503-- > 0) return route.fulfill({ status: 503, json: { error: { message: "Backend Error" } } });
      files[m[1]].bytes = req.postDataBuffer()!;
      files[m[1]].version++;
      return route.fulfill({ status: 200, json: meta(m[1]) });
    }
    if (req.method() === "POST" && url.pathname === "/upload/drive/v3/files") {
      const body = req.postDataBuffer()!;
      const start = body.indexOf("%PDF-");
      const end = body.lastIndexOf("%%EOF");
      const nameMatch = /"name":"([^"]+)"/.exec(body.toString("utf-8", 0, 600));
      files.FILE2 = { name: nameMatch?.[1] ?? "copia.pdf", bytes: body.subarray(start, end + 5), version: 1 };
      return route.fulfill({ status: 200, json: meta("FILE2") });
    }
    return route.fulfill({ status: 404, json: { error: { message: "not mocked" } } });
  });

  await page.goto("/");
  await page.getByTestId("open-drive").click();
  await waitForDocument(page);
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("title", /Google Drive/);

  // Highlight → autosave → PATCH on the same file id (after 401 refresh and 503 retry)
  await goToPage(page, 3);
  await dragSelect(page, 3, "subrayar las ideas centrales");
  await page.keyboard.press("1");
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("data-status", "saved", { timeout: 20_000 });
  expect(files.FILE1.version).toBe(2);
  expect(log.filter((l) => l.startsWith("PATCH /upload/drive/v3/files/FILE1")).length).toBe(3); // 401, 503, ok
  expect(log.some((l) => l.includes("tok-2"))).toBe(true); // token renewed after 401
  const drivePdf = resolve(ROOT, "test-results/artifacts/drive-file1.pdf");
  writeOut(drivePdf, files.FILE1.bytes);
  inspectPdf(drivePdf, { min_highlights: 3, highlight_pages: [3] });
  // Tokens never persisted
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("tok-");

  // Remote change from "another device" → conflict instead of a silent overwrite
  files.FILE1.bytes = Buffer.concat([files.FILE1.bytes, Buffer.from("\n% edited elsewhere\n")]);
  files.FILE1.version++;
  await dragSelect(page, 3, "volver a la página anterior");
  await page.keyboard.press("2");
  await expect(page.getByTestId("conflict-dialog")).toBeVisible({ timeout: 20_000 });
  const remoteBefore = Buffer.from(files.FILE1.bytes);
  await page.getByTestId("conflict-copy").click();
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("data-status", "saved", { timeout: 20_000 });
  expect(files.FILE1.bytes.equals(remoteBefore)).toBe(true); // remote version untouched
  expect(files.FILE2.name).toMatch(/libro-drive \(copia .*\)\.pdf/);
  const copyPdf = resolve(ROOT, "test-results/artifacts/drive-copy.pdf");
  writeOut(copyPdf, files.FILE2.bytes);
  inspectPdf(copyPdf, { min_highlights: 4 });
  const list = await items(page);
  expect(list.filter((i) => i.kind === "highlight").length).toBe(4);
});
