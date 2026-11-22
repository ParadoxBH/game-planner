import type { GatheringQuantity, Reference, RecipeDocument, ResolvedReference } from "../../api/content";

export interface ListedItem {
  target: Reference;
  /** Nome e ícone de quando entrou na lista, para mostrá-la sem consultar a API. */
  resolved: ResolvedReference;
}

/**
 * Objetivo: um item e quanto é preciso dele, ou uma receita e quantas vezes fazê-la — aí o que conta
 * são os ingredientes dela. O nome `needed` ficou do formato antigo, já guardado nos navegadores.
 */
export interface ObjectiveEntry extends ListedItem {
  needed: number;
}

/** Item que já tenho e quanto. */
export interface OwnedItem extends ListedItem {
  amount: number;
}

/** Chave do alvo nas listas, a mesma de `referenceParam` (este módulo não importa a API, para os testes). */
export const idOf = (item: { target: Reference }) =>
  item.target.kind ? `${item.target.kind}:${item.target.extId}` : item.target.extId;

export const isRecipe = (entry: ObjectiveEntry) => entry.target.kind === "recipe";

/** Quanto cada ingrediente da receita pede para fazê-la `times` vezes; ferramenta basta uma vez. */
export function recipeNeeds(recipe: RecipeDocument, times: number): GatheringQuantity[] {
  return recipe.inputs.map((input) => ({
    target: input.target,
    amount: input.notConsumed ? input.amount : input.amount * times,
  }));
}

/**
 * O que juntar, somando os itens do objetivo com os ingredientes das receitas, na ordem em que cada
 * alvo aparece. Ferramenta (ingrediente não consumido) conta uma vez, a maior pedida, por cima do
 * que é gasto. Receita que ainda não chegou fica de fora.
 */
export function objectiveTargets(entries: ObjectiveEntry[], recipes: Map<string, RecipeDocument>): GatheringQuantity[] {
  const totals = new Map<string, { target: Reference; consumed: number; tool: number }>();
  const add = (target: Reference, amount: number, tool: boolean) => {
    const key = idOf({ target });
    const total = totals.get(key) ?? { target, consumed: 0, tool: 0 };
    if (tool) total.tool = Math.max(total.tool, amount);
    else total.consumed += amount;
    totals.set(key, total);
  };

  for (const entry of entries) {
    if (!isRecipe(entry)) {
      add(entry.target, entry.needed, false);
      continue;
    }
    const recipe = recipes.get(entry.target.extId);
    recipe?.inputs.forEach((input) => add(input.target, input.notConsumed ? input.amount : input.amount * entry.needed, input.notConsumed));
  }
  return [...totals.values()].map(({ target, consumed, tool }) => ({ target, amount: consumed + tool }));
}
