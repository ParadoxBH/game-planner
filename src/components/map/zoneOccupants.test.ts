import { describe, expect, it } from "vitest";
import type { LocationDocument, MarkerOccupant, SpawnRule } from "../../api/content";
import { areasContain, parseWKTAreas } from "../../utils/wkt";
import { clusterOffsets, groupByPrimaryCategory, interiorPoint, occupantsByZone, primaryCategory, ruleZones, zoneContents, zoneMarkers } from "./zoneOccupants";

function location(extId: string, area: string, categories: string[] = []): LocationDocument {
  return { extId, name: extId, area, categories } as unknown as LocationDocument;
}

function occupant(extId: string, categories: string[]): MarkerOccupant {
  return { kind: "item", extId, name: extId, iconMediaId: null, chance: null, categories, respawnDelayMinutes: null, level: null };
}

function rule(extId: string, occupants: MarkerOccupant[], where: { location?: string; category?: string; position?: string }): SpawnRule {
  return {
    extId,
    name: null,
    position: where.position ?? null,
    location: where.location ?? null,
    respawnMode: null,
    respawnDelayMinutes: null,
    iconMediaId: null,
    occupants,
    events: [],
    conditions: where.category
      ? [{ type: "location_category", value: null, target: { kind: "category", extId: where.category }, min: null, max: null, negated: null }]
      : [],
  } as SpawnRule;
}

const square = "POLYGON ((0 0, 10 0, 10 10, 0 10, 0 0))";
// Em L: o centroide dos vértices (≈ 3.3, 3.3) fica dentro, mas perto do canto; o melhor ponto é no braço.
const lShape = "POLYGON ((0 0, 30 0, 30 5, 5 5, 5 30, 0 30, 0 0))";
// Em U: o centroide cai no vão, fora do polígono.
const uShape = "POLYGON ((0 0, 30 0, 30 30, 25 30, 25 5, 5 5, 5 30, 0 30, 0 0))";

const locations = [
  location("lago_a", square, ["lago"]),
  location("lago_b", lShape, ["lago"]),
  location("rio_a", uShape, ["rio"]),
];
const primary = new Set(["peixe", "inseto"]);

describe("zoneOccupants", () => {
  it("resolve a zona pelo local e pela categoria de local", () => {
    expect(ruleZones(rule("r1", [], { location: "rio_a" }), locations)).toEqual(["rio_a"]);
    expect(ruleZones(rule("r2", [], { category: "lago" }), locations).sort()).toEqual(["lago_a", "lago_b"]);
  });

  it("ignora regra com posição e junta as regras do mesmo ocupante na zona", () => {
    const carpa = occupant("carpa", ["peixe"]);
    const byZone = occupantsByZone(
      [
        rule("lago", [carpa], { category: "lago" }),
        rule("lago_a", [carpa], { location: "lago_a" }),
        rule("fixo", [occupant("bau", [])], { location: "lago_a", position: "POINT (1 1)" }),
      ],
      locations,
    );
    expect(byZone.get("lago_a")).toHaveLength(1);
    expect(byZone.get("lago_a")![0].rules.map((r) => r.extId)).toEqual(["lago", "lago_a"]);
    expect(byZone.get("lago_b")).toHaveLength(1);
    expect(byZone.has("rio_a")).toBe(false);
  });

  it("um marcador por categoria principal em comum, o resto um por ocupante", () => {
    const entries = [
      occupant("carpa", ["peixe"]),
      occupant("truta", ["sea", "peixe"]),
      occupant("borboleta", ["inseto"]),
      occupant("concha", []),
    ].map((o) => ({ occupant: o, rules: [] }));
    const groups = groupByPrimaryCategory(entries, primary);
    expect(groups.map((g) => g.key)).toEqual(["category:peixe", "occupant:item:borboleta", "occupant:item:concha"]);
    expect(groups[0].occupants.map((e) => e.occupant.extId)).toEqual(["carpa", "truta"]);
  });

  it("ponto interno cai dentro de polígono côncavo, onde o centroide falha", () => {
    [lShape, uShape, square].forEach((wkt) => {
      const areas = parseWKTAreas(wkt);
      const point = interiorPoint(areas)!;
      expect(areasContain(areas, point)).toBe(true);
    });
    expect(interiorPoint(parseWKTAreas(square))).toEqual([5, 5]);
  });

  it("monta os marcadores de cada zona", () => {
    const markers = zoneMarkers(
      [rule("r", [occupant("carpa", ["peixe"]), occupant("tilapia", ["peixe"])], { category: "lago" })],
      locations,
      (occupant) => primaryCategory(occupant, primary),
    );
    expect(markers.map((m) => m.location.extId)).toEqual(["lago_a", "lago_b"]);
    expect(markers[0].groups).toHaveLength(1);
    expect(markers[0].groups[0].occupants).toHaveLength(2);
  });

  it("tira os ocupantes escondidos pelo filtro antes de agrupar", () => {
    const rules = [
      rule("r", [occupant("carpa", ["peixe"]), occupant("tilapia", ["peixe"])], { location: "lago_a" }),
      rule("s", [occupant("bagre", ["peixe"])], { location: "rio_a" }),
    ];
    const keyOf = (o: MarkerOccupant) => primaryCategory(o, primary);
    const markers = zoneMarkers(rules, locations, keyOf, (o) => o.extId === "carpa");
    // Sobra só a carpa no lago: vira marcador de um ocupante, sem contagem de grupo; o rio some.
    expect(markers.map((m) => m.location.extId)).toEqual(["lago_a"]);
    expect(markers[0].groups).toEqual([expect.objectContaining({ category: null, occupants: [expect.objectContaining({ occupant: expect.objectContaining({ extId: "carpa" }) })] })]);
  });

  it("espalha os marcadores centrados, em linhas", () => {
    expect(clusterOffsets(1, 32)).toEqual([[0, 0]]);
    expect(clusterOffsets(2, 32)).toEqual([[-18, 0], [18, 0]]);
    const five = clusterOffsets(5, 32, 4);
    expect(five[4]).toEqual([0, 18]);
    expect(five[0][1]).toBe(-18);
  });
});

describe("zoneContents", () => {
  it("junta pontos dentro da área, ligados ao local e regras, agrupando com Outros no fim", () => {
    const marker = (extId: string, position: string, occupants: MarkerOccupant[], location: string | null = null) =>
      ({ extId, name: null, position, location, respawnMode: null, respawnDelayMinutes: null, iconMediaId: null, occupants, events: [] });
    const npc = occupant("ana", ["npc"]);
    const groups = zoneContents(
      locations[0],
      [
        marker("p1", "POINT (5 5)", [npc]),
        marker("p2", "POINT (6 6)", [npc]),
        marker("fora", "POINT (50 50)", [occupant("longe", ["npc"])]),
        marker("ligado", "POINT (90 90)", [occupant("bau", [])], "lago_a"),
      ],
      [rule("r", [occupant("carpa", ["peixe"]), occupant("tilapia", ["peixe"])], { category: "lago" })],
      locations,
      (o) => o.categories[0] ?? null,
    );
    expect(groups.map((g) => g.key)).toEqual(["peixe", "npc", null]);
    expect(groups[1].entries[0]).toMatchObject({ points: 2, byRule: false });
    expect(groups[0].entries.map((e) => e.occupant.extId)).toEqual(["carpa", "tilapia"]);
    expect(groups[2].entries[0].occupant.extId).toBe("bau");
  });
});
