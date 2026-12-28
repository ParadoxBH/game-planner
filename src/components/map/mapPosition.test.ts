import { describe, expect, it } from "vitest";
import { positionKey, readPosition, withPosition } from "./mapPosition";

describe("mapPosition", () => {
  it("guarda e lê a posição sem mexer nos outros parâmetros", () => {
    const params = withPosition(new URLSearchParams("location=zone.nescent&x=1&y=2&zoom=0"), { x: -12.345, y: 6789.04, zoom: 3 });
    expect(params.toString()).toBe("location=zone.nescent&x=-12.3&y=6789&zoom=3");
    expect(readPosition(params)).toEqual({ x: -12.3, y: 6789, zoom: 3 });
  });

  it("aceita zero e recusa posição incompleta ou inválida", () => {
    expect(readPosition(new URLSearchParams("x=0&y=0&zoom=0"))).toEqual({ x: 0, y: 0, zoom: 0 });
    expect(readPosition(new URLSearchParams("x=1&y=2"))).toBeNull();
    expect(readPosition(new URLSearchParams("x=&y=2&zoom=1"))).toBeNull();
    expect(readPosition(new URLSearchParams("x=abc&y=2&zoom=1"))).toBeNull();
    expect(positionKey(new URLSearchParams("x=1&y=2"))).toBe("");
  });
});
