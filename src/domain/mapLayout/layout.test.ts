import { describe, expect, it } from "vitest";
import {
  layoutAttributeKeys,
  levelRangeError,
  levelRangeGroups,
  matchesRule,
  placeOccupants,
  resolveLayout,
  subtreeIds,
  type LayoutNode,
  type LayoutOccupant,
} from "./layout";

function fish(extId: string, contentLevel: number, extra: Partial<LayoutOccupant> = {}): LayoutOccupant {
  return { kind: "item", extId, categories: ["peixe"], contentLevel, ...extra };
}

const match = (rules: LayoutNode["match"] extends infer M ? (M extends { rules: infer R } ? R : never) : never, extra = {}) => ({
  rules,
  include: [],
  exclude: [],
  ...extra,
});

const tree: LayoutNode[] = [
  {
    id: "pesca",
    label: "Pesca",
    children: [
      {
        id: "peixes",
        label: "Peixes",
        match: match([{ type: "category", values: ["peixe"] }], { exclude: [{ kind: "item", extId: "proibido" }] }),
        children: [
          { id: "baixo", label: "Nível 1-3", match: match([{ type: "level", max: 3 }]), children: [] },
          { id: "medio", label: "Nível 4-7", match: match([{ type: "level", min: 4, max: 7 }]), children: [] },
          {
            id: "grande",
            label: "Sombra grande",
            match: match([{ type: "attribute", key: "sombra", values: ["Grande"] }]),
            children: [],
          },
        ],
      },
    ],
  },
  {
    id: "especiais",
    label: "Especiais",
    match: match([], { include: [{ kind: "entity", extId: "chefe" }, { kind: "item", extId: "proibido" }] }),
    children: [],
  },
];

describe("mapLayout", () => {
  it("cada regra", () => {
    const carpa = fish("carpa", 5, { rarityCode: "rara", events: ["gala"], attributes: { sombra: "Grande", peso: 2.5 } });
    expect(matchesRule({ type: "category", values: ["peixe"] }, carpa)).toBe(true);
    expect(matchesRule({ type: "rarity", values: ["comum"] }, carpa)).toBe(false);
    expect(matchesRule({ type: "event", values: ["gala"] }, carpa)).toBe(true);
    expect(matchesRule({ type: "kind", values: ["entity"] }, carpa)).toBe(false);
    expect(matchesRule({ type: "level", min: 5, max: 5 }, carpa)).toBe(true);
    // Nível do ponto vence o do conteúdo.
    expect(matchesRule({ type: "level", max: 3 }, { ...carpa, level: 2 })).toBe(true);
    expect(matchesRule({ type: "attribute", key: "peso", min: 2, max: 3 }, carpa)).toBe(true);
    expect(matchesRule({ type: "attribute", key: "cor", values: ["azul"] }, carpa)).toBe(false);
  });

  it("coloca no grupo mais fundo, fica no pai quando nenhum filho aceita, e o resto vai para Outros", () => {
    const occupants = [
      fish("lambari", 1),
      fish("tilapia", 6),
      fish("tubarao", 12, { attributes: { sombra: "Grande" } }),
      fish("lenda", 14),
      fish("proibido", 2),
      { kind: "entity", extId: "chefe", categories: ["npc"] },
      { kind: "entity", extId: "vaca", categories: ["animal"] },
    ];
    const { byNode, others } = placeOccupants(tree, occupants);
    const ids = (id: string) => (byNode.get(id) ?? []).map((occupant) => occupant.extId);
    expect(ids("baixo")).toEqual(["lambari"]);
    expect(ids("medio")).toEqual(["tilapia"]);
    expect(ids("grande")).toEqual(["tubarao"]);
    expect(ids("peixes")).toEqual(["lenda"]);
    // Excluído de Peixes, mas incluído à mão em Especiais.
    expect(ids("especiais")).toEqual(["proibido", "chefe"]);
    expect(byNode.has("pesca")).toBe(false);
    expect(others.map((occupant) => occupant.extId)).toEqual(["vaca"]);
  });

  it("grupo sem regra e sem inclusão não segura nada", () => {
    const empty: LayoutNode[] = [{ id: "vazio", label: "Vazio", match: match([]), children: [] }];
    expect(placeOccupants(empty, [fish("x", 1)]).others).toHaveLength(1);
  });

  it("chaves de atributo, subárvore e escolha do layout", () => {
    expect(layoutAttributeKeys(tree)).toEqual(["sombra"]);
    expect(subtreeIds(tree[0])).toEqual(["pesca", "peixes", "baixo", "medio", "grande"]);
    const layouts = [
      { scope: "default", nodes: [] },
      { scope: "caverna", nodes: tree },
    ];
    expect(resolveLayout(layouts, "caverna")?.scope).toBe("caverna");
    expect(resolveLayout(layouts, "main")?.scope).toBe("default");
    expect(resolveLayout([], "main")).toBeNull();
  });
});

describe("macro de faixas de nível", () => {
  it("1 a 14 de 2 em 2 cria 7 grupos crescentes", () => {
    const groups = levelRangeGroups({ min: 1, max: 14, perGroup: 2 });
    expect(groups.map((group) => group.label)).toEqual([
      "Nível 1-2", "Nível 3-4", "Nível 5-6", "Nível 7-8", "Nível 9-10", "Nível 11-12", "Nível 13-14",
    ]);
    expect(groups[0].match?.rules).toEqual([{ type: "level", min: 1, max: 2 }]);
    expect(new Set(groups.map((group) => group.id)).size).toBe(7);
  });

  it("último grupo menor e um nível por grupo", () => {
    expect(levelRangeGroups({ min: 1, max: 14, perGroup: 3 }).map((group) => group.label).at(-1)).toBe("Nível 13-14");
    expect(levelRangeGroups({ min: 5, max: 6, perGroup: 1 }).map((group) => group.label)).toEqual(["Nível 5", "Nível 6"]);
  });

  it("recusa entrada inválida", () => {
    expect(levelRangeError({ min: 5, max: 1, perGroup: 1 })).not.toBeNull();
    expect(levelRangeError({ min: 1, max: 5, perGroup: 0 })).not.toBeNull();
    expect(levelRangeError({ min: 1, max: 1000, perGroup: 1 })).not.toBeNull();
    expect(levelRangeGroups({ min: 1, max: 5, perGroup: 0 })).toEqual([]);
  });
});
