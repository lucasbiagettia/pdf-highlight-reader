/** Small screens: one page by default, floating color menu, overlay panels. */
import { test, expect, devices } from "@playwright/test";
import { goToPage, hexClose, items, openSample } from "./helpers";

test.use({ ...devices["Pixel 7"] });

test("una página por defecto, menú flotante de colores y paneles superpuestos", async ({ page }) => {
  await openSample(page);
  await expect(page.getByTestId("spread-toggle")).toHaveAttribute("aria-pressed", "false");
  await goToPage(page, 3);
  // Native-like selection (programmatic range, as a long-press would produce)
  await page.evaluate(() => {
    const sp = [...document.querySelectorAll('.page[data-page-number="3"] .textLayer span')].find((s) => s.textContent?.includes("anotar objeciones"))!;
    const t = sp.firstChild as Text;
    const i = t.data.indexOf("anotar objeciones");
    const r = document.createRange();
    r.setStart(t, i);
    r.setEnd(t, i + "anotar objeciones".length);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
  });
  await expect(page.getByTestId("selection-menu")).toBeVisible();
  await page.getByTestId("selection-menu").getByRole("button", { name: "Subrayar en Violeta" }).tap();
  const list = await items(page);
  expect(list.some((i) => i.text === "anotar objeciones" && hexClose(i.color, "#C7A0FF"))).toBe(true);
  await page.getByTestId("annotations-toggle").tap();
  await expect(page.getByTestId("annotations-panel")).toBeVisible();
  await page.getByTestId("annotation-item").filter({ hasText: "anotar objeciones" }).locator(".ann-body").tap();
  await expect(page.getByTestId("annotations-panel")).toHaveCount(0); // closes after navigating on small screens
});
