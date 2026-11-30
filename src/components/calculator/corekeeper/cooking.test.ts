import { describe, expect, it } from "vitest";
import type { ItemDocument } from "../../../api/content";
import { cook, decimalConditions, firstFloatFromIndex, orderPair, roundHalfEven, toIngredient, type Ingredient } from "./cooking";

/** Valores tirados do Unity.Mathematics.dll do jogo: Random.CreateFromIndex(i).NextFloat(). */
const UNITY_REFERENCE: [number, number][] = [
  [0, 0.31420565],
  [1, 0.53840256],
  [87931, 0.7958646],
  [113644, 0.4858582],
  [115348, 0.20691752],
  [123456789, 0.39966166],
  [4000000000, 0.9050474],
];

const item = (extId: string, attributes: ItemDocument["attributes"]) => ({ extId, name: extId, attributes }) as ItemDocument;

const ingredient = (extId: string, objectId: number, cooksInto: string, cooked: Record<string, number>, alwaysPrimary = false): Ingredient =>
  toIngredient(
    item(extId, {
      object_id: objectId,
      cooks_into: cooksInto,
      cooking_always_primary: alwaysPrimary,
      ...Object.fromEntries(Object.entries(cooked).map(([k, v]) => [`cooked_${k}`, v])),
    }),
  )!;

describe("Random do Unity", () => {
  it.each(UNITY_REFERENCE)("CreateFromIndex(%d).NextFloat() = %f", (index, expected) => {
    expect(firstFloatFromIndex(index)).toBe(Math.fround(expected));
  });
});

describe("arredondamento do C#", () => {
  it("meio vai para o par", () => {
    expect(roundHalfEven(2.5)).toBe(2);
    expect(roundHalfEven(3.5)).toBe(4);
    expect(roundHalfEven(23.75)).toBe(24);
  });
});

describe("panela", () => {
  const berry = ingredient("HeartBerry", 8003, "CookedPudding", { hunger_addition: 19, increased_max_health: 25 });
  const squid = ingredient("CrownSquid", 9707, "CookedSushi", { hunger_addition: 19, heal_over_time: 50 });
  const golden = ingredient("HeartBerryRare", 8111, "CookedPudding", { increased_max_health: 40 }, true);
  const nautilus = ingredient("StarlightNautilus", 9800, "CookedSushi", { increased_max_health_permanent: 5 }, true);

  it("ordem do par não muda o prato", () => {
    expect(cook(berry, squid).foodId).toBe(cook(squid, berry).foodId);
  });

  it("sorteio fixo: 8003+9707 cai em 0,4858 contra 0,2069, então HeartBerry é primário", () => {
    expect(orderPair(berry, squid)[0]).toBe(berry);
    expect(cook(squid, berry).foodId).toBe("CookedPudding");
  });

  it("ingrediente sempre primário vence o sorteio", () => {
    expect(cook(squid, golden).foodId).toBe("CookedPudding");
  });

  it("efeito repetido fica com o maior", () => {
    const dish = cook(berry, golden);
    expect(dish.effects.find((e) => e.condition === "increased_max_health")?.value).toBe(40);
  });

  it("raridade multiplica o que não é permanente, com arredondamento do C#", () => {
    const dish = cook(berry, squid, "rare");
    expect(dish.effects.find((e) => e.condition === "hunger_addition")?.value).toBe(24); // 23,75
    expect(dish.effects.find((e) => e.condition === "increased_max_health")?.value).toBe(31); // 31,25
  });

  it("dois sempre primários: x1,15; vida máxima permanente soma e não multiplica", () => {
    const dish = cook(golden, nautilus);
    expect(dish.bothPrimary).toBe(true);
    expect(dish.effects.find((e) => e.condition === "increased_max_health")?.value).toBe(46); // 46
    expect(cook(nautilus, nautilus).effects.find((e) => e.condition === "increased_max_health_permanent")?.value).toBe(10);
  });

  it("efeito em décimos arredonda no valor cru (38,6 x 1,25 = 482,5 cru -> 48,2)", () => {
    const melee = ingredient("Fish", 9001, "CookedFillet", { physical_melee_damage_increase: 38.6 });
    const other = ingredient("Fish2", 9002, "CookedFillet", { hunger_addition: 10 });
    const decimal = decimalConditions([melee, other]);
    expect(decimal.has("physical_melee_damage_increase")).toBe(true);
    expect(cook(melee, other, "rare", decimal).effects.find((e) => e.condition === "physical_melee_damage_increase")?.value).toBe(48.2);
  });
});
