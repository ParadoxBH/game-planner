import { describe, expect, it } from "vitest";
import type { RecipeDocument, Requirement } from "../../api/content";
import { objectiveTargets, recipeNeeds, type ObjectiveEntry } from "./gathering";

const input = (extId: string, amount: number, notConsumed = false): Requirement => ({
  target: { kind: "item", extId },
  amount,
  notConsumed,
  level: null,
  levelOperator: null,
});

const recipe = (extId: string, inputs: Requirement[]) => ({ extId, inputs }) as RecipeDocument;

const entry = (kind: string, extId: string, needed: number): ObjectiveEntry => ({
  target: { kind, extId },
  resolved: { kind, extId, resolvedKind: kind, name: null, iconMediaId: null },
  needed,
});

const tabua = recipe("fazer_tabua", [input("madeira", 2), input("serrote", 1, true)]);
const cadeira = recipe("fazer_cadeira", [input("tabua", 4), input("serrote", 1, true), input("prego", 6)]);

describe("objectiveTargets", () => {
  it("troca a receita pelos ingredientes, vezes a quantidade, e a ferramenta conta uma vez", () => {
    expect(objectiveTargets([entry("recipe", "fazer_tabua", 3)], new Map([["fazer_tabua", tabua]]))).toEqual([
      { target: { kind: "item", extId: "madeira" }, amount: 6 },
      { target: { kind: "item", extId: "serrote" }, amount: 1 },
    ]);
  });

  it("soma o mesmo alvo entre itens e receitas, na ordem em que aparece", () => {
    const recipes = new Map([["fazer_tabua", tabua], ["fazer_cadeira", cadeira]]);
    const entries = [entry("item", "tabua", 2), entry("recipe", "fazer_cadeira", 1), entry("recipe", "fazer_tabua", 1)];
    expect(objectiveTargets(entries, recipes).map(({ target, amount }) => [target.extId, amount])).toEqual([
      ["tabua", 6],
      ["serrote", 1],
      ["prego", 6],
      ["madeira", 2],
    ]);
  });

  it("deixa de fora a receita que ainda não chegou", () => {
    expect(objectiveTargets([entry("recipe", "fazer_tabua", 1), entry("item", "prego", 3)], new Map())).toEqual([
      { target: { kind: "item", extId: "prego" }, amount: 3 },
    ]);
  });
});

describe("recipeNeeds", () => {
  it("multiplica o que é gasto e mantém a ferramenta", () => {
    expect(recipeNeeds(cadeira, 2).map(({ target, amount }) => [target.extId, amount])).toEqual([
      ["tabua", 8],
      ["serrote", 1],
      ["prego", 12],
    ]);
  });
});
