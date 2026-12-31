import { describe, expect, it } from "vitest";
import { inArea, nextViewArea, viewArea } from "./viewArea";

const view = (south: number, west: number, size = 100) => ({ south, west, north: south + size, east: west + size });

describe("área dos marcadores desenhados", () => {
  const area = viewArea(view(0, 0), 2);

  it("tem meia tela de folga de cada lado", () => {
    expect(inArea(area, [-49, -49])).toBe(true);
    expect(inArea(area, [149, 149])).toBe(true);
    expect(inArea(area, [151, 50])).toBe(false);
  });

  it("não muda enquanto a tela cabe nela", () => {
    expect(nextViewArea(area, view(40, 40), 2, true)).toBe(area);
  });

  it("muda ao sair dela, mesmo no meio do movimento", () => {
    const next = nextViewArea(area, view(60, 0), 2, false);
    expect(next).not.toBe(area);
    expect(inArea(next, [160, 100])).toBe(true);
  });

  it("encolhe ao aproximar, mas só depois de o zoom terminar", () => {
    expect(nextViewArea(area, view(25, 25, 50), 3, false)).toBe(area);
    expect(inArea(nextViewArea(area, view(25, 25, 50), 3, true), [-10, -10])).toBe(false);
  });
});
