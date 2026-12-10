/**
 * Main reading journey (acceptance criteria 1–16):
 * open → two pages → fullscreen → select → 1 (yellow) → 2 (green) →
 * multi-line → comment → undo/redo → save (real PDF) → close → reopen the
 * saved bytes → zoom precision → Markdown export → independent pypdf checks.
 */
import { test, expect, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { ROOT, dragSelect, goToPage, hexClose, inspectPdf, installFsMock, items, openBytes, openSample, savedFile, selectionText, writeOut } from "./helpers";

const YELLOW = "#FFE14D";
const GREEN = "#7EE08A";
const BLUE = "#7CC2FF";

const FRAG_YELLOW = "subrayar las ideas centrales";
const FRAG_GREEN = "volver a la página anterior";
const MULTI_START = "Las notas al margen cumplen";
const MULTI_END = "discusiones académicas.";
const MULTI_TEXT =
  "Las notas al margen cumplen otra función: registran la reacción del lector en el momento de la lectura. Más tarde, al exportarlas, se convierten en materia prima para reseñas, artículos y discusiones académicas.";
const COMMENT = "Mi comentario: idea clave para la reseña — «acentos» y ñ.";

async function highlightRects(page: Page, pageNumber: number, needle: string) {
  return page.evaluate(
    ([n, needle]) => {
      const spans = [...document.querySelectorAll(`.page[data-page-number="${n}"] .textLayer span`)];
      const sp = spans.find((s) => s.textContent?.includes(needle as string))!;
      const t = sp.firstChild as Text;
      const i = t.data.indexOf(needle as string);
      const r = document.createRange();
      r.setStart(t, i);
      r.setEnd(t, i + (needle as string).length);
      const text = r.getBoundingClientRect();
      const svgs = [...document.querySelectorAll(`.page[data-page-number="${n}"] .canvasWrapper svg.highlight`)].map((s) => s.getBoundingClientRect());
      const best = svgs
        .map((b) => ({ b, d: Math.abs(b.left - text.left) + Math.abs(b.right - text.right) + Math.abs(b.top - text.top) + Math.abs(b.bottom - text.bottom) }))
        .sort((a, b) => a.d - b.d)[0];
      return { text: { l: text.left, r: text.right, t: text.top, b: text.bottom }, svg: best ? { l: best.b.left, r: best.b.right, t: best.b.top, b: best.b.bottom } : null };
    },
    [pageNumber, needle] as const,
  );
}

test("recorrido completo: leer, subrayar con teclado en pantalla completa, guardar PDF real, reabrir y exportar", async ({ page }) => {
  await installFsMock(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1. Open a PDF
  await openSample(page);
  await expect(page.locator(".page")).toHaveCount(11);
  await expect(page.locator(".tb-title")).toHaveText("Lectura activa: un libro de prueba");
  const pre = await items(page);
  const preHighlights = pre.filter((i) => i.kind === "highlight").length;
  expect(preHighlights).toBe(2);
  expect(pre.some((i) => i.kind === "underline")).toBe(true);
  expect(pre.some((i) => i.kind === "note" && i.comment?.includes("Nota adhesiva previa"))).toBe(true);

  // 2. Two pages side by side, both fully visible
  await page.keyboard.press("d");
  await expect(page.getByTestId("spread-toggle")).toHaveAttribute("aria-pressed", "true");
  await goToPage(page, 3);
  const spread = await page.evaluate(() => {
    const c = document.querySelector(".viewerContainer")!.getBoundingClientRect();
    const p2 = document.querySelector('.page[data-page-number="2"]')!.getBoundingClientRect();
    const p3 = document.querySelector('.page[data-page-number="3"]')!.getBoundingClientRect();
    const inside = (r: DOMRect) => r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
    return { sideBySide: Math.abs(p2.top - p3.top) < 2 && p2.right <= p3.left + 2, both: inside(p2) && inside(p3) };
  });
  expect(spread.sideBySide).toBe(true);
  expect(spread.both).toBe(true);

  // 3. Fullscreen (Fullscreen API on the app container; CSS fallback accepted)
  await page.keyboard.press("f");
  await expect(page.getByTestId("app")).toHaveAttribute("data-immersive", /fullscreen|css/);
  const mode = await page.getByTestId("app").getAttribute("data-immersive");
  if (mode === "fullscreen") expect(await page.evaluate(() => document.fullscreenElement?.getAttribute("data-testid"))).toBe("app");
  await expect(page.getByTestId("toolbar")).toHaveCount(0); // no toolbar by default
  await goToPage(page, 3);

  // 4. Select text with the mouse without leaving fullscreen
  await dragSelect(page, 3, FRAG_YELLOW);
  expect((await selectionText(page)).trim()).toBe(FRAG_YELLOW);
  await expect(page.getByTestId("app")).toHaveAttribute("data-immersive", /fullscreen|css/);
  await expect(page.getByTestId("selection-menu")).toBeVisible();

  // 5. Press 1 → yellow native highlight
  await page.keyboard.press("1");
  let list = await items(page);
  const yellow = list.find((i) => i.text === FRAG_YELLOW);
  expect(yellow, JSON.stringify(list.map((i) => i.text))).toBeTruthy();
  expect(hexClose(yellow!.color, YELLOW)).toBe(true);

  // 6. Press 2 on another fragment → green
  await dragSelect(page, 3, FRAG_GREEN);
  await page.keyboard.press("2");
  list = await items(page);
  const green = list.find((i) => i.text === FRAG_GREEN);
  expect(green).toBeTruthy();
  expect(hexClose(green!.color, GREEN)).toBe(true);

  // 7. Multi-line fragment (3 lines) → blue
  await dragSelect(page, 3, MULTI_START, MULTI_END);
  await page.keyboard.press("3");
  list = await items(page);
  const multi = list.find((i) => i.text?.startsWith(MULTI_START));
  expect(multi?.text).toBe(MULTI_TEXT);
  expect(hexClose(multi!.color, BLUE)).toBe(true);
  const quads = await page.evaluate((id) => {
    const ed = (window as unknown as { __activeReader: { controller: { getEditor(id: string): { serialize(): { quadPoints: ArrayLike<number> } } } } }).__activeReader.controller.getEditor(id);
    return ed.serialize().quadPoints.length / 8;
  }, multi!.editorId!);
  expect(quads).toBeGreaterThanOrEqual(3);

  // 8. Comment (C with an annotation selected via the panel shortcut flow: select text + C)
  await goToPage(page, 4);
  await dragSelect(page, 4, "Colores con función");
  await page.keyboard.press("c");
  await expect(page.getByTestId("comment-editor")).toBeVisible();
  await page.getByTestId("comment-textarea").fill(COMMENT);
  // Shortcuts must not fire while typing
  await page.getByTestId("comment-textarea").press("1");
  await page.getByTestId("comment-textarea").press("Backspace");
  await page.getByTestId("comment-textarea").press("Control+Enter");
  await expect(page.getByTestId("comment-editor")).toHaveCount(0);
  list = await items(page);
  const commented = list.find((i) => i.comment === COMMENT);
  expect(commented?.text).toBe("Colores con función");
  const countBeforeUndo = list.length;

  // 9. Undo / redo (comment, then highlight)
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  list = await items(page);
  expect(list.length).toBe(countBeforeUndo - 1);
  expect(list.some((i) => i.comment === COMMENT)).toBe(false);
  await page.keyboard.press("Control+Shift+Z");
  await page.keyboard.press("Control+Shift+Z");
  list = await items(page);
  expect(list.length).toBe(countBeforeUndo);
  expect(list.find((i) => i.comment === COMMENT)?.text).toBe("Colores con función");

  // Toolbar on demand (T) and index temporarily (I) inside fullscreen
  await page.keyboard.press("t");
  await expect(page.getByTestId("toolbar")).toBeVisible();
  await page.keyboard.press("i");
  await expect(page.getByTestId("outline")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("outline")).toHaveCount(0);
  await expect(page.getByTestId("app")).toHaveAttribute("data-immersive", /fullscreen|css/);

  // 10. Save (Ctrl+S → "Guardar como" through the File System Access API)
  await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("data-status", "saved");
  const saved = await savedFile(page, "libro-de-prueba.pdf");
  expect(saved.subarray(0, 5).toString()).toBe("%PDF-");
  const savedPath = resolve(ROOT, "test-results/artifacts/libro-anotado.pdf");
  writeOut(savedPath, saved);

  // Independent parser: native /Highlight annotations with coordinates and colors (15, 16)
  const report = inspectPdf(savedPath, {
    min_highlights: preHighlights + 4,
    highlight_colors: [
      [1, 0.882, 0.302],
      [0.494, 0.878, 0.541],
      [0.486, 0.761, 1],
    ],
    highlight_pages: [3, 4],
    contents_contains: [COMMENT],
    preexisting_contents: ["Comentario previo: idea central del capítulo.", "Nota adhesiva previa"],
    subtypes_present: ["/Underline", "/Text", "/Link", "/Popup"],
    text_contains: { "1": ["Lectura activa"], "3": ["Capítulo 1. Subrayar con criterio", "Las notas al margen cumplen"] },
    outline_titles: ["Capítulo 1. Subrayar con criterio", "1.1 Colores con función", "Capítulo 4. Unicode y exportación"],
    metadata: { "/Title": "Lectura activa: un libro de prueba", "/Author": "Equipo Marginalia" },
    multi_quad_highlight: true,
  });
  expect(report.failures).toEqual([]);

  // Keep an annotated sample for manual interoperability checks
  writeOut(resolve(ROOT, "samples/libro-de-prueba-anotado.pdf"), saved);

  // 11. Close the document
  await page.keyboard.press("f"); // leave fullscreen
  await expect(page.getByTestId("app")).not.toHaveAttribute("data-immersive", /./);
  await page.getByRole("button", { name: "Más opciones" }).click();
  await page.getByRole("menuitem", { name: "Cerrar documento" }).click();
  await expect(page.getByTestId("start-screen")).toBeVisible();

  // 12. Reopen the saved bytes → highlights come back from the PDF itself
  await openBytes(page, saved, "libro-anotado.pdf");
  list = await items(page);
  expect(list.find((i) => i.text === FRAG_YELLOW && hexClose(i.color, YELLOW))?.annotationId).toBeTruthy();
  expect(list.find((i) => i.text === FRAG_GREEN && hexClose(i.color, GREEN))).toBeTruthy();
  expect(list.find((i) => i.text === MULTI_TEXT && hexClose(i.color, BLUE))?.textStatus).toBe("ok");
  expect(list.find((i) => i.comment === COMMENT)?.text).toBe("Colores con función");
  expect(list.filter((i) => i.kind === "highlight").length).toBe(preHighlights + 4);
  expect(list.some((i) => i.comment === "Comentario previo: idea central del capítulo.")).toBe(true);

  // 13. Zoom changes keep geometric precision (highlight vs. glyph boxes)
  await goToPage(page, 3);
  for (const step of ["start", "zoom-in", "zoom-in"]) {
    if (step === "zoom-in") {
      await page.keyboard.press("+");
      await page.waitForTimeout(700);
      await goToPage(page, 3);
    }
    const r = await highlightRects(page, 3, FRAG_YELLOW);
    expect(r.svg, step).not.toBeNull();
    const height = r.text.b - r.text.t;
    expect(Math.abs(r.svg!.l - r.text.l), `${step} left`).toBeLessThan(2);
    expect(Math.abs(r.svg!.r - r.text.r), `${step} right`).toBeLessThan(2);
    // The highlight covers the glyph line and never reaches the next line.
    expect(r.svg!.b - r.svg!.t, `${step} height`).toBeLessThan(height * 1.4);
    expect(Math.abs((r.svg!.t + r.svg!.b) / 2 - (r.text.t + r.text.b) / 2), `${step} center`).toBeLessThan(height * 0.25);
  }

  // 14. Export highlighted fragments to Markdown
  await page.keyboard.press("e");
  await expect(page.getByTestId("export-dialog")).toBeVisible();
  const preview = page.getByTestId("export-preview");
  await expect(preview).toHaveValue(/# Notas de lectura/);
  const md = await preview.inputValue();
  expect(md).toContain("**Libro:** Lectura activa: un libro de prueba");
  expect(md).toContain("**Autor:** Equipo Marginalia");
  expect(md).toContain("## Capítulo 1. Subrayar con criterio");
  expect(md).toContain(`### Página 3 — Amarillo\n\n> ${FRAG_YELLOW}`);
  expect(md).toContain(`> ${FRAG_GREEN}`);
  expect(md).toContain(`> ${MULTI_TEXT}`);
  expect(md).toContain(`> Colores con función\n\n**Comentario:** ${COMMENT}`);
  expect(md).toContain("> Las notas al margen"); // pre-existing underline reconstructed from coordinates
  expect(md).not.toContain("reconstrucción parcial");
  expect(md).not.toContain("Texto no disponible");
  const download = page.waitForEvent("download");
  await page.getByTestId("export-download").click();
  const file = await (await download).path();
  const mdFile = readFileSync(file!, "utf-8");
  expect(mdFile).toBe(md);
  expect(mdFile).toContain("«acentos» y ñ");
  writeOut(resolve(ROOT, "test-results/artifacts/notas.md"), mdFile);

  expect(errors).toEqual([]);
});
