import { describe, expect, it } from "vitest";
import { joinPieces, orderConvex, pointInConvex, quadsBBox, splitQuads, type Point } from "../../src/pdf/geometry";

describe("quads", () => {
  // PDF.js / Acrobat order: UL, UR, LL, LR
  const acrobat = [10, 20, 50, 20, 10, 10, 50, 10];
  it("splits flat QuadPoints", () => {
    expect(splitQuads([...acrobat, ...acrobat])).toHaveLength(2);
    expect(splitQuads([1, 2, 3])).toHaveLength(0);
  });
  it("tests points regardless of the corner order written by the producer", () => {
    for (const order of [acrobat, [10, 10, 50, 10, 50, 20, 10, 20] /* spec: counter-clockwise */]) {
      const q = orderConvex(splitQuads(order)[0]);
      expect(pointInConvex(q, [30, 15])).toBe(true);
      expect(pointInConvex(q, [60, 15])).toBe(false);
      expect(pointInConvex(q, [30, 25])).toBe(false);
    }
  });
  it("handles rotated quads (text on /Rotate pages)", () => {
    // 45° rotated square centered at (0,0)
    const q = orderConvex([[0, 10], [10, 0], [0, -10], [-10, 0]] as Point[]);
    expect(pointInConvex(q, [0, 0])).toBe(true);
    expect(pointInConvex(q, [8, 8])).toBe(false);
  });
  it("applies the tolerance on edges", () => {
    const q = orderConvex(splitQuads(acrobat)[0]);
    expect(pointInConvex(q, [50.4, 15], 0.5)).toBe(true);
    expect(pointInConvex(q, [51, 15], 0.5)).toBe(false);
  });
  it("computes bounding boxes", () => {
    expect(quadsBBox([...acrobat, 5, 40, 60, 40, 5, 30, 60, 30])).toEqual([5, 10, 60, 40]);
    expect(quadsBBox([])).toBeNull();
  });
});

describe("joinPieces", () => {
  it("joins lines with a single space", () => {
    expect(joinPieces([{ text: "primera  línea", eol: true, index: 0 }, { text: "segunda", eol: false, index: 1 }])).toBe("primera línea segunda");
  });
  it("keeps visible hyphens and drops soft hyphens at line ends", () => {
    expect(joinPieces([{ text: "sub-", eol: true, index: 0 }, { text: "rayado", eol: false, index: 1 }])).toBe("sub-rayado");
    expect(joinPieces([{ text: "sub­", eol: true, index: 0 }, { text: "rayado", eol: false, index: 1 }])).toBe("subrayado");
  });
  it("concatenates contiguous items of the same line", () => {
    expect(joinPieces([{ text: "pin", eol: false, index: 3 }, { text: "güino", eol: false, index: 4 }])).toBe("pingüino");
  });
  it("separates non-contiguous items (columns)", () => {
    expect(joinPieces([{ text: "izquierda", eol: false, index: 1 }, { text: "derecha", eol: false, index: 9 }])).toBe("izquierda derecha");
  });
});
