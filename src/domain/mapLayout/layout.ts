/**
 * Layout do filtro do mapa: a árvore de seções e grupos que o admin monta (backend
 * MapFilterLayoutController). Aqui só a interpretação, em TypeScript puro: onde cada ocupante cai.
 *
 * Regras de colocação:
 * - nó sem `match` é seção: deixa passar tudo para os filhos, mas não segura ninguém;
 * - nó com `match` é grupo: aceita o que casa todas as regras ou foi incluído à mão (excluído nunca);
 * - o filho só é testado se o pai aceitou; o ocupante fica no grupo mais fundo que o aceita, o primeiro na
 *   ordem da árvore (exclusivo, para as contagens baterem);
 * - quem não cabe em grupo nenhum vai para "Outros".
 */

export interface LayoutRef {
  kind: "item" | "entity";
  extId: string;
}

export type LayoutRule =
  | { type: "category" | "rarity" | "event"; values: string[] }
  | { type: "kind"; values: ("item" | "entity")[] }
  | { type: "level"; min?: number | null; max?: number | null }
  | { type: "attribute"; key: string; values?: string[] | null; min?: number | null; max?: number | null };

export interface LayoutMatch {
  rules: LayoutRule[];
  include: LayoutRef[];
  exclude: LayoutRef[];
}

export interface LayoutNode {
  id: string;
  label: string;
  iconMediaId?: string | null;
  /** Começa ligado; ausente é true. */
  defaultVisible?: boolean | null;
  match?: LayoutMatch | null;
  children: LayoutNode[];
}

export interface MapFilterLayout {
  /** `default` (o do jogo) ou o ext id do mapa. */
  scope: string;
  nodes: LayoutNode[];
  updatedBy?: string;
  updatedAt?: string;
}

export const DEFAULT_SCOPE = "default";
/** Id do grupo automático do que não coube em nenhum. */
export const OTHERS_ID = "__outros__";

/** O que a colocação precisa saber de um ocupante (MarkerOccupant tem tudo isso). */
export interface LayoutOccupant {
  kind: string | null;
  extId: string;
  categories: string[];
  /** Nível no ponto de spawn. */
  level?: number | null;
  /** Nível do item ou entidade. */
  contentLevel?: number | null;
  rarityCode?: string | null;
  events?: string[] | null;
  attributes?: Record<string, string | number | boolean | null> | null;
}

/** Nível usado pelas regras: o do ponto, se houver; senão o do conteúdo. */
export function occupantLevel(occupant: LayoutOccupant): number | null {
  return occupant.level ?? occupant.contentLevel ?? null;
}

function inRange(value: number, min?: number | null, max?: number | null): boolean {
  return (min == null || value >= min) && (max == null || value <= max);
}

export function matchesRule(rule: LayoutRule, occupant: LayoutOccupant): boolean {
  switch (rule.type) {
    case "category":
      return occupant.categories.some((category) => rule.values.includes(category));
    case "rarity":
      return occupant.rarityCode != null && rule.values.includes(occupant.rarityCode);
    case "event":
      return (occupant.events ?? []).some((event) => rule.values.includes(event));
    case "kind":
      return occupant.kind != null && (rule.values as string[]).includes(occupant.kind);
    case "level": {
      const level = occupantLevel(occupant);
      return level != null && inRange(level, rule.min, rule.max);
    }
    case "attribute": {
      const value = occupant.attributes?.[rule.key];
      if (value == null) return false;
      if (rule.values && rule.values.length > 0 && !rule.values.includes(String(value))) return false;
      if (rule.min != null || rule.max != null) {
        const number = typeof value === "number" ? value : Number(value);
        if (!Number.isFinite(number) || !inRange(number, rule.min, rule.max)) return false;
      }
      return true;
    }
    default:
      return false;
  }
}

function sameRef(ref: LayoutRef, occupant: LayoutOccupant): boolean {
  return ref.extId === occupant.extId && (occupant.kind == null || ref.kind === occupant.kind);
}

/** O nó aceita o ocupante? Seção (sem match) sempre aceita. */
export function nodeAccepts(node: LayoutNode, occupant: LayoutOccupant): boolean {
  const match = node.match;
  if (!match) return true;
  if (match.exclude.some((ref) => sameRef(ref, occupant))) return false;
  if (match.include.some((ref) => sameRef(ref, occupant))) return true;
  return match.rules.length > 0 && match.rules.every((rule) => matchesRule(rule, occupant));
}

/** O grupo onde o ocupante fica, ou null (vai para "Outros"). */
export function placeOccupant(nodes: LayoutNode[], occupant: LayoutOccupant): string | null {
  for (const node of nodes) {
    if (!nodeAccepts(node, occupant)) continue;
    const deeper = placeOccupant(node.children, occupant);
    if (deeper) return deeper;
    if (node.match) return node.id;
  }
  return null;
}

export interface Placement<T extends LayoutOccupant> {
  byNode: Map<string, T[]>;
  others: T[];
}

/** Coloca cada ocupante no seu grupo. A ordem de entrada se mantém dentro de cada grupo. */
export function placeOccupants<T extends LayoutOccupant>(nodes: LayoutNode[], occupants: T[]): Placement<T> {
  const byNode = new Map<string, T[]>();
  const others: T[] = [];
  occupants.forEach((occupant) => {
    const id = placeOccupant(nodes, occupant);
    if (id === null) others.push(occupant);
    else byNode.set(id, [...(byNode.get(id) ?? []), occupant]);
  });
  return { byNode, others };
}

/** O nó e todos os descendentes, em ordem. */
export function flattenNodes(nodes: LayoutNode[]): LayoutNode[] {
  return nodes.flatMap((node) => [node, ...flattenNodes(node.children)]);
}

/** Ids do nó e de todos os descendentes. */
export function subtreeIds(node: LayoutNode): string[] {
  return flattenNodes([node]).map((each) => each.id);
}

/** Chaves de atributo que as regras usam: o servidor só manda essas nos ocupantes. */
export function layoutAttributeKeys(nodes: LayoutNode[] | null | undefined): string[] {
  if (!nodes) return [];
  const keys = new Set<string>();
  flattenNodes(nodes).forEach((node) =>
    node.match?.rules.forEach((rule) => {
      if (rule.type === "attribute") keys.add(rule.key);
    }),
  );
  return [...keys].sort();
}

/** O layout do mapa, senão o do jogo, senão nenhum (filtro automático). */
export function resolveLayout(layouts: MapFilterLayout[] | null | undefined, mapId: string | undefined): MapFilterLayout | null {
  if (!layouts) return null;
  return layouts.find((layout) => layout.scope === mapId) ?? layouts.find((layout) => layout.scope === DEFAULT_SCOPE) ?? null;
}

/** Id novo para um nó, curto e único o bastante dentro de uma árvore. */
export function newNodeId(): string {
  return `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Macro "faixas de nível": do menor ao maior nível, um grupo a cada `perGroup` níveis (o último pode ser menor). */
export interface LevelRangeMacro {
  min: number;
  max: number;
  perGroup: number;
}

/** Erro da macro de faixas, ou null se dá para criar. */
export function levelRangeError({ min, max, perGroup }: LevelRangeMacro): string | null {
  if (![min, max, perGroup].every(Number.isInteger)) return "Use números inteiros.";
  if (min > max) return "O menor nível não pode passar do maior.";
  if (perGroup < 1) return "Cada grupo precisa de ao menos 1 nível.";
  if (Math.ceil((max - min + 1) / perGroup) > 100) return "Daria mais de 100 grupos.";
  return null;
}

/** Os grupos da macro, em ordem crescente: 1-14 de 2 em 2 dá Nível 1-2, Nível 3-4 … Nível 13-14. */
export function levelRangeGroups(macro: LevelRangeMacro, newId: () => string = newNodeId): LayoutNode[] {
  if (levelRangeError(macro)) return [];
  const groups: LayoutNode[] = [];
  for (let low = macro.min; low <= macro.max; low += macro.perGroup) {
    const high = Math.min(low + macro.perGroup - 1, macro.max);
    groups.push({
      id: newId(),
      label: low === high ? `Nível ${low}` : `Nível ${low}-${high}`,
      match: { rules: [{ type: "level", min: low, max: high }], include: [], exclude: [] },
      children: [],
    });
  }
  return groups;
}
