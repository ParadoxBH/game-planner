import { describe, expect, it } from "vitest";
import type { AttributeDefinition, Details } from "../../api/content";
import { contentRoute } from "../../api/references";
import { previewModel } from "./previewModel";
import { cardPosition, pathInApp, previewAttributes, previewOf, targetOfAttribute, targetOfPath, type PreviewKind } from "./previewTarget";

describe("alvo do card", () => {
  it("reconhece as telas que contentRoute monta", () => {
    const kinds: PreviewKind[] = ["item", "entity", "location", "recipe", "category", "event", "shop", "collection"];
    kinds.forEach((kind) => {
      expect(targetOfPath(contentRoute("farever", kind, "a b/ç.1")!)).toEqual({ gameId: "farever", kind, extId: "a b/ç.1" });
    });
  });

  it("ignora listagens, mapas e códigos malformados", () => {
    ["/game/farever/items/list/all", "/game/farever/map/siagarta/map", "/game/farever/conjuntos", "/game/farever", "/game/f/items/view/%E0%A4%A"].forEach((path) =>
      expect(targetOfPath(path)).toBeNull(),
    );
  });

  it("tira a base do site do caminho", () => {
    expect(pathInApp("/game-planner/game/x", "/game-planner/")).toBe("/game/x");
    expect(pathInApp("/game/x", "/")).toBe("/game/x");
  });

  it("marca o elemento que não é link", () => {
    const attributes = previewAttributes({ kind: "entity", extId: "bee:queen" }, "33%");
    expect(attributes).toEqual({ "data-preview": "entity:bee:queen", "data-preview-note": "33%" });
    expect(targetOfAttribute("entity:bee:queen", "farever")).toEqual({ gameId: "farever", kind: "entity", extId: "bee:queen" });
    expect(previewAttributes({ kind: "map", extId: "x" })).toEqual({});
  });
});

describe("posição do card", () => {
  const view = { width: 1000, height: 600 };
  it("fica à direita e abaixo, vira perto da borda e nunca sai da janela", () => {
    expect(cardPosition({ x: 100, y: 100 }, { width: 300, height: 200 }, view)).toEqual({ left: 116, top: 116 });
    expect(cardPosition({ x: 900, y: 550 }, { width: 300, height: 200 }, view)).toEqual({ left: 584, top: 334 });
    expect(cardPosition({ x: 500, y: 300 }, { width: 300, height: 580 }, view)).toEqual({ left: 516, top: 12 });
  });
});

const definition = (key: string, label: string, group: string, ordinal: number): AttributeDefinition => ({ key, label, dataType: "number", unit: null, group, ordinal, levelIncrementOf: null });

describe("resumo", () => {
  it("monta o card do item como no jogo", () => {
    const details = {
      kind: "item",
      document: {
        extId: "legs",
        name: "Robin Hoof's Leggings",
        summary: null,
        description: null,
        media: [],
        rarityCode: "Epic",
        level: null,
        baseBuyPrice: null,
        baseSellPrice: 236,
        currency: { kind: "item", extId: "Gold" },
        categories: ["gear"],
        attributes: { item_type: "Legs", item_class: "Rogue, Priest", armor: 254, vitality: 23, stats_level: 35, unique_equipped: true, random_gear: true },
      },
      related: {},
      references: [{ kind: "item", extId: "Gold", resolvedKind: "item", name: "Gold", iconMediaId: "g" }],
      categoryMembers: {},
    } as unknown as Details<unknown, unknown>;
    const model = previewModel("item", details, {
      rarities: [{ code: "Epic", name: "Epic", color: "#AA45FF", ordinal: 3 }],
      attributes: [definition("vitality", "Vitalidade", "Atributos", 100), definition("armor", "Armadura", "Atributos", 105), { ...definition("unique_equipped", "Único", "Item", 1), dataType: "boolean" }],
    });
    expect(model).toMatchObject({
      name: "Robin Hoof's Leggings",
      subtitle: "Legs · Nível 35",
      rarity: "Epic",
      color: "#AA45FF",
      highlights: ["Rogue, Priest"],
      price: { amount: 236, currency: { name: "Gold" }, label: null },
    });
    expect(model.stats).toEqual([
      { value: "+23", label: "Vitalidade" },
      { value: "+254", label: "Armadura" },
      { value: "Único", label: "" },
    ]);
  });

  it("criatura: nível em faixa e drops sem repetir, os sem condição primeiro", () => {
    const drop = (extId: string, chance: number, condition: string | null = null) => ({ target: { kind: "item", extId }, chance, amount: 1, maxAmount: null, condition });
    const details = {
      kind: "entity",
      document: { extId: "bee", name: "Bee", summary: null, description: null, media: [], rarityCode: null, level: 10, respawnDelayMinutes: 0.5, categories: [], attributes: { rank: "Chefe", level_max: 12 }, drops: [drop("a", 1, "Modo heroico"), drop("b", 0.2), drop("a", 0.5)] },
      related: { spawnPoints: { content: [], total: 2 } },
      references: [],
      categoryMembers: {},
    } as unknown as Details<unknown, unknown>;
    const model = previewModel("entity", details, { rarities: [], attributes: [] });
    expect(model.subtitle).toBe("Chefe · Nível 10–12");
    expect(model.stats).toEqual([
      { value: "30s", label: "para renascer" },
      { value: "2", label: "pontos no mapa" },
    ]);
    expect(model.sections[0].entries.map(({ name, note }) => [name, note])).toEqual([
      ["a", "50%"],
      ["b", "20%"],
    ]);
  });
});

describe("elemento sob o cursor", () => {
  const origin = "https://site";
  const here = { origin, pathname: "/game/valheim/items/view/SwordIron" };
  const link = (path: string, attributes: Record<string, string> = {}) => {
    const element = {
      href: origin + path,
      closest: (selector: string): unknown => (selector === "header" ? null : element),
      hasAttribute: (name: string) => name in attributes,
      getAttribute: (name: string) => attributes[name] ?? null,
    };
    return element as unknown as Element;
  };

  it("mostra o conteúdo citado na própria tela, como o resultado da receita", () => {
    const chip = link(here.pathname, previewAttributes({ kind: "item", extId: "SwordIron" }, "1x"));
    expect(previewOf(chip, here, "/")).toMatchObject({ kind: "item", extId: "SwordIron", note: "1x" });
  });

  it("não mostra em link comum para a própria tela", () => {
    expect(previewOf(link(here.pathname), here, "/")).toBeNull();
    expect(previewOf(link("/game/valheim/items/view/Wood"), here, "/")).toMatchObject({ extId: "Wood" });
  });
});
