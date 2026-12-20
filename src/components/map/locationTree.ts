import type { LocationDocument, MapMarker, MarkerOccupant, SpawnRule } from "../../api/content";
import { occupantsByZone } from "./zoneOccupants";

/** Os locais de um mapa pela hierarquia de `parent` (zona > região > bioma). Puro, sem React. */
export interface LocationTree {
  byId: Map<string, LocationDocument>;
  children: Map<string, LocationDocument[]>;
  /** Sem pai, ou com pai que não está no mapa. */
  roots: LocationDocument[];
}

export interface LocationTypeGroup {
  type: string;
  locations: LocationDocument[];
}

/** Tipos do maior para o menor; os demais vêm depois, em ordem alfabética. */
const TYPE_ORDER = ["zone", "region", "biome", "dungeon", "cave", "structure", "poi", "spawner", "location"];

const typeRank = (type: string) => (TYPE_ORDER.includes(type) ? TYPE_ORDER.indexOf(type) : TYPE_ORDER.length);
const compareTypes = (a: string, b: string) => typeRank(a) - typeRank(b) || a.localeCompare(b);
const nameOf = (location: LocationDocument) => location.name ?? location.extId;

export const occupantKey = (occupant: MarkerOccupant) => `${occupant.kind ?? ""}:${occupant.extId}`;

export function buildLocationTree(locations: LocationDocument[]): LocationTree {
  const byId = new Map(locations.map((location) => [location.extId, location]));
  const children = new Map<string, LocationDocument[]>();
  const roots: LocationDocument[] = [];
  locations.forEach((location) => {
    // Pais em círculo não teriam raiz e sumiriam da tela: quem está no círculo vira raiz.
    if (!location.parent || !byId.has(location.parent) || isOwnAncestor(location, byId)) {
      roots.push(location);
      return;
    }
    const siblings = children.get(location.parent);
    if (siblings) siblings.push(location);
    else children.set(location.parent, [location]);
  });
  return { byId, children, roots };
}

function isOwnAncestor(location: LocationDocument, byId: Map<string, LocationDocument>): boolean {
  const seen = new Set<string>();
  let parent = location.parent;
  while (parent && !seen.has(parent)) {
    if (parent === location.extId) return true;
    seen.add(parent);
    parent = byId.get(parent)?.parent ?? null;
  }
  return false;
}

/** Tudo o que está dentro do local, em qualquer nível, sem ele. */
export function descendants(tree: LocationTree, extId: string): LocationDocument[] {
  const found: LocationDocument[] = [];
  const pending = [...(tree.children.get(extId) ?? [])];
  while (pending.length > 0) {
    const location = pending.pop()!;
    found.push(location);
    pending.push(...(tree.children.get(location.extId) ?? []));
  }
  return found;
}

/** Da raiz até o local, com ele; vazio quando o local não está no mapa. */
export function locationPath(tree: LocationTree, extId: string | null): LocationDocument[] {
  const path: LocationDocument[] = [];
  let location = extId ? tree.byId.get(extId) : undefined;
  while (location && !path.includes(location)) {
    path.unshift(location);
    location = location.parent ? tree.byId.get(location.parent) : undefined;
  }
  return path;
}

export function groupByType(locations: LocationDocument[]): LocationTypeGroup[] {
  const byType = new Map<string, LocationDocument[]>();
  locations.forEach((location) => {
    const type = location.locationType ?? "region";
    const group = byType.get(type);
    if (group) group.push(location);
    else byType.set(type, [location]);
  });
  return [...byType]
    .map(([type, group]) => ({
      type,
      locations: group.sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true })),
    }))
    .sort((a, b) => compareTypes(a.type, b.type));
}

/** Nomes que se repetem na lista ("Outpost"): precisam de algo mais para distinguir. */
export function repeatedNames(locations: LocationDocument[]): Set<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  locations.forEach((location) => {
    const name = nameOf(location);
    if (seen.has(name)) repeated.add(name);
    seen.add(name);
  });
  return repeated;
}

/** Ocupantes diretos de cada local, dos pontos com posição e das regras sem posição, sem repetir. */
export function occupantsByLocation(
  markers: MapMarker[],
  rules: SpawnRule[],
  locations: LocationDocument[],
): Map<string, Map<string, MarkerOccupant>> {
  const result = new Map<string, Map<string, MarkerOccupant>>();
  const add = (extId: string, occupant: MarkerOccupant) => {
    const occupants = result.get(extId) ?? new Map<string, MarkerOccupant>();
    result.set(extId, occupants);
    const key = occupantKey(occupant);
    if (!occupants.has(key)) occupants.set(key, occupant);
  };
  markers.forEach((marker) => {
    if (marker.location) marker.occupants.forEach((occupant) => add(marker.location!, occupant));
  });
  occupantsByZone(rules, locations).forEach((entries, extId) => entries.forEach(({ occupant }) => add(extId, occupant)));
  return result;
}

/** Ocupantes do local e de tudo dentro dele. */
export function occupantsWithin(
  tree: LocationTree,
  direct: Map<string, Map<string, MarkerOccupant>>,
  extId: string,
): Map<string, MarkerOccupant> {
  const all = new Map(direct.get(extId));
  descendants(tree, extId).forEach((location) =>
    direct.get(location.extId)?.forEach((occupant, key) => {
      if (!all.has(key)) all.set(key, occupant);
    }),
  );
  return all;
}

const looksLike = (a: MarkerOccupant, b: MarkerOccupant) =>
  a.iconMediaId === b.iconMediaId || (a.name !== null && a.name === b.name);

/**
 * Os ocupantes que melhor representam cada local entre os irmãos: primeiro os que aparecem em menos irmãos
 * (grama, que há em toda parte, fica por último), metade entidades e metade itens quando há dos dois.
 */
export function highlights(siblings: Map<string, Map<string, MarkerOccupant>>, size: number): Map<string, MarkerOccupant[]> {
  const spread = new Map<string, number>();
  siblings.forEach((occupants) => occupants.forEach((_, key) => spread.set(key, (spread.get(key) ?? 0) + 1)));
  return new Map(
    [...siblings].map(([extId, occupants]) => {
      const ranked = [...occupants]
        .filter(([, occupant]) => occupant.iconMediaId)
        .sort(([a], [b]) => spread.get(a)! - spread.get(b)! || a.localeCompare(b))
        .map(([, occupant]) => occupant)
        // Variantes dividem o nome ou a imagem: no card, seriam o mesmo ícone repetido.
        .filter((occupant, index, all) => all.findIndex((each) => looksLike(each, occupant)) === index);
      const entities = ranked.filter((occupant) => occupant.kind === "entity");
      const others = ranked.filter((occupant) => occupant.kind !== "entity");
      const entityCount = Math.min(entities.length, Math.max(Math.ceil(size / 2), size - others.length));
      return [extId, [...entities.slice(0, entityCount), ...others.slice(0, size - entityCount)]];
    }),
  );
}
