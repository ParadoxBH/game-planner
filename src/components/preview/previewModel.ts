import type {
  AttributeDefinition,
  AttributeValue,
  CategoryDocument,
  CategoryRelated,
  CollectionDocument,
  CollectionRelated,
  Details,
  EntityDocument,
  EntityRelated,
  EventDocument,
  EventRelated,
  ItemDocument,
  ItemRelated,
  LocationDocument,
  LocationRelated,
  Rarity,
  RecipeDocument,
  RecipeRelated,
  Reference,
  ResolvedReference,
  ShopDocument,
  ShopRelated,
} from "../../api/content";
import { currentMedia, ReferenceIndex } from "../../api/references";
import { formatAmount, formatChance, formatDate, formatDuration, formatRange } from "../../utils/format";
import { attributeName, formatAttributeValue } from "../common/attributes";
import { locationImage, locationTypeLabel } from "../location/locationLabels";
import type { PreviewKind } from "./previewTarget";

export interface PreviewStat {
  value: string;
  label: string;
  /** Valor em texto: o rótulo vem antes ("Facção Crimson Rams"), e não depois como nos números ("+23 Vitalidade"). */
  labelFirst?: boolean;
}

/** Conteúdo citado no card: o que a criatura larga, o que há no local, o que a receita pede. */
export interface PreviewEntry {
  target: Reference;
  resolved?: ResolvedReference;
  name: string;
  note: string | null;
}

export interface PreviewSection {
  title: string;
  entries: PreviewEntry[];
  /** Quantos ficaram de fora. */
  more: number;
}

/** O resumo de um conteúdo, pronto para desenhar. */
export interface PreviewModel {
  name: string;
  iconMediaId: string | null;
  iconKind: string;
  /** Imagem larga do local. */
  bannerMediaId: string | null;
  color: string;
  subtitle: string;
  rarity: string | null;
  stats: PreviewStat[];
  /** Linhas de destaque sem rótulo, ex.: as classes que usam o item. */
  highlights: string[];
  moreStats: number;
  text: string | null;
  sections: PreviewSection[];
  price: { amount: number; currency: ResolvedReference | null; label: string | null } | null;
}

const COLORS: Record<PreviewKind, string> = {
  item: "#8d99ae",
  entity: "#e0564a",
  location: "#3fa37c",
  recipe: "#d99a3d",
  category: "#5b8def",
  event: "#c65bd1",
  shop: "#d9b03d",
  collection: "#4fb3bf",
};

const MAX_STATS = 8;
const MAX_ENTRIES = 5;

/** O nível dos valores, quando o item não tem nível próprio: vai para o subtítulo, não para a lista. */
const LEVEL_KEYS = ["item_level", "stats_level"];
/** Atributos que o cabeçalho já diz ou que não ajudam num resumo. */
const HIDDEN_KEYS = new Set([...LEVEL_KEYS, "item_type", "rank", "level_max", "random_gear"]);
/** Textos que se explicam sozinhos, sem o rótulo. */
const BARE_TEXT_KEYS = new Set(["item_class"]);
/** Grupo dos bônus que o item soma a quem o usa: levam o sinal. */
const BONUS_GROUP = "Atributos";

export interface PreviewContext {
  rarities: Rarity[];
  attributes: AttributeDefinition[];
}

function join(parts: (string | null | undefined | false)[]): string {
  return parts.filter(Boolean).join(" · ");
}

/** Texto curto: o resumo ou o primeiro parágrafo da descrição. */
function shortText(document: { summary: string | null; description: string | null }): string | null {
  return document.summary?.trim() || document.description?.trim().split(/\n\s*\n/)[0] || null;
}

function plural(count: number, one: string, many: string): PreviewStat | null {
  return count > 0 ? { value: formatAmount(count), label: count === 1 ? one : many } : null;
}

const present = (stat: PreviewStat | null): stat is PreviewStat => stat !== null;

function attributeLines(attributes: Record<string, AttributeValue>, context: PreviewContext) {
  const definitions = new Map(context.attributes.map((definition) => [definition.key, definition]));
  const rows = Object.entries(attributes)
    .map(([key, value]) => ({ key, value, definition: definitions.get(key) }))
    // O aumento por nível só interessa no detalhe; "não" num resumo é ruído.
    .filter(({ key, value, definition }) => !HIDDEN_KEYS.has(key) && !definition?.levelIncrementOf && value !== false && value !== "")
    .sort(
      (a, b) =>
        Number(!a.definition) - Number(!b.definition) ||
        (a.definition?.ordinal ?? 0) - (b.definition?.ordinal ?? 0) ||
        attributeName(a.key, a.definition).localeCompare(attributeName(b.key, b.definition)),
    );
  const highlights = rows.filter(({ key }) => BARE_TEXT_KEYS.has(key)).map(({ value }) => String(value));
  // Números primeiro, depois textos e, no fim, o que só é verdadeiro.
  const rank = { number: 0, string: 1, boolean: 2 } as Record<string, number>;
  const stats = rows
    .filter(({ key }) => !BARE_TEXT_KEYS.has(key))
    .sort((a, b) => rank[typeof a.value] - rank[typeof b.value])
    .map(({ key, value, definition }): PreviewStat => {
      const label = attributeName(key, definition);
      if (value === true) return { value: label, label: "" };
      if (typeof value === "string") return { value: formatAttributeValue(value, definition), label, labelFirst: true };
      const sign = Number(value) > 0 && definition?.group === BONUS_GROUP ? "+" : "";
      return { value: `${sign}${formatAttributeValue(value, definition)}`, label };
    });
  return { stats: stats.slice(0, MAX_STATS), moreStats: Math.max(0, stats.length - MAX_STATS), highlights };
}

function section(title: string, entries: PreviewEntry[]): PreviewSection[] {
  if (entries.length === 0) return [];
  // Um a mais que o limite ocupa a mesma linha que o "e mais 1".
  const shown = entries.length === MAX_ENTRIES + 1 ? entries.length : MAX_ENTRIES;
  return [{ title, entries: entries.slice(0, shown), more: Math.max(0, entries.length - shown) }];
}

function entry(target: Reference, references: ReferenceIndex, note: string | null): PreviewEntry {
  return { target, resolved: references.find(target), name: references.name(target), note };
}

function names(kind: string, extIds: string[], references: ReferenceIndex): string[] {
  return extIds.map((extId) => references.name({ kind, extId }));
}

function base(kind: PreviewKind, document: { extId: string; name: string | null; summary: string | null; description: string | null; media: ItemDocument["media"] }): PreviewModel {
  return {
    name: document.name ?? document.extId,
    iconMediaId: currentMedia(document.media, "icon"),
    iconKind: kind,
    bannerMediaId: null,
    color: COLORS[kind],
    subtitle: "",
    rarity: null,
    stats: [],
    highlights: [],
    moreStats: 0,
    text: shortText(document),
    sections: [],
    price: null,
  };
}

function withRarity(model: PreviewModel, code: string | null, context: PreviewContext): PreviewModel {
  if (!code) return model;
  const rarity = context.rarities.find((each) => each.code === code);
  return { ...model, rarity: rarity?.name ?? code, color: rarity?.color || model.color };
}

function itemModel({ document: item, references: list }: Details<ItemDocument, ItemRelated>, context: PreviewContext): PreviewModel {
  const references = new ReferenceIndex(list);
  const type = item.attributes.item_type;
  const level = item.level ?? LEVEL_KEYS.map((key) => item.attributes[key]).find((value) => typeof value === "number") ?? null;
  const price = item.baseSellPrice ?? item.baseBuyPrice;
  return withRarity(
    {
      ...base("item", item),
      ...attributeLines(item.attributes, context),
      subtitle: join([typeof type === "string" ? type : names("category", item.categories.slice(0, 2), references).join(", "), level !== null && `Nível ${level}`]),
      price:
        price === null
          ? null
          : { amount: price, currency: item.currency ? (references.find(item.currency) ?? null) : null, label: item.baseSellPrice === null ? "Compra" : null },
    },
    item.rarityCode,
    context,
  );
}

function entityModel({ document: entity, related, references: list }: Details<EntityDocument, EntityRelated>, context: PreviewContext): PreviewModel {
  const references = new ReferenceIndex(list);
  const { rank, level_max: top } = entity.attributes;
  const level = entity.level === null ? null : typeof top === "number" && top > entity.level ? `Nível ${entity.level}–${top}` : `Nível ${entity.level}`;
  const lines = attributeLines(entity.attributes, context);
  // O mesmo item pode cair em mais de uma condição; no resumo, uma vez, pela maior chance.
  const drops = new Map<string, EntityDocument["drops"][number]>();
  [...entity.drops]
    .sort((a, b) => Number(Boolean(a.condition)) - Number(Boolean(b.condition)) || (b.chance ?? 0) - (a.chance ?? 0))
    .forEach((drop) => {
      const key = `${drop.target.kind ?? ""}:${drop.target.extId}`;
      if (!drops.has(key)) drops.set(key, drop);
    });
  const points = plural(related.spawnPoints.total, "ponto no mapa", "pontos no mapa");
  return withRarity(
    {
      ...base("entity", entity),
      ...lines,
      stats: [...lines.stats, ...(entity.respawnDelayMinutes ? [{ value: formatDuration(Math.round(entity.respawnDelayMinutes * 60)), label: "para renascer" }] : []), ...(points ? [points] : [])],
      subtitle: join([typeof rank === "string" ? rank : names("category", entity.categories.slice(0, 2), references).join(", "), level]),
      sections: section(
        "Larga",
        [...drops.values()].map((drop) =>
          entry(
            drop.target,
            references,
            join([
              drop.amount > 1 || drop.maxAmount ? `${formatRange(drop.amount, drop.maxAmount)}x` : null,
              drop.chance !== null ? formatChance(drop.chance) : null,
              drop.condition,
            ]) || null,
          ),
        ),
      ),
    },
    entity.rarityCode,
    context,
  );
}

function locationModel({ document: location, related, references: list }: Details<LocationDocument, LocationRelated>): PreviewModel {
  const references = new ReferenceIndex(list);
  const points = related.spawnPoints;
  // Ocupantes distintos, os que têm mais pontos primeiro.
  const occupants = new Map<string, { target: Reference; count: number }>();
  points.content.forEach((point) =>
    point.occupants.forEach(({ target }) => {
      const key = `${target.kind ?? ""}:${target.extId}`;
      occupants.set(key, { target, count: (occupants.get(key)?.count ?? 0) + 1 });
    }),
  );
  // Com pontos além da primeira página, a contagem seria parcial: ficam só os nomes.
  const complete = points.total <= points.content.length;
  return {
    ...base("location", location),
    iconMediaId: currentMedia(location.media, "icon"),
    bannerMediaId: locationImage(location),
    subtitle: join([
      locationTypeLabel(location.locationType),
      location.parent ? references.name({ kind: "location", extId: location.parent }) : location.map ? references.name({ kind: "map", extId: location.map }) : null,
    ]),
    stats: [plural(points.total, "ponto no mapa", "pontos no mapa"), plural(related.children.total, "local dentro", "locais dentro")].filter(present),
    sections: section(
      "Contém",
      [...occupants.values()].sort((a, b) => b.count - a.count).map(({ target, count }) => entry(target, references, complete && count > 1 ? `×${count}` : null)),
    ),
  };
}

function recipeModel({ document: recipe, references: list }: Details<RecipeDocument, RecipeRelated>): PreviewModel {
  const references = new ReferenceIndex(list);
  const output = recipe.outputs[0];
  const product = output ? references.find(output.target) : undefined;
  const model = base("recipe", recipe);
  return {
    ...model,
    name: recipe.name ?? product?.name ?? recipe.extId,
    iconMediaId: model.iconMediaId ?? product?.iconMediaId ?? null,
    iconKind: product?.resolvedKind ?? "recipe",
    subtitle: join(["Receita", recipe.stations.map((station) => references.name(station)).join(", "), recipe.craftTimeSeconds ? formatDuration(recipe.craftTimeSeconds) : null]),
    sections: [
      ...section("Pede", recipe.inputs.map((input) => entry(input.target, references, join([`${formatAmount(input.amount)}x`, input.level !== null && `nível ${input.level}`, input.notConsumed && "não é gasto"])))),
      ...section("Produz", recipe.outputs.map((each) => entry(each.target, references, join([`${formatAmount(each.amount)}x`, each.level !== null && `nível ${each.level}`, each.chance !== null && formatChance(each.chance)])))),
    ],
  };
}

const APPLIES_TO: Record<CategoryDocument["appliesTo"], string> = {
  item: "Categoria de itens",
  entity: "Categoria de entidades",
  both: "Categoria",
  location: "Categoria de locais",
};

function categoryModel({ document: category, related }: Details<CategoryDocument, CategoryRelated>): PreviewModel {
  return {
    ...base("category", category),
    subtitle: APPLIES_TO[category.appliesTo] ?? "Categoria",
    stats: [plural(related.items.total, "item", "itens"), plural(related.entities.total, "entidade", "entidades"), plural(related.shops.total, "loja", "lojas")].filter(present),
  };
}

function eventModel({ document: event, related }: Details<EventDocument, EventRelated>): PreviewModel {
  const period = [event.periodStart, event.periodEnd].map((date) => (date ? formatDate(date) : null));
  return {
    ...base("event", event),
    subtitle: join(["Evento", period[0] && period[1] ? `${period[0]} a ${period[1]}` : period[0] ? `desde ${period[0]}` : period[1] ? `até ${period[1]}` : null]),
    stats: [plural(related.items.total, "item", "itens"), plural(related.entities.total, "entidade", "entidades"), plural(related.recipes.total, "receita", "receitas"), plural(related.shops.total, "loja", "lojas")].filter(present),
  };
}

function shopModel({ document: shop, related, references: list }: Details<ShopDocument, ShopRelated>): PreviewModel {
  const references = new ReferenceIndex(list);
  const npc: Reference | null = shop.npc ? { kind: "entity", extId: shop.npc } : null;
  const model = base("shop", shop);
  const items = related.categories.content.flatMap((category) => category.items);
  return {
    ...model,
    iconMediaId: model.iconMediaId ?? (npc ? references.find(npc)?.iconMediaId : null) ?? null,
    subtitle: join(["Loja", npc && references.name(npc)]),
    sections: section(
      "Vende",
      items.map((item) => entry(item.target, references, item.price !== null ? `${formatAmount(item.price)}${item.currency ? ` ${references.name(item.currency)}` : ""}` : null)),
    ),
  };
}

function collectionModel({ document: collection, related }: Details<CollectionDocument, CollectionRelated>): PreviewModel {
  const groups = related.groups.content;
  const members = groups.reduce((total, group) => total + group.members.length, 0);
  return {
    ...base("collection", collection),
    subtitle: "Conjunto",
    stats: [plural(members, "conteúdo para reunir", "conteúdos para reunir"), plural(related.groups.total, "grupo", "grupos")].filter(present),
  };
}

/** O resumo de um conteúdo a partir do detalhe dele. */
export function previewModel(kind: PreviewKind, details: Details<unknown, unknown>, context: PreviewContext): PreviewModel {
  switch (kind) {
    case "item":
      return itemModel(details as Details<ItemDocument, ItemRelated>, context);
    case "entity":
      return entityModel(details as Details<EntityDocument, EntityRelated>, context);
    case "location":
      return locationModel(details as Details<LocationDocument, LocationRelated>);
    case "recipe":
      return recipeModel(details as Details<RecipeDocument, RecipeRelated>);
    case "category":
      return categoryModel(details as Details<CategoryDocument, CategoryRelated>);
    case "event":
      return eventModel(details as Details<EventDocument, EventRelated>);
    case "shop":
      return shopModel(details as Details<ShopDocument, ShopRelated>);
    case "collection":
      return collectionModel(details as Details<CollectionDocument, CollectionRelated>);
  }
}
