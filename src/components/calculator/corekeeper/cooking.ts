import type { AttributeValue, ItemDocument } from "../../../api/content";

/**
 * Fórmula da panela do Core Keeper, igual ao jogo (CookedFoodCD e ConditionUIExtensions.GetConditionsOnConsume):
 *
 * 1. O prato é o `cooks_into` do ingrediente primário. Se só um dos dois é "sempre primário" (planta dourada ou
 *    Nautilus Estelar), é ele; senão decide um sorteio com semente fixa (FirstIngredientIsPrimary), então o mesmo
 *    par sempre dá o mesmo prato.
 * 2. Efeitos = os `cooked_*` dos dois ingredientes. Efeito repetido fica com o maior valor, menos vida máxima
 *    permanente, que soma.
 * 3. Efeito não permanente é multiplicado pela raridade do prato (comum 1, raro 1,25, épico 1,5) e por 1,15 quando
 *    os dois ingredientes são "sempre primários". O arredondamento é o do C# (meio para o par).
 *
 * Os dados vêm dos atributos que o minerador grava nos itens. Bônus de habilidades do personagem não entram.
 */

export type DishRarity = "common" | "rare" | "epic";

export const RARITY_MULTIPLIER: Record<DishRarity, number> = { common: 1, rare: 1.25, epic: 1.5 };
const BOTH_PRIMARY_MULTIPLIER = 1.15;
const PRIMARY_SEED = 87931;
/** Efeitos que somam em vez de ficar com o maior. */
const SUMMED = new Set(["increased_max_health_permanent"]);

export interface CookingEffect {
  condition: string;
  value: number;
  /** Segundos; null para efeito sem duração (saciedade, permanentes). */
  duration: number | null;
}

export interface Ingredient {
  item: ItemDocument;
  objectId: number;
  type: string;
  cooksInto: string;
  alwaysPrimary: boolean;
  effects: CookingEffect[];
}

export interface Dish {
  /** Comida base (a comum), pelo extId. */
  foodId: string;
  primary: Ingredient;
  secondary: Ingredient;
  bothPrimary: boolean;
  effects: CookingEffect[];
}

// ---------------------------------------------------------------- Unity.Mathematics.Random

/** WangHash do Unity.Mathematics, em uint32. */
function wangHash(n: number): number {
  n = (n ^ 61 ^ (n >>> 16)) >>> 0;
  n = Math.imul(n, 9) >>> 0;
  n = (n ^ (n >>> 4)) >>> 0;
  n = Math.imul(n, 668265261) >>> 0;
  n = (n ^ (n >>> 15)) >>> 0;
  return n;
}

const floatView = new DataView(new ArrayBuffer(4));

/** Primeiro NextFloat() de Random.CreateFromIndex(index): xorshift, float em [0, 1). */
export function firstFloatFromIndex(index: number): number {
  let state = wangHash((index + 62) >>> 0);
  // O construtor já avança um estado; NextFloat usa o estado seguinte.
  const next = () => {
    const result = state;
    state = (state ^ (state << 13)) >>> 0;
    state = (state ^ (state >>> 17)) >>> 0;
    state = (state ^ (state << 5)) >>> 0;
    return result;
  };
  next();
  floatView.setUint32(0, (0x3f800000 | (next() >>> 9)) >>> 0);
  return Math.fround(floatView.getFloat32(0) - 1);
}

/** CookedFoodCD.FirstIngredientIsPrimary. */
function firstIsPrimary(a: number, b: number): boolean {
  return firstFloatFromIndex((a * 2 + b + PRIMARY_SEED) >>> 0) > firstFloatFromIndex((b * 2 + a + PRIMARY_SEED) >>> 0);
}

/** Primário e secundário do par, como CookedFoodCD.GetPrimaryIngredient/GetSecondaryIngredient. */
export function orderPair(a: Ingredient, b: Ingredient): [Ingredient, Ingredient] {
  if (a.alwaysPrimary !== b.alwaysPrimary) return a.alwaysPrimary ? [a, b] : [b, a];
  return firstIsPrimary(a.objectId, b.objectId) ? [a, b] : [b, a];
}

// ---------------------------------------------------------------- Arredondamento do C#

/** System.Math.Round: meio para o par. */
export function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const diff = value - floor;
  if (Math.abs(diff - 0.5) > 1e-9) return Math.round(value);
  return floor % 2 === 0 ? floor : floor + 1;
}

// ---------------------------------------------------------------- Dados

/** Efeito permanente não é multiplicado pela raridade. No jogo: "_permanent" e os "_buff" únicos de comida. */
export function isPermanent(condition: string): boolean {
  return condition.endsWith("_permanent") || condition.endsWith("_buff");
}

function numberAttr(attributes: Record<string, AttributeValue>, key: string): number | null {
  const value = attributes[key];
  return typeof value === "number" ? value : null;
}

/** Ingrediente a partir do item; null quando o item não tem os dados da panela. */
export function toIngredient(item: ItemDocument): Ingredient | null {
  const a = item.attributes;
  const objectId = numberAttr(a, "object_id");
  const cooksInto = typeof a.cooks_into === "string" ? a.cooks_into : null;
  if (objectId == null || !cooksInto) return null;

  const effects: CookingEffect[] = [];
  for (const [key, value] of Object.entries(a)) {
    if (!key.startsWith("cooked_") || key.endsWith("_duration") || typeof value !== "number") continue;
    const condition = key.slice("cooked_".length);
    effects.push({ condition, value, duration: numberAttr(a, `${key}_duration`) });
  }
  return {
    item,
    objectId,
    type: typeof a.ingredient_type === "string" ? a.ingredient_type : "",
    cooksInto,
    alwaysPrimary: a.cooking_always_primary === true,
    effects,
  };
}

// ---------------------------------------------------------------- Prato

/**
 * Efeitos que o jogo guarda em décimos (showDecimal: 386 = 38,6%). O minerador manda o valor já dividido; aqui
 * vale como "em décimos" o efeito que tem algum valor quebrado entre os ingredientes. O arredondamento do jogo é
 * sobre o valor cru, então esses arredondam em 0,1.
 */
export function decimalConditions(ingredients: Ingredient[]): Set<string> {
  const decimal = new Set<string>();
  for (const ingredient of ingredients)
    for (const effect of ingredient.effects) if (!Number.isInteger(effect.value)) decimal.add(effect.condition);
  return decimal;
}

/** O prato de um par, na raridade pedida. */
export function cook(a: Ingredient, b: Ingredient, rarity: DishRarity = "common", decimal: Set<string> = new Set()): Dish {
  const [primary, secondary] = orderPair(a, b);
  const bothPrimary = primary.alwaysPrimary && secondary.alwaysPrimary;
  const multiplier = RARITY_MULTIPLIER[rarity] * (bothPrimary ? BOTH_PRIMARY_MULTIPLIER : 1);

  const merged = new Map<string, CookingEffect>();
  for (const ingredient of [primary, secondary]) {
    for (const effect of ingredient.effects) {
      const tenths = decimal.has(effect.condition);
      const raw = tenths ? Math.round(effect.value * 10) : effect.value;
      const scaled = isPermanent(effect.condition) ? raw : roundHalfEven(raw * multiplier);
      const value = tenths ? scaled / 10 : scaled;
      const existing = merged.get(effect.condition);
      if (!existing) merged.set(effect.condition, { ...effect, value });
      else if (SUMMED.has(effect.condition))
        merged.set(effect.condition, { ...existing, value: Math.round((existing.value + value) * 10) / 10 });
      else if (existing.value < value) merged.set(effect.condition, { ...effect, value });
    }
  }
  return { foodId: primary.cooksInto, primary, secondary, bothPrimary, effects: [...merged.values()] };
}

/** Todos os pares (sem repetir a ordem; um ingrediente com ele mesmo vale). */
export function allDishes(ingredients: Ingredient[], rarity: DishRarity, decimal: Set<string> = decimalConditions(ingredients)): Dish[] {
  const dishes: Dish[] = [];
  for (let i = 0; i < ingredients.length; i++)
    for (let j = i; j < ingredients.length; j++) dishes.push(cook(ingredients[i], ingredients[j], rarity, decimal));
  return dishes;
}

/** Valor de um efeito no prato, 0 quando não tem. */
export function effectValue(dish: Dish, condition: string): number {
  return dish.effects.find((effect) => effect.condition === condition)?.value ?? 0;
}

/**
 * Pontuação pelos bônus escolhidos: cada efeito vale o valor dele dividido pelo maior valor desse efeito entre os
 * pratos de referência (por padrão os mesmos; a tela usa todos os pratos do jogo), de 0 a 1, somados. Assim um bônus de valor grande (vida) não engole um pequeno (crítico).
 */
export function scoreDishes(dishes: Dish[], wanted: string[], reference: Dish[] = dishes): Map<Dish, number> {
  const best = new Map(wanted.map((condition) => [condition, Math.max(0, ...reference.map((dish) => effectValue(dish, condition)))]));
  return new Map(
    dishes.map((dish) => [
      dish,
      wanted.reduce((sum, condition) => {
        const max = best.get(condition) ?? 0;
        return max > 0 ? sum + effectValue(dish, condition) / max : sum;
      }, 0),
    ]),
  );
}
