import { describe, expect, it } from "vitest";
import { parsePdfDate } from "../../src/pdf/annotationMeta";
import { ChapterLocator, type OutlineNode } from "../../src/pdf/outline";
import { colorLabel, DEFAULT_PALETTE, hexToRgb, normalizeHex, rgbToHex } from "../../src/util/color";

describe("parsePdfDate", () => {
  it("parses full dates with offsets", () => {
    expect(parsePdfDate("D:20260102030405+01'00'")?.toISOString()).toBe("2026-01-02T02:04:05.000Z");
    expect(parsePdfDate("D:20260102030405Z")?.toISOString()).toBe("2026-01-02T03:04:05.000Z");
    expect(parsePdfDate("D:20260102030405-03'30")?.toISOString()).toBe("2026-01-02T06:34:05.000Z");
  });
  it("accepts partial dates and rejects junk", () => {
    expect(parsePdfDate("D:2026")?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(parsePdfDate("ayer")).toBeNull();
    expect(parsePdfDate(null)).toBeNull();
  });
});

describe("colors", () => {
  it("round-trips", () => {
    expect(normalizeHex("#abc")).toBe("#AABBCC");
    expect(rgbToHex(hexToRgb("#7EE08A"))).toBe("#7EE08A");
    expect(rgbToHex([300, -5, 127.6])).toBe("#FF0080");
  });
  it("names colors from other readers", () => {
    expect(colorLabel("#FFFF00", DEFAULT_PALETTE)).toBe("Amarillo"); // Acrobat yellow
    expect(colorLabel("#55D973", DEFAULT_PALETTE)).toBe("Verde");
    expect(colorLabel("#202020", DEFAULT_PALETTE)).toBe("Negro");
    expect(colorLabel(null, DEFAULT_PALETTE)).toBe("Sin color");
  });
});

describe("ChapterLocator", () => {
  const node = (title: string, pageIndex: number, top: number | null, children: OutlineNode[] = [], depth = 0): OutlineNode => ({
    id: title, title, dest: null, url: null, pageIndex, top, depth, children,
  });
  const outline = [
    node("Capítulo 1", 2, null, [node("1.1 Colores", 3, 780, [], 1), node("1.2 Notas", 4, 780, [], 1)]),
    node("Capítulo 2", 5, null),
  ];
  it("finds chapter and section by position", () => {
    const loc = new ChapterLocator(outline);
    expect(loc.locate(0, 500)).toEqual({ chapter: null, section: null });
    expect(loc.locate(2, 500)).toEqual({ chapter: "Capítulo 1", section: "Capítulo 1" });
    expect(loc.locate(3, 700)).toEqual({ chapter: "Capítulo 1", section: "1.1 Colores" });
    expect(loc.locate(3, 800)).toEqual({ chapter: "Capítulo 1", section: "Capítulo 1" }); // above the 1.1 heading
    expect(loc.locate(6, 100)).toEqual({ chapter: "Capítulo 2", section: "Capítulo 2" });
  });
  it("uses the second level when the outline has a single root (book title)", () => {
    const loc = new ChapterLocator([node("Libro", 0, null, outline.map((n) => ({ ...n, depth: 1 })))]);
    expect(loc.locate(3, 700).chapter).toBe("Capítulo 1");
  });
});
