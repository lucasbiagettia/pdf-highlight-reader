/**
 * Highlight geometry edge cases: a selection that crosses two pages (one
 * annotation per page), a /Rotate 90 page, a landscape page and a two-column
 * page. After saving, the file is reopened and the text is rebuilt purely
 * from the stored QuadPoints, so a wrong coordinate transform would show up
 * as wrong or missing text.
 */
import { test, expect, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { ROOT, dragSelect, goToPage, hexClose, inspectPdf, installFsMock, items, openBytes, openSample, savedFile, writeOut } from "./helpers";

/** Programmatic selection (what a long-press or keyboard selection produces). */
async function selectRange(page: Page, from: { page: number; text: string; last?: boolean }, to: { page: number; text: string; last?: boolean }) {
  const ok = await page.evaluate(
    ([a, b]) => {
      const locate = (p: { page: number; text: string; last?: boolean }, atEnd: boolean) => {
        const spans = [...document.querySelectorAll(`.page[data-page-number="${p.page}"] .textLayer span`)].filter((s) => s.firstChild?.nodeType === 3);
        const ordered = p.last ? spans.reverse() : spans;
        for (const s of ordered) {
          const t = s.firstChild as Text;
          const i = t.data.indexOf(p.text);
          if (i >= 0) return { node: t, offset: atEnd ? i + p.text.length : i };
        }
        return null;
      };
      const s = locate(a, false);
      const e = locate(b, true);
      if (!s || !e) return false;
      const r = document.createRange();
      r.setStart(s.node, s.offset);
      r.setEnd(e.node, e.offset);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(r);
      return true;
    },
    [from, to] as const,
  );
  expect(ok, `selection ${from.text} … ${to.text}`).toBe(true);
  await page.waitForTimeout(100);
}

test("subrayados entre páginas, en páginas giradas, apaisadas y en columnas", async ({ page }) => {
  await installFsMock(page);
  await openSample(page);

  // 1) Cross-page selection: end of page 3 → heading of page 4
  await goToPage(page, 3);
  await page.evaluate(() => {
    const c = document.querySelector<HTMLElement>('[data-testid="viewer-container"]')!;
    const p3 = document.querySelector<HTMLElement>('.page[data-page-number="3"]')!;
    c.scrollTop = p3.offsetTop + p3.offsetHeight - c.clientHeight / 2;
  });
  for (const n of [3, 4]) await page.locator(`.page[data-page-number="${n}"] .textLayer span`).first().waitFor({ state: "attached" });
  await page.waitForTimeout(300);
  const lastLine3 = await page.evaluate(() => {
    const spans = [...document.querySelectorAll('.page[data-page-number="3"] .textLayer span')].filter((s) => s.textContent?.trim());
    return spans[spans.length - 1].textContent!.trim();
  });
  await selectRange(page, { page: 3, text: lastLine3, last: true }, { page: 4, text: "1.1 Colores con función" });
  await page.keyboard.press("3"); // blue
  let list = await items(page);
  const blue = list.filter((i) => i.kind === "highlight" && hexClose(i.color, "#7CC2FF"));
  expect(blue.map((i) => i.pageIndex).sort()).toEqual([2, 3]);
  // The page-4 part follows content order, which starts with the page's footer number.
  const page4Text = blue.find((i) => i.pageIndex === 3)!.text!;
  expect(page4Text.endsWith("1.1 Colores con función")).toBe(true);

  // 2) Two columns: a multi-line selection inside the left column only
  await goToPage(page, 6);
  await dragSelect(page, 6, "Los artículos científicos", "columnas.");
  await page.keyboard.press("2");
  // 3) Rotated page (/Rotate 90)
  await goToPage(page, 8);
  await selectRange(page, { page: 8, text: "páginas están giradas" }, { page: 8, text: "páginas están giradas" });
  await page.keyboard.press("5");
  // 4) Landscape page
  await goToPage(page, 9);
  await selectRange(page, { page: 9, text: "Esta página apaisada" }, { page: 9, text: "Esta página apaisada" });
  await page.keyboard.press("4");

  // Save the real PDF and verify it independently
  await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save-indicator")).toHaveAttribute("data-status", "saved", { timeout: 15_000 });
  const bytes = await savedFile(page, "libro-de-prueba.pdf");
  const out = resolve(ROOT, "test-results/artifacts/libro-casos-limite.pdf");
  writeOut(out, bytes);
  inspectPdf(out, { highlight_pages: [3, 4, 6, 8, 9] });

  // Reopen: text rebuilt from the stored QuadPoints only
  await page.goto("/");
  await openBytes(page, bytes, "libro-casos-limite.pdf");
  list = await items(page);
  const find = (pageIndex: number, color: string) => list.find((i) => i.kind === "highlight" && i.pageIndex === pageIndex && hexClose(i.color, color));
  expect(find(3, "#7CC2FF")?.text).toBe(page4Text);
  expect(find(2, "#7CC2FF")?.text).toBe(lastLine3);
  const col = find(5, "#7EE08A");
  expect(col?.text).toBe("Los artículos científicos suelen componerse en dos columnas.");
  expect(col?.textStatus).toBe("ok");
  const rot = find(7, "#C7A0FF");
  expect(rot?.text).toBe("páginas están giradas");
  expect(rot?.textStatus).toBe("ok");
  const land = find(8, "#FF7A7A");
  expect(land?.text).toBe("Esta página apaisada");
  expect(land?.textStatus).toBe("ok");
  for (const it of [col, rot, land]) expect(it?.annotationId).toBeTruthy();
});
