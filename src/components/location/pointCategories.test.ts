import { describe, expect, it } from "vitest";
import type { MapMarker } from "../../api/content";
import { categoryOccupants, pointCategories, pointsInCategory, pointsWithOccupant } from "./pointCategories";

const marker = (extId: string, ...categories: string[]) => ({ extId, occupants: [{ categories }] }) as unknown as MapMarker;

const points = [{ extId: "orb" }, { extId: "chest" }, { extId: "ore" }, { extId: "rule" }];
const markers = [marker("orb", "coletaveis"), marker("chest", "coletaveis"), marker("ore", "recursos", "minerios")];
const categories = [
  { extId: "recursos", name: "Recursos", primary: true },
  { extId: "coletaveis", name: "Coletáveis", primary: true },
  { extId: "minerios", name: "Minérios", primary: false },
  { extId: "missoes", name: "Missões", primary: true },
];

describe("categorias dos pontos de um local", () => {
  it("conta só as principais que aparecem", () => {
    expect(pointCategories(points, markers, categories)).toEqual([
      { extId: "coletaveis", name: "Coletáveis", count: 2 },
      { extId: "recursos", name: "Recursos", count: 1 },
    ]);
  });

  it("filtra pela categoria e, sem ela, devolve todos", () => {
    expect(pointsInCategory(points, markers, "coletaveis").map(({ extId }) => extId)).toEqual(["orb", "chest"]);
    expect(pointsInCategory(points, markers, null)).toBe(points);
  });
});

describe("tipos dentro de uma categoria", () => {
  const of = (extId: string, ...occupants: string[]) =>
    ({ extId, occupants: occupants.map((id) => ({ extId: id, name: id === "world-chest" ? "World Chest" : null, categories: ["coletaveis"] })) }) as unknown as MapMarker;
  const places = [{ extId: "a" }, { extId: "b" }, { extId: "c" }];
  const loaded = [of("a", "world-chest", "world-chest"), of("b", "world-chest"), of("c", "red-orb"), of("fora", "red-orb")];

  it("conta os pontos de cada tipo, só dos pontos do local", () => {
    expect(categoryOccupants(places, loaded, "coletaveis")).toEqual([
      { extId: "red-orb", name: "red-orb", count: 1 },
      { extId: "world-chest", name: "World Chest", count: 2 },
    ]);
    expect(categoryOccupants(places, loaded, null)).toEqual([]);
  });

  it("filtra os pontos pelo tipo", () => {
    expect(pointsWithOccupant(places, loaded, "world-chest")).toEqual([{ extId: "a" }, { extId: "b" }]);
    expect(pointsWithOccupant(places, loaded, null)).toEqual(places);
  });
});
