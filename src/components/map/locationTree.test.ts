import { describe, expect, it } from "vitest";
import type { LocationDocument, MapMarker, MarkerOccupant, SpawnRule } from "../../api/content";
import {
  buildLocationTree,
  descendants,
  groupByType,
  highlights,
  locationPath,
  occupantsByLocation,
  occupantsWithin,
  repeatedNames,
} from "./locationTree";

const location = (extId: string, locationType: string, parent: string | null = null, name = extId) =>
  ({ extId, name, locationType, parent, categories: [] }) as unknown as LocationDocument;

const occupant = (extId: string, kind = "item", iconMediaId: string | null = `icone_${extId}`) =>
  ({ kind, extId, name: extId, iconMediaId, categories: [] }) as unknown as MarkerOccupant;

const at = (locationId: string, occupants: MarkerOccupant[]) =>
  ({ location: locationId, position: null, occupants, conditions: [] }) as unknown as SpawnRule;

const ids = (locations: LocationDocument[]) => locations.map((each) => each.extId);

const locations = [
  location("bioma", "biome", "regiao"),
  location("zona", "zone"),
  location("regiao", "region", "zona"),
  location("solta", "structure"),
  location("orfa", "cave", "nao_existe"),
];

describe("buildLocationTree", () => {
  it("põe na raiz quem não tem pai ou tem pai fora do mapa", () => {
    const tree = buildLocationTree(locations);
    expect(ids(tree.roots)).toEqual(["zona", "solta", "orfa"]);
    expect(ids(descendants(tree, "zona")).sort()).toEqual(["bioma", "regiao"]);
    expect(ids(locationPath(tree, "bioma"))).toEqual(["zona", "regiao", "bioma"]);
    expect(locationPath(tree, "nao_existe")).toEqual([]);
  });

  it("não perde nem percorre para sempre locais com pais em círculo", () => {
    const tree = buildLocationTree([location("a", "region", "b"), location("b", "region", "a"), location("c", "biome", "a")]);
    expect(ids(tree.roots)).toEqual(["a", "b"]);
    expect(ids(descendants(tree, "a"))).toEqual(["c"]);
    expect(ids(locationPath(tree, "c"))).toContain("c");
  });
});

it("agrupa por tipo do maior para o menor e ordena pelo nome", () => {
  const groups = groupByType([location("c10", "cave"), location("z", "zone"), location("c2", "cave"), location("x", "outro")]);
  expect(groups.map((group) => [group.type, ids(group.locations)])).toEqual([
    ["zone", ["z"]],
    ["cave", ["c2", "c10"]],
    ["outro", ["x"]],
  ]);
});

it("acha os nomes repetidos", () => {
  const camps = [location("a", "cave", null, "Camp"), location("b", "cave", null, "Camp"), location("c", "cave")];
  expect([...repeatedNames(camps)]).toEqual(["Camp"]);
});

it("soma os ocupantes do local com os de dentro, sem repetir", () => {
  const direct = occupantsByLocation(
    [{ location: "zona", occupants: [occupant("ferro")] } as unknown as MapMarker],
    [at("bioma", [occupant("ferro"), occupant("lobo", "entity")])],
    locations,
  );
  const within = occupantsWithin(buildLocationTree(locations), direct, "zona");
  expect([...within.keys()].sort()).toEqual(["entity:lobo", "item:ferro"]);
  expect([...direct.get("zona")!.keys()]).toEqual(["item:ferro"]);
});

it("destaca o que é próprio de cada local, com entidades e itens", () => {
  const set = (...occupants: MarkerOccupant[]) => new Map(occupants.map((each) => [`${each.kind}:${each.extId}`, each]));
  const picked = highlights(
    new Map([
      ["neve", set(occupant("a_grama"), occupant("gelo"), occupant("urso", "entity"), occupant("sem_icone", "entity", null))],
      ["deserto", set(occupant("a_grama"), occupant("areia"))],
    ]),
    2,
  );
  expect(picked.get("neve")!.map((each) => each.extId)).toEqual(["urso", "gelo"]);
  expect(picked.get("deserto")!.map((each) => each.extId)).toEqual(["areia", "a_grama"]);
});

it("não repete nos destaques variantes com a mesma imagem ou o mesmo nome", () => {
  const named = { ...occupant("rocha_c"), name: "rocha_a" };
  const all = [occupant("rocha_a", "item", "rocha"), occupant("rocha_b", "item", "rocha"), named, occupant("trigo")];
  const picked = highlights(new Map([["prado", new Map(all.map((each) => [each.extId, each]))]]), 4);
  expect(picked.get("prado")!.map((each) => each.extId)).toEqual(["rocha_a", "trigo"]);
});
