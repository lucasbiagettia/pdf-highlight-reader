import { describe, expect, it } from "vitest";
import { exportAs, filterItems, toCsv, toJson, toMarkdown, toTxt, TEXT_NOTICE } from "../../src/export/exporters";
import type { AnnotationItem } from "../../src/pdf/AnnotationStore";
import { DEFAULT_PALETTE } from "../../src/util/color";

const base: AnnotationItem = {
  key: "k", editorId: null, annotationId: "1R", pageIndex: 0, pageLabel: "1", kind: "highlight", color: "#FFE14D",
  quadPoints: null, rect: null, comment: null, createdAt: new Date("2026-01-02T03:04:05Z"), modifiedAt: null, author: null,
  editable: true, text: "texto", textStatus: "ok", chapter: "Capítulo 1", section: "Capítulo 1", top: 0, left: 0,
};
const mk = (p: Partial<AnnotationItem>): AnnotationItem => ({ ...base, ...p });
const items = [
  mk({ key: "a", pageIndex: 2, pageLabel: "3", text: "Idea central «con comillas» — y €", comment: "Mi comentario" }),
  mk({ key: "b", pageIndex: 3, pageLabel: "4", color: "#7EE08A", text: "Definición" }),
  mk({ key: "c", pageIndex: 9, pageLabel: "10", color: "#7CC2FF", chapter: "Capítulo 4", text: null, textStatus: "no-text-layer" }),
  mk({ key: "d", pageIndex: 4, pageLabel: "5", kind: "note", color: null, text: null, textStatus: "unavailable", comment: null }),
];
const meta = { title: "Libro", author: "Autora", fileName: "libro.pdf", numPages: 11 };
const P = DEFAULT_PALETTE;

describe("filters", () => {
  it("scopes", () => {
    expect(filterItems(items, { scope: "all" }, P).map((i) => i.key)).toEqual(["a", "b", "c"]); // empty notes excluded
    expect(filterItems(items, { scope: "all", includeNotes: true }, P)).toHaveLength(4);
    expect(filterItems(items, { scope: "chapter", chapter: "Capítulo 4" }, P).map((i) => i.key)).toEqual(["c"]);
    expect(filterItems(items, { scope: "pages", fromPage: 3, toPage: 4 }, P).map((i) => i.key)).toEqual(["a", "b"]);
    expect(filterItems(items, { scope: "color", colorHex: "#7EE08A" }, P).map((i) => i.key)).toEqual(["b"]);
    expect(filterItems(items, { scope: "commented" }, P).map((i) => i.key)).toEqual(["a"]);
    expect(filterItems(items, { scope: "manual", manualKeys: new Set(["c"]) }, P).map((i) => i.key)).toEqual(["c"]);
  });
});

describe("formats", () => {
  const list = filterItems(items, { scope: "all" }, P);
  it("markdown follows the requested structure", () => {
    const md = toMarkdown(list, meta, "chapter", P);
    expect(md).toContain("# Notas de lectura\n\n**Libro:** Libro\n\n**Autor:** Autora");
    expect(md).toContain("## Capítulo 1\n\n### Página 3 — Amarillo\n\n> Idea central «con comillas» — y €\n\n**Comentario:** Mi comentario");
    expect(md).toContain("### Página 4 — Verde");
    expect(md).toContain(`> ${TEXT_NOTICE["no-text-layer"]}`); // never invents text
  });
  it("groups by color and page", () => {
    expect(toMarkdown(list, meta, "color", P)).toContain("## Azul");
    expect(toMarkdown(list, meta, "page", P)).toContain("## Página 10");
  });
  it("marks partial reconstructions", () => {
    expect(toTxt([mk({ textStatus: "partial" })], meta, "none", P)).toContain("[reconstrucción parcial");
  });
  it("json keeps Unicode and metadata", () => {
    const j = JSON.parse(toJson(list, meta, P));
    expect(j.count).toBe(3);
    expect(j.annotations[0]).toMatchObject({ page: 3, color: "Amarillo", text: "Idea central «con comillas» — y €", comment: "Mi comentario" });
    expect(j.annotations[2]).toMatchObject({ text: null, textStatus: "no-text-layer" });
  });
  it("csv has a BOM and escapes cells", () => {
    const csv = toCsv([mk({ text: 'dice "hola", y sigue\nlínea' })], meta, P);
    expect(csv.startsWith("﻿pagina,")).toBe(true);
    expect(csv).toContain('"dice ""hola"", y sigue\nlínea"');
  });
  it("exportAs picks extension and mime", () => {
    expect(exportAs("csv", list, meta, "none", P)).toMatchObject({ ext: "csv", mime: "text/csv" });
    expect(exportAs("markdown", list, meta, "none", P).ext).toBe("md");
  });
});
