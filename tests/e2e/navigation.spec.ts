/** Navigation features: outline, history, search, thumbnails, go-to, zoom modes, themes. */
import { test, expect } from "@playwright/test";
import { goToPage, openSample } from "./helpers";

test("índice, historial, búsqueda, miniaturas, zoom y modos de vista", async ({ page }) => {
  await openSample(page);
  const current = () => page.evaluate(() => (window as unknown as { __activeReader: { controller: { viewer: { currentPageNumber: number } } } }).__activeReader.controller.viewer.currentPageNumber);

  // Outline from /Outlines → jump to chapter 4 (page 10)
  await page.keyboard.press("i");
  await expect(page.getByTestId("outline")).toBeVisible();
  await page.getByTestId("outline").getByRole("button", { name: /Capítulo 4/ }).click();
  await expect.poll(current).toBe(10);
  // Navigation history: back to where we were
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(current).toBe(1);
  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(current).toBe(10);

  // Search inside the book (accents/diacritics)
  await page.keyboard.press("Control+f");
  await page.getByTestId("search-input").fill("pingüino");
  await expect(page.getByTestId("search-bar")).toContainText("1 de 1");
  await page.getByTestId("search-input").press("Escape");
  await expect(page.getByTestId("search-bar")).toHaveCount(0);

  // Thumbnails render lazily
  await page.keyboard.press("Shift+I");
  await expect(page.getByTestId("thumbnails")).toBeVisible();
  await expect(page.locator(".thumb-canvas canvas").first()).toBeAttached();
  await page.locator('.thumb[data-page="6"]').click();
  await expect.poll(current).toBe(6);

  // Page by page navigation and arrows
  await page.keyboard.press("ArrowRight");
  await expect.poll(current).toBe(7);
  await page.keyboard.press("Home");
  await expect.poll(current).toBe(1);
  await page.keyboard.press("End");
  await expect.poll(current).toBe(11);

  // Go to page via the toolbar input
  await page.getByTestId("page-input").fill("5");
  await page.getByTestId("page-input").press("Enter");
  await expect.poll(current).toBe(5);

  // Zoom modes keep the current page
  const scale = () => page.evaluate(() => (window as unknown as { __activeReader: { controller: { scale: number } } }).__activeReader.controller.scale);
  await page.getByTestId("zoom-select").selectOption("page-width");
  const wScale = await scale();
  await page.getByTestId("zoom-select").selectOption("page-fit");
  expect(await scale()).toBeLessThan(wScale);
  await page.getByTestId("zoom-select").selectOption("page-height");
  await page.keyboard.press("+");
  await page.keyboard.press("-");
  expect(await current()).toBe(5);

  // Page-by-page scroll mode + two pages with cover alone
  await page.keyboard.press("p");
  await page.keyboard.press("d");
  await goToPage(page, 3);
  const spreadPages = await page.locator(".spread").first().locator(".page").count();
  expect(spreadPages).toBeGreaterThanOrEqual(1);
  // The pair of pages is horizontally centered (even though the landscape
  // spread 8–9 makes the document wider than the window).
  await expect
    .poll(() =>
      page.evaluate(() => {
        const pages = [...document.querySelectorAll<HTMLElement>('.page[data-page-number="2"], .page[data-page-number="3"]')].map((e) => e.getBoundingClientRect());
        const el = document.querySelector<HTMLElement>('[data-testid="viewer-container"]')!;
        const left = el.getBoundingClientRect().left + el.clientLeft;
        const right = left + el.clientWidth; // excludes the scrollbar
        return Math.abs(Math.min(...pages.map((r) => r.left)) - left - (right - Math.max(...pages.map((r) => r.right))));
      }),
    )
    .toBeLessThan(8); // the bug this guards against was an 83 px offset
  await page.keyboard.press(" ");
  await expect.poll(current).toBeGreaterThan(3);

  // Themes never touch the PDF: only CSS filters on screen
  await page.getByRole("button", { name: "Más opciones" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Tema oscuro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // No pending changes appear because of the theme
  const dirty = await page.evaluate(() => (window as unknown as { __activeReader: { session: { save: { isDirty: boolean } } } }).__activeReader.session.save.isDirty);
  expect(dirty).toBe(false);
});
