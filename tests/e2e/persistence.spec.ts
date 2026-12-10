/** Acceptance criteria 17 (recovery of pending changes), 18 (custom shortcuts persist) and in-place saving. */
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT, SAMPLE, dragSelect, goToPage, hexClose, inspectPdf, installFsMock, items, openSample, savedFile, waitForDocument, writeOut } from "./helpers";

const FRAG = "rápidamente entre capítulos";

test("recupera cambios pendientes tras recargar la aplicación", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.type());
    void d.accept();
  });
  await openSample(page);
  await goToPage(page, 3);
  await dragSelect(page, 3, FRAG);
  await page.keyboard.press("4"); // red
  expect((await items(page)).some((i) => i.text === FRAG && hexClose(i.color, "#FF7A7A"))).toBe(true);
  // The sample has no save destination yet: changes are pending.
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("data-status", "new");
  // Wait until the recovery copy reaches IndexedDB.
  await page.waitForFunction(
    () =>
      new Promise<boolean>((resolve) => {
        const req = indexedDB.open("active-reader");
        req.onsuccess = () => {
          const tx = req.result.transaction("recovery", "readonly");
          const c = tx.objectStore("recovery").count();
          c.onsuccess = () => resolve(c.result > 0);
          c.onerror = () => resolve(false);
        };
        req.onerror = () => resolve(false);
      }),
    null,
    { timeout: 10_000 },
  );

  await page.reload();
  expect(dialogs).toContain("beforeunload"); // warned before leaving with pending changes

  await page.getByTestId("open-sample").click();
  await expect(page.getByTestId("recovery-dialog")).toBeVisible();
  await page.getByTestId("recovery-accept").click();
  await expect(page.getByTestId("recovery-dialog")).toHaveCount(0);
  await page.waitForFunction(() => !!(window as unknown as { __activeReader: { session: unknown } }).__activeReader.session);
  const list = await items(page);
  const red = list.find((i) => i.text === FRAG);
  expect(red).toBeTruthy();
  expect(hexClose(red!.color, "#FF7A7A")).toBe(true);
  expect(red!.annotationId).toBeTruthy(); // it now lives inside the recovered PDF bytes
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("data-status", "new");
});

test("los atajos personalizados se mantienen tras recargar", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Configuración" }).click();
  await expect(page.getByTestId("settings-dialog")).toBeVisible();

  // Add "K" to "highlight with color 2"
  await page.getByTestId("add-shortcut-highlight.c2").click();
  await page.getByTestId("shortcut-capture").press("k");
  await expect(page.locator('tr[data-action="highlight.c2"] kbd', { hasText: /^K$/ })).toBeVisible();

  // Conflict detection: bind "D" (two pages) to color 3 as well
  await page.getByTestId("add-shortcut-highlight.c3").click();
  await page.getByTestId("shortcut-capture").press("d");
  await expect(page.getByTestId("shortcut-conflict")).toBeVisible();
  await page.locator('tr[data-action="highlight.c3"]').getByRole("button", { name: "Quitar D" }).click();
  await expect(page.getByTestId("shortcut-conflict")).toHaveCount(0);

  // Disable a shortcut
  await page.locator('tr[data-action="nav.goto"]').getByRole("button", { name: "Desactivar" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("settings-dialog")).toHaveCount(0);

  await page.reload();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("active-reader:prefs:v1") ?? "{}").shortcuts);
  expect(stored["highlight.c2"]).toEqual(["2", "K"]);
  expect(stored["nav.goto"]).toEqual([]);

  await openSample(page);
  await goToPage(page, 3);
  await dragSelect(page, 3, "buscar términos concretos");
  await page.keyboard.press("k");
  const list = await items(page);
  expect(list.some((i) => i.text === "buscar términos concretos" && hexClose(i.color, "#7EE08A"))).toBe(true);

  // G is disabled now: no "go to page" dialog
  await page.keyboard.press("g");
  await expect(page.getByRole("dialog", { name: "Ir a la página" })).toHaveCount(0);

  // Help lists the custom binding
  await page.keyboard.press("?");
  await expect(page.getByTestId("help-dialog")).toContainText("K");
  await page.keyboard.press("Escape");

  // Restore defaults
  await page.getByRole("button", { name: "Más opciones" }).click();
  await page.getByRole("menuitem", { name: "Configuración…" }).click();
  await page.getByTestId("shortcuts-reset").click();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("active-reader:prefs:v1") ?? "{}").shortcuts)).toEqual({});
});

test("Ctrl+S sobrescribe el mismo archivo abierto con Ctrl+O (sin pedir un nombre nuevo)", async ({ page }) => {
  await installFsMock(page);
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__savePickerCalls = 0;
    const original = w.showSaveFilePicker as (...a: unknown[]) => unknown;
    w.showSaveFilePicker = (...a: unknown[]) => {
      (w.__savePickerCalls as number)++;
      return original(...a);
    };
  });
  await page.goto("/");
  const original = readFileSync(SAMPLE);
  await page.evaluate((bytes) => {
    const w = window as unknown as { __makeHandle(n: string, d: Uint8Array): unknown; __nextOpenHandle: unknown };
    w.__nextOpenHandle = w.__makeHandle("mi-libro.pdf", new Uint8Array(bytes));
  }, [...original]);
  await page.keyboard.press("Control+o");
  await waitForDocument(page);
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("title", /mi-libro\.pdf \(archivo local\)/);

  await goToPage(page, 3);
  await dragSelect(page, 3, "subrayar las ideas centrales");
  await page.keyboard.press("1");
  await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("data-status", "saved");
  const first = await savedFile(page, "mi-libro.pdf");
  // Same file, original bytes untouched, annotations appended (incremental update)
  expect(first.subarray(0, original.length).equals(original)).toBe(true);
  expect(first.length).toBeGreaterThan(original.length);

  // A second change is written to the same file again (Ctrl+S and autosave)
  await dragSelect(page, 3, "anotar objeciones");
  await page.keyboard.press("2");
  await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("data-status", "saved");
  const second = await savedFile(page, "mi-libro.pdf");
  expect(second.length).toBeGreaterThan(first.length);
  expect(await page.evaluate(() => (window as unknown as { __savePickerCalls: number }).__savePickerCalls)).toBe(0);
  expect(Object.keys(await page.evaluate(() => (window as unknown as { __savedFiles: object }).__savedFiles))).toEqual(["mi-libro.pdf"]);
  const out = resolve(ROOT, "test-results/artifacts/mi-libro.pdf");
  writeOut(out, second);
  inspectPdf(out, { min_highlights: 4, highlight_pages: [3] });
});
