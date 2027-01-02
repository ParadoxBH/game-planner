import { apiRequest } from "./http";
import { and, type ListingSchema, type QueryGroup, type QuerySchema } from "./query";
import type { LayoutNode, MapFilterLayout } from "../domain/mapLayout/layout";

export type { LayoutNode, MapFilterLayout } from "../domain/mapLayout/layout";

/** Página máxima aceita pela API. */
export const MAX_PAGE_SIZE = 200;

/** Referência textual a outro conteúdo. `kind` ausente quando a origem não diz o tipo. */
export interface Reference {
  kind?: string | null;
  extId: string;
}

/** Referência como texto, para parâmetro ou valor de filtro: "tipo:id", ou só "id" quando o tipo não é conhecido. */
export function referenceParam(target: Reference): string {
  return target.kind ? `${target.kind}:${target.extId}` : target.extId;
}

/** `map`: fundo de mapa, enviado com a variante `large`. */
export type MediaUsage = "icon" | "capsule" | "thumbnail" | "banner" | "screenshot" | "map" | "minimap" | "poi" | "secret" | "entrance" | "interior" | "layout" | "route" | "artwork";

export interface MediaLink {
  usage: MediaUsage;
  mediaId: string;
  /** Texto livre sobre a imagem. */
  description?: string | null;
  addedBy?: string;
  addedAt?: string;
}

export interface ContentMeta {
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
}

/** Referência citada, com nome e ícone. `resolvedKind` nulo quando o alvo não está cadastrado. */
export interface ResolvedReference {
  kind: string | null;
  extId: string;
  resolvedKind: string | null;
  name: string | null;
  iconMediaId: string | null;
  /** Nível e raridade do item ou entidade, nas referências de detalhe e de listagem. */
  level?: number | null;
  rarityCode?: string | null;
}

export interface ContentPage<T> {
  content: T[];
  /** Começa em 0. */
  page: number;
  size: number;
  total: number;
  totalPages: number;
  /** Só quando a listagem pede references. */
  references?: ResolvedReference[];
}

interface ContentBase {
  extId: string;
  name: string | null;
  summary: string | null;
  description: string | null;
  media: MediaLink[];
  meta: ContentMeta;
}

export type AttributeValue = number | string | boolean;

export interface ItemDocument extends ContentBase {
  name: string;
  rarityCode: string | null;
  level: number | null;
  baseBuyPrice: number | null;
  baseSellPrice: number | null;
  currency: Reference | null;
  variantOf: string | null;
  categories: string[];
  events: string[];
  attributes: Record<string, AttributeValue>;
}

/** Como comparar o nível do alvo com o exigido: igual, no mínimo ou no máximo. */
export type LevelOperator = "exact" | "min" | "max";

/** Ingrediente de receita ou requisito de entidade. */
export interface Requirement {
  target: Reference;
  amount: number;
  notConsumed: boolean;
  /** Nível exigido do alvo; null, qualquer nível serve. */
  level: number | null;
  levelOperator: LevelOperator | null;
}

export interface Drop {
  target: Reference;
  chance: number | null;
  amount: number;
  maxAmount: number | null;
  /** Quando a entrada vale, ex.: "Modo heroico"; null, sempre. */
  condition: string | null;
}

export interface Occupant {
  target: Reference;
  chance: number | null;
  amount: number | null;
  maxAmount: number | null;
  /** Nível em que o alvo está ali, ex.: a forja nível 4; null, sem nível. */
  level: number | null;
}

export interface EntityDocument extends ContentBase {
  name: string;
  rarityCode: string | null;
  level: number | null;
  respawnDelayMinutes: number | null;
  baseBuyPrice: number | null;
  baseSellPrice: number | null;
  variantOf: string | null;
  categories: string[];
  events: string[];
  attributes: Record<string, AttributeValue>;
  requirements: Requirement[];
  drops: Drop[];
}

export interface RecipeOutput {
  target: Reference;
  amount: number;
  chance: number | null;
  level: number | null;
}

export interface RecipeUnlock {
  type: string;
  target: Reference | null;
  value: string | null;
}

/** Bancada exigida pela receita; `level` é o nível mínimo, quando o jogo tem bancada que sobe. */
export interface RecipeStation {
  /** "entity" (bancada construída) ou "item" (ferramenta que se segura, ex.: o martelo do Valheim). */
  kind: string;
  extId: string;
  level: number | null;
}

/** add soma, percent soma a porcentagem do valor atual, set fixa o valor. */
export type ModifierOperation = "add" | "percent" | "set";

/**
 * O que a receita muda num atributo de um item. `target` nulo é o item que a receita melhora (o produto que também
 * entra como ingrediente), senão o primeiro produto.
 */
export interface RecipeModifier {
  target: Reference | null;
  attribute: string;
  operation: ModifierOperation;
  value: AttributeValue;
}

export interface RecipeDocument extends ContentBase {
  craftTimeSeconds: number | null;
  stations: RecipeStation[];
  inputs: Requirement[];
  outputs: RecipeOutput[];
  unlock: RecipeUnlock[];
  /** Ausente em respostas antigas. */
  modifiers?: RecipeModifier[];
  events: string[];
}

export interface ShopItem {
  target: Reference;
  /** Tamanho do pacote; nulo = avulso. */
  quantity: number | null;
  purchaseLimit: number | null;
  price: number | null;
  currency: Reference | null;
  resetType: string | null;
  rarityCode: string | null;
}

export interface ShopCategoryDocument extends ContentBase {
  name: string;
  shop: string | null;
  resetType: string | null;
  events: string[];
  items: ShopItem[];
}

export interface ShopDocument extends ContentBase {
  name: string;
  npc: string | null;
  resetType: string | null;
  categories: string[];
  events: string[];
}

/**
 * Condição para o ponto valer. Tipos diferentes valem juntos (E); linhas do mesmo tipo, basta uma
 * (OU) — é assim que se expressa conjunto. `negated` inverte a linha; a faixa é inclusiva e `null`
 * é "sem limite". O vocabulário está em doc/spawn_and_spatial.md.
 */
export interface SpawnCondition {
  type: string;
  value: string | null;
  target: Reference | null;
  min: number | null;
  max: number | null;
  negated: boolean | null;
}

export interface SpawnPointDocument extends ContentBase {
  map: string | null;
  location: string | null;
  /** WKT em coordenadas de jogo, com ou sem Z. */
  position: string | null;
  respawnMode: string | null;
  respawnDelayMinutes: number | null;
  occupants: Occupant[];
  drops: Drop[];
  conditions: SpawnCondition[];
  events: string[];
}

/** Uma ponta do atalho: o mapa e o ponto nele, em WKT de coordenadas de jogo. */
export interface ShortcutEnd {
  map: string;
  position: string;
}

/**
 * Atalho: leva da origem ao destino, no mesmo mapa ou em outro. Com `bidirectional`, também do destino
 * de volta à origem. `requirements` é o que se precisa ter a cada uso (a passagem é gasta, a chave não);
 * `unlock`, o que libera o atalho (quest, chefe derrotado).
 */
export interface ShortcutDocument extends ContentBase {
  origin: ShortcutEnd;
  destination: ShortcutEnd;
  bidirectional: boolean;
  requirements: Requirement[];
  unlock: RecipeUnlock[];
  events: string[];
}

export interface Reward {
  target: Reference;
  amount: number;
}

export interface RedemptionCodeDocument extends ContentBase {
  addedOn: string | null;
  expiresOn: string | null;
  rewards: Reward[];
}

export interface CollectionGroupDocument extends ContentBase {
  name: string;
  collections: string[];
  members: Reference[];
  events: string[];
  /** Posição do grupo dentro do conjunto; null, vai para o fim, em ordem alfabética. */
  ordinal: number | null;
}

export interface CategoryDocument extends ContentBase {
  name: string;
  /** location: agrupa locais do mapa (todos os rios, por exemplo). */
  appliesTo: "item" | "entity" | "both" | "location";
  /** Categoria principal: abre a listagem de itens e entidades e o menu; as demais são sub-categorias. */
  primary: boolean;
  events: string[];
}

export interface EventDocument extends ContentBase {
  name: string;
  /** Tipo do evento, ex.: season, clima; padrão "event". */
  eventType: string;
  /** Datas ISO (aaaa-mm-dd), inclusivas. */
  periodStart: string | null;
  periodEnd: string | null;
}

export interface CollectionDocument extends ContentBase {
  name: string;
  events: string[];
}

/** Retângulo em coordenadas de jogo. */
export interface MapBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Faixa de tiles que cobre o mapa no zoom `z`, e os zooms em que há tile. */
export interface MapTiles {
  z: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  minZoom: number | null;
  maxZoom: number | null;
}

export interface MapDocument extends ContentBase {
  name: string;
  mapType: "single" | "layered" | "tile" | "procedural";
  /** Caminho ou URL da imagem única. */
  imageUrl: string | null;
  /** Caminho ou URL das camadas ({layer}) ou dos tiles ({z}, {x}, {y}). */
  urlPattern: string | null;
  layers: number | null;
  bounds: MapBounds | null;
  minZoom: number | null;
  maxZoom: number | null;
  tiles: MapTiles | null;
  gridSize: number | null;
  /** Quartos de volta do norte do mapa, de 0 a 3. */
  rotate: number | null;
  defaultView: string | null;
  availableViews: string[];
  defaultFilters: { types: string[]; categories: string[]; entities: string[] };
  /** Eventos de clima que acontecem no mapa. */
  weathers: string[];
  events: string[];
}

export interface MarkerOccupant {
  kind: string | null;
  extId: string;
  name: string | null;
  iconMediaId: string | null;
  chance: number | null;
  categories: string[];
  /** Respawn da entidade, em minutos. */
  respawnDelayMinutes: number | null;
  /** Nível em que o ocupante está ali. */
  level: number | null;
  /** Nível, raridade e eventos do item ou entidade. */
  contentLevel?: number | null;
  rarityCode?: string | null;
  events?: string[];
  /** Só as chaves pedidas em `attributes` (as que o layout do filtro do mapa usa). */
  attributes?: Record<string, string | number | boolean | null>;
}

/** Ponto de spawn compacto para desenhar no mapa. */
export interface MapMarker {
  extId: string;
  name: string | null;
  /** WKT em coordenadas de jogo. */
  position: string;
  location: string | null;
  respawnMode: string | null;
  /** O do ponto ou, sem ele, o do primeiro ocupante que tem. */
  respawnDelayMinutes: number | null;
  iconMediaId: string | null;
  occupants: MarkerOccupant[];
  events: string[];
  /** Só vem de /rules, ou de /query com conditions=true. */
  conditions?: SpawnCondition[];
}

export interface MapMarkers {
  content: MapMarker[];
  total: number;
  /** Ficou ponto de fora por causa do limite. */
  truncated: boolean;
}

/**
 * Regra de surgimento: o mesmo formato compacto do marcador, mas sem exigir posição e sempre com as
 * condições. É o que o mundo procedural tem — regra por bioma, sem coordenada.
 */
export interface SpawnRule extends Omit<MapMarker, "position" | "conditions"> {
  position: string | null;
  conditions: SpawnCondition[];
}

export interface SpawnRules {
  content: SpawnRule[];
  total: number;
  truncated: boolean;
}

export interface SearchHit {
  kind: string;
  extId: string;
  name: string | null;
  iconMediaId: string | null;
}

export interface LocationDocument extends ContentBase {
  locationType: string | null;
  parent: string | null;
  map: string | null;
  /** WKT em coordenadas de jogo. */
  area: string | null;
  /** Agrupa locais do mesmo tipo para as regras "em locais da categoria" (location_category). */
  categories: string[];
  events: string[];
}

export interface Details<D, R> {
  kind: string;
  document: D;
  related: R;
  references: ResolvedReference[];
  /** Itens e entidades de cada categoria usada como ingrediente ou produto. */
  categoryMembers: Record<string, ResolvedReference[]>;
}

/** Relações do detalhe de item. Cada uma traz até 200 documentos e o total. */
export interface ItemRelated {
  /** Só fabricações: as melhorias do item vêm em `upgrades`, e as que usam o item, em `usedInUpgrades`. */
  producedBy: ContentPage<RecipeDocument>;
  usedIn: ContentPage<RecipeDocument>;
  /** Receitas que sobem o próprio item de nível. */
  upgrades: ContentPage<RecipeDocument>;
  /** Melhorias de outros itens que gastam este. */
  usedInUpgrades: ContentPage<RecipeDocument>;
  /** Fabricações que mudam atributos do item sem subir o nível (acessório, pente). */
  modifiedBy: ContentPage<RecipeDocument>;
  /** Melhorias curinga pela categoria do item: sobem mais um nível, sem limite (Altar Ancestral do Valheim). */
  categoryUpgrades: ContentPage<RecipeDocument>;
  /** Receitas que o item ensina: a fórmula, o esquema. */
  unlocks: ContentPage<RecipeDocument>;
  droppedBy: ContentPage<EntityDocument>;
  dropPoints: ContentPage<SpawnPointDocument>;
  spawnPoints: ContentPage<SpawnPointDocument>;
  /** Pontos em que se usa o item para algo aparecer: a pedra de invocação, a isca. */
  usePoints: ContentPage<SpawnPointDocument>;
  soldIn: ContentPage<ShopCategoryDocument>;
  requiredBy: ContentPage<EntityDocument>;
  rewardOf: ContentPage<RedemptionCodeDocument>;
  collectionGroups: ContentPage<CollectionGroupDocument>;
  variants: ContentPage<ItemDocument>;
}

/** Relações do detalhe de entidade. */
export interface EntityRelated {
  producedBy: ContentPage<RecipeDocument>;
  usedIn: ContentPage<RecipeDocument>;
  /** Receitas em que a entidade é bancada. */
  craftedHere: ContentPage<RecipeDocument>;
  droppedBy: ContentPage<EntityDocument>;
  spawnPoints: ContentPage<SpawnPointDocument>;
  soldIn: ContentPage<ShopCategoryDocument>;
  requiredBy: ContentPage<EntityDocument>;
  /** Lojas em que a entidade é o NPC. */
  shops: ContentPage<ShopDocument>;
  rewardOf: ContentPage<RedemptionCodeDocument>;
  collectionGroups: ContentPage<CollectionGroupDocument>;
  variants: ContentPage<EntityDocument>;
}

/** Relações do detalhe de local. */
export interface LocationRelated {
  /** Pontos ligados ao local pelo código e os que têm a posição dentro da área dele. */
  spawnPoints: ContentPage<SpawnPointDocument>;
  /** Locais dentro deste. */
  children: ContentPage<LocationDocument>;
}

/** Relações do detalhe de receita. */
export interface RecipeRelated {
  soldIn: ContentPage<ShopCategoryDocument>;
  rewardOf: ContentPage<RedemptionCodeDocument>;
}

/** Relações do detalhe de categoria. */
export interface CategoryRelated {
  items: ContentPage<ItemDocument>;
  entities: ContentPage<EntityDocument>;
  shops: ContentPage<ShopDocument>;
  /** Receitas cujo produto é a categoria. */
  producedBy: ContentPage<RecipeDocument>;
  /** Receitas que aceitam qualquer membro da categoria como ingrediente. */
  usedIn: ContentPage<RecipeDocument>;
}

/** Relações do detalhe de evento: tudo que pertence a ele. */
export interface EventRelated {
  items: ContentPage<ItemDocument>;
  entities: ContentPage<EntityDocument>;
  categories: ContentPage<CategoryDocument>;
  recipes: ContentPage<RecipeDocument>;
  shops: ContentPage<ShopDocument>;
  shopCategories: ContentPage<ShopCategoryDocument>;
  maps: ContentPage<MapDocument>;
  /** Mapas em que o evento é um dos climas. */
  mapsWithWeather: ContentPage<MapDocument>;
  locations: ContentPage<LocationDocument>;
  spawnPoints: ContentPage<SpawnPointDocument>;
  collections: ContentPage<CollectionDocument>;
  collectionGroups: ContentPage<CollectionGroupDocument>;
}

/** Relações do detalhe de coleção. */
export interface CollectionRelated {
  /** Grupos da coleção, cada um com os membros. */
  groups: ContentPage<CollectionGroupDocument>;
}

/** Relações do detalhe de loja. */
export interface ShopRelated {
  /** Categorias da loja, cada uma com os itens à venda. */
  categories: ContentPage<ShopCategoryDocument>;
}

export type CraftSource = "recipe" | "shop" | "price" | "base" | "stock" | "category" | "cycle";

/** Nó da árvore de crafting calculada no servidor. Campos ausentes não se aplicam ao nó. */
export interface CraftTreeNode {
  target: Reference;
  name?: string;
  iconMediaId?: string;
  /** O que o pai pede. */
  amount: number;
  /** Quanto disso veio do que sobrou antes na árvore. */
  fromStock?: number;
  /** O que este nó produziu ou comprou além do pedido. */
  leftover?: number;
  notConsumed?: boolean;
  source: CraftSource;
  /** Categoria de onde este alvo foi escolhido. */
  category?: string;
  options?: ResolvedReference[];
  recipe?: {
    extId: string;
    name?: string;
    batches: number;
    produced: number;
    craftTimeSeconds?: number;
    stations: ResolvedReference[];
  };
  /** Receitas que produzem o alvo. */
  alternatives?: string[];
  buyable?: boolean;
  purchase?: {
    shopCategory: string;
    shop?: string;
    packs: number;
    packSize: number;
    price: number;
    currency?: Reference;
    cost: number;
    purchaseLimit?: number;
    resetType?: string;
  };
  price?: { unitPrice: number; currency?: Reference; cost: number };
  children?: CraftTreeNode[];
}

export interface CraftAmount {
  target: Reference;
  name: string | null;
  iconMediaId: string | null;
  amount: number;
}

export interface CurrencyAmount {
  /** Ausente: preço sem moeda informada. */
  currency?: Reference;
  name?: string;
  iconMediaId?: string;
  amount: number;
}

export interface CraftTotals {
  /** Gasto por moeda. */
  costs: CurrencyAmount[];
  baseResources: CraftAmount[];
  tools: CraftAmount[];
  leftovers: CraftAmount[];
  purchases: {
    target: Reference;
    name?: string;
    shopCategory: string;
    shop?: string;
    packs: number;
    cost: number;
    currency?: Reference;
  }[];
  recipes: { extId: string; name: string | null; batches: number }[];
  stations: ResolvedReference[];
  craftTimeSeconds: number;
  openCategories: CraftAmount[];
  cycles: Reference[];
  costWithoutCurrency?: number;
}

export interface CraftingTree {
  root: CraftTreeNode;
  totals: CraftTotals;
}

/** Vários alvos numa árvore só: as sobras de um servem ao próximo. */
export interface CraftingPlan {
  roots: CraftTreeNode[];
  totals: CraftTotals;
  /** Venda dos alvos pelo preço base, por moeda. */
  revenue: CurrencyAmount[];
}

/** Alvo e quantidade, no pedido do plano de coleta. */
export interface GatheringQuantity {
  target: Reference;
  amount: number;
}

/** Receita feita só com Meus itens; `consumed` é o que ela gasta direto de lá. */
export interface GatheringCraft {
  recipe: string;
  name: string | null;
  batches: number;
  stations: ResolvedReference[];
  consumed: CraftAmount[];
}

/**
 * `owned`: quanto do próprio alvo o jogador já tem; `crafted`: quanto sai das receitas feitas com o
 * resto de Meus itens; `missing`: o que falta coletar. `crafts` na ordem em que são feitas.
 */
export interface GatheringTarget {
  target: Reference;
  name: string | null;
  iconMediaId: string | null;
  needed: number;
  owned: number;
  crafted: number;
  missing: number;
  crafts: GatheringCraft[];
}

/** `used`: o que sai de Meus itens, somando todos os alvos; `leftovers`: o que as receitas produzem além. */
export interface GatheringPlan {
  targets: GatheringTarget[];
  used: CraftAmount[];
  leftovers: CraftAmount[];
}

/** Rentabilidade de um lote (ou pacote, sem receita) de um produto. Campos ausentes não se aplicam. */
export interface CraftProfit {
  target: Reference;
  name?: string;
  iconMediaId?: string;
  recipe?: string;
  /** Quanto o lote produz. */
  produced: number;
  /** Tempo de um lote da receita do alvo. */
  craftTimeSeconds?: number;
  /** Moeda em que custo, venda e lucro se comparam; ausente quando não há moeda informada. */
  currency?: ResolvedReference;
  /** Ausente quando o custo tem mais de uma moeda. */
  unitCost?: number;
  sellPrice?: number;
  profit?: number;
  profitPerHour?: number;
  steps: number;
  costs: CurrencyAmount[];
  stations: ResolvedReference[];
  baseResources: CraftAmount[];
  purchases: CraftTotals["purchases"];
  /** Categoria em aberto, ciclo ou árvore grande demais: o custo é parcial. */
  incomplete?: boolean;
}

export interface ProfitQuery {
  search?: string;
  /** Só o que tem tempo de receita. */
  timed?: boolean;
  /** name, profit, unitCost, sellPrice, craftTimeSeconds, profitPerHour ou steps; "-" na frente para decrescente. */
  sort?: string;
  page?: number;
  size?: number;
}

export interface GameInfo {
  id: string;
  name: string;
  summary: string | null;
  description: string | null;
  status: string;
  readPolicy: string;
  writePolicy: string;
  dailyResetTime: string | null;
  weeklyResetDay: number | null;
  media: MediaLink[];
}

export type GameStatus = "draft" | "published" | "coming_soon";

/** Jogo novo: nasce como rascunho, de leitura pública e escrita só de membros; o resto vem no PATCH. */
export interface GameCreate {
  /** 2 a 64 caracteres entre minúsculas, números, hífen ou sublinhado. Não muda depois. */
  id: string;
  name: string;
  summary?: string;
  description?: string;
}

export interface GamePatch {
  name?: string;
  summary?: string;
  description?: string;
  status?: GameStatus;
  readPolicy?: "public" | "members";
  writePolicy?: "community" | "members";
  /** "HH:mm". */
  dailyResetTime?: string;
  /** 0 = domingo ... 6 = sábado. */
  weeklyResetDay?: number;
  media?: { usage: MediaUsage; mediaId: string }[];
}

export interface Rarity {
  code: string;
  name: string;
  color: string;
  ordinal: number;
}

export interface AttributeDefinition {
  key: string;
  label: string;
  dataType: "number" | "text" | "boolean";
  unit: string | null;
  /** Seção em que aparece no detalhe e no filtro (Dano, Comida...); nulo cai em "Outros". */
  group: string | null;
  ordinal: number;
  /** Atributo que este aumenta a cada nível do item (damage_per_level_slash → damage_slash); nulo, nenhum. */
  levelIncrementOf: string | null;
  /** Valores de texto no idioma da página, pelo valor gravado; só os que têm tradução. Filtro e edição usam o gravado. */
  valueLabels?: Record<string, string>;
}

/** Uma chave de atributo usada no jogo, definida ou não: quantos itens e entidades a têm e se todo valor é número. */
export interface AttributeUsage {
  key: string;
  items: number;
  entities: number;
  numeric: boolean;
}

/** Resultado do lote: quantos documentos entraram em cada situação. */
export interface BulkResult {
  created: number;
  updated: number;
  unchanged: number;
}

export type ContentResource =
  | "items"
  | "entities"
  | "categories"
  | "events"
  | "recipes"
  | "shops"
  | "shop-categories"
  | "maps"
  | "locations"
  | "spawn-points"
  | "collections"
  | "collection-groups"
  | "codes"
  | "shortcuts";

/**
 * Listagem: o filtro (QueryJson, montado com and/or/rule de ./query), a página e a ordenação. Os campos que
 * cada tipo aceita vêm de contentApi.queryFields.
 */
export interface ListQuery {
  /** Sem filtro, lista tudo. */
  where?: QueryGroup;
  /** Começa em 0. */
  page?: number;
  size?: number;
  /** Com "-" na frente para decrescente, ex.: "-updatedAt". */
  sort?: string;
  /** Traz junto toda referência citada pelos documentos, já com nome e ícone. */
  references?: boolean;
}

/** limit dos marcadores e as chaves de atributo que os ocupantes devem trazer. */
function markerParams(attributes: string[]): string {
  const params = new URLSearchParams({ limit: "10000" });
  attributes.forEach((key) => params.append("attributes", key));
  return params.toString();
}

function gamePath(gameId: string): string {
  return `/games/${encodeURIComponent(gameId)}`;
}

/** Página, ordenação e references vão na URL; o filtro, no corpo. */
function pageString(query: ListQuery): string {
  const params = new URLSearchParams();
  if (query.page !== undefined) params.set("page", String(query.page));
  if (query.size !== undefined) params.set("size", String(query.size));
  if (query.sort) params.set("sort", query.sort);
  if (query.references) params.set("references", "true");
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const contentApi = {
  /** POST, porque o filtro vai no corpo; é leitura, aberta sem login como as demais. */
  list<T>(gameId: string, resource: ContentResource, query: ListQuery, signal?: AbortSignal) {
    return apiRequest<ContentPage<T>>(`${gamePath(gameId)}/${resource}/query${pageString(query)}`, {
      method: "POST",
      body: query.where ?? and(),
      signal,
    });
  },

  /** A listagem inteira, página por página. Para conjuntos limitados por um filtro, como os locais de um mapa. */
  async listAll<T>(gameId: string, resource: ContentResource, query: Omit<ListQuery, "page" | "size" | "references">, signal?: AbortSignal): Promise<T[]> {
    const page = (number: number) => contentApi.list<T>(gameId, resource, { ...query, page: number, size: MAX_PAGE_SIZE }, signal);
    const first = await page(0);
    const others = await Promise.all(Array.from({ length: Math.max(first.totalPages - 1, 0) }, (_, index) => page(index + 1)));
    return [first, ...others].flatMap((each) => each.content);
  },

  /** Busca e filtros de tela da listagem, com as opções do jogo: o que a barra acima da lista desenha. */
  listingFilters(gameId: string, resource: ContentResource, signal?: AbortSignal) {
    return apiRequest<ListingSchema>(`${gamePath(gameId)}/${resource}/query/filters`, { signal });
  },

  /** Campos que o filtro da listagem aceita (nome, tipo, operadores, opções) e chaves de ordenação. */
  queryFields(gameId: string, resource: ContentResource, signal?: AbortSignal) {
    return apiRequest<QuerySchema>(`${gamePath(gameId)}/${resource}/query/fields`, { signal });
  },

  get<T>(gameId: string, resource: ContentResource, extId: string, signal?: AbortSignal) {
    return apiRequest<T>(`${gamePath(gameId)}/${resource}/${encodeURIComponent(extId)}`, { signal });
  },

  /** O documento com os textos como foram cadastrados, para editar. */
  getOriginal<T>(gameId: string, resource: ContentResource, extId: string, signal?: AbortSignal) {
    return apiRequest<T>(`${gamePath(gameId)}/${resource}/${encodeURIComponent(extId)}`, { signal, original: true });
  },

  /**
   * Os documentos com nome e textos originais, para regravar o que veio de uma tela traduzida e não teve texto editado.
   * Quem ainda não existe volta como veio.
   */
  async withOriginalTexts<T extends { extId: string }>(gameId: string, resource: ContentResource, documents: T[]): Promise<T[]> {
    const texts = new Map<string, object>();
    for (let page = 0, pages = 1; page < pages; page++) {
      const path = `${gamePath(gameId)}/${resource}/query${pageString({ page, size: MAX_PAGE_SIZE })}`;
      const result = await apiRequest<ContentPage<ContentBase>>(path, { method: "POST", body: and(), original: true });
      pages = result.totalPages;
      result.content.forEach(({ extId, name, summary, description }) => texts.set(extId, { name, summary, description }));
    }
    return documents.map((document) => ({ ...document, ...texts.get(document.extId) }));
  },

  /** Cria; 409 se o código já existe. `media` ausente deixa as imagens do código como estão. */
  create<T>(gameId: string, resource: ContentResource, document: object) {
    return apiRequest<T>(`${gamePath(gameId)}/${resource}`, { method: "POST", body: document });
  },

  /** Substitui o documento inteiro: campo ausente vira vazio, exceto `media`, que ausente fica como está. */
  put<T>(gameId: string, resource: ContentResource, extId: string, document: object) {
    return apiRequest<T>(`${gamePath(gameId)}/${resource}/${encodeURIComponent(extId)}`, { method: "PUT", body: document });
  },

  /** Lote numa transação só: cada documento é criado ou substituído inteiro, como no put. */
  putAll(gameId: string, resource: ContentResource, documents: object[]) {
    return apiRequest<BulkResult>(`${gamePath(gameId)}/${resource}`, { method: "PUT", body: documents });
  },

  remove(gameId: string, resource: ContentResource, extId: string) {
    return apiRequest<void>(`${gamePath(gameId)}/${resource}/${encodeURIComponent(extId)}`, { method: "DELETE" });
  },

  /**
   * Anexa uma imagem ao código, no fim do uso; a mais nova passa a ser a atual. Se já estava anexada, só troca a
   * descrição: ausente mantém a atual, vazia apaga.
   */
  addMedia(gameId: string, resource: ContentResource, extId: string, link: { usage: MediaUsage; mediaId: string; description?: string }) {
    return apiRequest<MediaLink[]>(`${gamePath(gameId)}/${resource}/${encodeURIComponent(extId)}/media`, {
      method: "POST",
      body: link,
    });
  },

  /** Desliga uma imagem do código; o arquivo continua no acervo de mídia. */
  removeMedia(gameId: string, resource: ContentResource, extId: string, link: { usage: MediaUsage; mediaId: string }) {
    const path = `${encodeURIComponent(extId)}/media/${encodeURIComponent(link.usage)}/${encodeURIComponent(link.mediaId)}`;
    return apiRequest<void>(`${gamePath(gameId)}/${resource}/${path}`, { method: "DELETE" });
  },

  /** O documento, os conteúdos ligados a ele e toda referência citada, já com nome e ícone. */
  details<D, R>(gameId: string, resource: ContentResource, extId: string, signal?: AbortSignal) {
    return apiRequest<Details<D, R>>(`${gamePath(gameId)}/${resource}/${encodeURIComponent(extId)}/details`, {
      signal,
    });
  },

  /**
   * Árvore de crafting. `target` é "tipo:id"; cada escolha é "category:x=item:y" (membro da
   * categoria) ou "item:x=buy|base|codigo_da_receita".
   */
  craftingTree(gameId: string, target: string, amount: number, choices: string[], signal?: AbortSignal) {
    const params = new URLSearchParams({ target, amount: String(amount) });
    choices.forEach((choice) => params.append("choices", choice));
    return apiRequest<CraftingTree>(`${gamePath(gameId)}/crafting-tree?${params}`, { signal });
  },

  /** Pontos de spawn de um mapa, compactos para desenhar; o filtro usa os campos de /spawn-points. */
  markers(gameId: string, mapId: string, where: QueryGroup, signal?: AbortSignal, attributes: string[] = []) {
    return apiRequest<MapMarkers>(`${gamePath(gameId)}/maps/${encodeURIComponent(mapId)}/spawn-points/query?${markerParams(attributes)}`, {
      method: "POST",
      body: where,
      signal,
    });
  },

  /**
   * As regras de um mapa: os mesmos pontos e filtros, mas sem exigir posição e já com as condições.
   * Uma requisição só — quem filtra depois é o avaliador, em memória.
   */
  spawnRules(gameId: string, mapId: string, where: QueryGroup, signal?: AbortSignal, attributes: string[] = []) {
    return apiRequest<SpawnRules>(`${gamePath(gameId)}/maps/${encodeURIComponent(mapId)}/spawn-points/rules?${markerParams(attributes)}`, {
      method: "POST",
      body: where,
      signal,
    });
  },

  /** Vários alvos numa árvore só, na ordem da lista; escolhas como na árvore. */
  craftingPlan(gameId: string, targets: { target: string; amount: number }[], choices: string[], signal?: AbortSignal) {
    const params = new URLSearchParams();
    targets.forEach(({ target, amount }) => {
      params.append("target", target);
      params.append("amount", String(amount));
    });
    choices.forEach((choice) => params.append("choices", choice));
    return apiRequest<CraftingPlan>(`${gamePath(gameId)}/crafting-plan?${params}`, { signal });
  },

  /** POST, porque Meus itens pode não caber na URL; é leitura, aberta sem login. */
  gatheringPlan(gameId: string, targets: GatheringQuantity[], owned: GatheringQuantity[], signal?: AbortSignal) {
    return apiRequest<GatheringPlan>(`${gamePath(gameId)}/gathering-plan`, {
      method: "POST",
      body: { targets, owned },
      signal,
    });
  },

  craftingProfits(gameId: string, query: ProfitQuery, signal?: AbortSignal) {
    const params = new URLSearchParams();
    if (query.search) params.set("search", query.search);
    if (query.timed) params.set("timed", "true");
    if (query.sort) params.set("sort", query.sort);
    if (query.page !== undefined) params.set("page", String(query.page));
    if (query.size !== undefined) params.set("size", String(query.size));
    return apiRequest<ContentPage<CraftProfit>>(`${gamePath(gameId)}/crafting-profits?${params}`, { signal });
  },
};

export const gameApi = {
  /** Jogos que o usuário atual pode ver. */
  list(signal?: AbortSignal) {
    return apiRequest<GameInfo[]>("/games", { signal });
  },

  /** Idiomas em que o jogo tem nomes traduzidos, pelo código, e quantos conteúdos em cada um. */
  translatedLocales(gameId: string, signal?: AbortSignal) {
    return apiRequest<{ locale: string; total: number }[]>(`${gamePath(gameId)}/translations`, { signal });
  },

  /** Quantos conteúdos o jogo tem de cada tipo, pelo código do tipo (item, entity, redemption_code...). */
  contentCounts(gameId: string, signal?: AbortSignal) {
    return apiRequest<Record<string, number>>(`${gamePath(gameId)}/content-counts`, { signal });
  },

  get(gameId: string, signal?: AbortSignal) {
    return apiRequest<GameInfo>(gamePath(gameId), { signal });
  },

  rarities(gameId: string, signal?: AbortSignal, original = false) {
    return apiRequest<Rarity[]>(`${gamePath(gameId)}/rarities`, { signal, original });
  },

  /** Cria o jogo; só platform_admin. Quem cria vira owner dele. */
  create(game: GameCreate) {
    return apiRequest<GameInfo>("/games", { method: "POST", body: game });
  },

  /** Dados, políticas e imagens do jogo; só owner. Campo ausente não muda; `media` presente substitui a lista toda. */
  patch(gameId: string, changes: GamePatch) {
    return apiRequest<GameInfo>(gamePath(gameId), { method: "PATCH", body: changes });
  },

  /** Cria ou substitui a raridade pelo código. Cor em hexadecimal (#RRGGBB ou #RRGGBBAA). */
  putRarity(gameId: string, rarity: Rarity) {
    const { code, ...body } = rarity;
    return apiRequest<Rarity>(`${gamePath(gameId)}/rarities/${encodeURIComponent(code)}`, { method: "PUT", body });
  },

  deleteRarity(gameId: string, code: string) {
    return apiRequest<void>(`${gamePath(gameId)}/rarities/${encodeURIComponent(code)}`, { method: "DELETE" });
  },

  /** Layouts do filtro do mapa: o do jogo (`default`) e os de mapas específicos. */
  mapLayouts(gameId: string, signal?: AbortSignal, original = false) {
    return apiRequest<MapFilterLayout[]>(`${gamePath(gameId)}/map-layouts`, { signal, original });
  },

  putMapLayout(gameId: string, scope: string, nodes: LayoutNode[]) {
    return apiRequest<MapFilterLayout>(`${gamePath(gameId)}/map-layouts/${encodeURIComponent(scope)}`, {
      method: "PUT",
      body: { nodes },
    });
  },

  deleteMapLayout(gameId: string, scope: string) {
    return apiRequest<void>(`${gamePath(gameId)}/map-layouts/${encodeURIComponent(scope)}`, { method: "DELETE" });
  },

  attributes(gameId: string, signal?: AbortSignal, original = false) {
    return apiRequest<AttributeDefinition[]>(`${gamePath(gameId)}/attributes`, { signal, original });
  },

  attributeUsage(gameId: string, signal?: AbortSignal) {
    return apiRequest<AttributeUsage[]>(`${gamePath(gameId)}/attributes/usage`, { signal });
  },

  putAttribute(gameId: string, definition: AttributeDefinition) {
    const { key, ...body } = definition;
    return apiRequest<AttributeDefinition>(`${gamePath(gameId)}/attributes/${encodeURIComponent(key)}`, { method: "PUT", body });
  },

  deleteAttribute(gameId: string, key: string) {
    return apiRequest<void>(`${gamePath(gameId)}/attributes/${encodeURIComponent(key)}`, { method: "DELETE" });
  },

  /** Busca por nome ou código em todos os tipos cadastrados; `kind` restringe a um tipo. */
  search(gameId: string, term: string, kind?: string, signal?: AbortSignal) {
    const params = new URLSearchParams({ q: term, limit: "20" });
    if (kind) params.set("kind", kind);
    return apiRequest<SearchHit[]>(`${gamePath(gameId)}/search?${params}`, { signal });
  },
};
