import type { LocationDocument, MapMarker, MarkerOccupant, SpawnRule } from "../../api/content";
import { areasContain, areasSize, parseWKTAreas, parseWKTPoint } from "../../utils/wkt";

/**
 * Regras de surgimento sem posição (peixe que nasce "no Lago Florestal" ou "em todo rio") viram
 * marcadores dentro das zonas: um por ocupante, e um só para os ocupantes de uma zona que dividem a
 * mesma categoria principal ("Peixes (12)"). Puro, sem React nem Leaflet.
 */

/** Um ocupante numa zona, com as regras que o põem ali (o mesmo peixe pode vir de "Lago" e de "Lago Florestal"). */
export interface ZoneOccupant {
  occupant: MarkerOccupant;
  rules: SpawnRule[];
}

/** O que vira um marcador: um ocupante sozinho, ou vários que dividem a categoria principal. */
export interface ZoneGroup {
  key: string;
  /** Chave em comum (categoria principal ou id do nó do layout); nulo no marcador de um ocupante só. */
  category: string | null;
  occupants: ZoneOccupant[];
}

export interface ZoneMarkers {
  location: LocationDocument;
  /** Ponto de jogo [x, y] dentro da zona onde os marcadores se agrupam. */
  anchor: [number, number];
  groups: ZoneGroup[];
}

const LOCATION_CATEGORY = "location_category";

/** As zonas (ext ids de local) em que a regra vale: o local dela e os locais das categorias da condição. */
export function ruleZones(rule: Pick<SpawnRule, "location" | "conditions">, locations: LocationDocument[]): string[] {
  const zones = new Set<string>();
  if (rule.location) zones.add(rule.location);
  const categories = (rule.conditions ?? [])
    .filter((condition) => condition.type === LOCATION_CATEGORY && !condition.negated && condition.target?.extId)
    .map((condition) => condition.target!.extId);
  if (categories.length > 0) {
    locations.forEach((location) => {
      if ((location.categories ?? []).some((category) => categories.includes(category))) zones.add(location.extId);
    });
  }
  return [...zones];
}

/** Ocupantes de cada zona, só das regras sem posição (as com posição já são marcadores comuns). */
export function occupantsByZone(rules: SpawnRule[], locations: LocationDocument[]): Map<string, ZoneOccupant[]> {
  const byZone = new Map<string, Map<string, ZoneOccupant>>();
  rules.forEach((rule) => {
    if (rule.position) return;
    ruleZones(rule, locations).forEach((zone) => {
      const occupants = byZone.get(zone) ?? new Map<string, ZoneOccupant>();
      byZone.set(zone, occupants);
      (rule.occupants ?? []).forEach((occupant) => {
        const key = `${occupant.kind ?? ""}:${occupant.extId}`;
        const entry = occupants.get(key);
        if (entry) {
          if (!entry.rules.includes(rule)) entry.rules.push(rule);
        } else {
          occupants.set(key, { occupant, rules: [rule] });
        }
      });
    });
  });
  return new Map([...byZone].map(([zone, occupants]) => [zone, [...occupants.values()]]));
}

/** A categoria principal do ocupante; sem nenhuma marcada como principal, a primeira dele. */
export function primaryCategory(occupant: MarkerOccupant, primaryCategories: ReadonlySet<string>): string | null {
  return occupant.categories.find((category) => primaryCategories.has(category)) ?? occupant.categories[0] ?? null;
}

/** Chave do grupo de um ocupante na zona (categoria principal, nó do layout); null fica sozinho. */
export type GroupKeyOf = (occupant: MarkerOccupant) => string | null;

/** Junta num marcador os ocupantes que dividem a categoria principal; o resto fica um por marcador. */
export function groupByPrimaryCategory(occupants: ZoneOccupant[], primaryCategories: ReadonlySet<string>): ZoneGroup[] {
  return groupOccupants(occupants, (occupant) => primaryCategory(occupant, primaryCategories));
}

/** Junta num marcador os ocupantes com a mesma chave (2 ou mais); o resto fica um por marcador. */
export function groupOccupants(occupants: ZoneOccupant[], keyOf: GroupKeyOf): ZoneGroup[] {
  const byCategory = new Map<string, ZoneOccupant[]>();
  const loose: ZoneOccupant[] = [];
  occupants.forEach((entry) => {
    const category = keyOf(entry.occupant);
    if (category === null) loose.push(entry);
    else byCategory.set(category, [...(byCategory.get(category) ?? []), entry]);
  });
  const byName = (a: ZoneOccupant, b: ZoneOccupant) =>
    (a.occupant.name ?? a.occupant.extId).localeCompare(b.occupant.name ?? b.occupant.extId);
  const groups: ZoneGroup[] = [];
  byCategory.forEach((entries, category) => {
    if (entries.length > 1) groups.push({ key: `category:${category}`, category, occupants: entries.sort(byName) });
    else loose.push(entries[0]);
  });
  loose.sort(byName).forEach((entry) =>
    groups.push({ key: `occupant:${entry.occupant.kind ?? ""}:${entry.occupant.extId}`, category: null, occupants: [entry] }),
  );
  return groups;
}

function distanceToSegment([px, py]: [number, number], [ax, ay]: [number, number], [bx, by]: [number, number]): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distanceToRings(point: [number, number], rings: [number, number][][]): number {
  let best = Infinity;
  rings.forEach((ring) => {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      best = Math.min(best, distanceToSegment(point, ring[j], ring[i]));
    }
  });
  return best;
}

/**
 * Um ponto bem dentro da área: o mais longe da borda numa grade sobre o maior polígono (aproxima o
 * "polo de inacessibilidade"). Centroide não serve: em rio curvo ou lago em L ele cai fora.
 */
export function interiorPoint(areas: [number, number][][][], steps = 24): [number, number] | null {
  const polygons = areas.filter((polygon) => polygon[0]?.length >= 3);
  if (polygons.length === 0) return null;
  const largest = polygons.reduce((a, b) => (areasSize([b]) > areasSize([a]) ? b : a));
  const outer = largest[0];
  const xs = outer.map(([x]) => x);
  const ys = outer.map(([, y]) => y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];

  let best: [number, number] | null = null;
  let bestDistance = -1;
  const consider = (point: [number, number]) => {
    if (!areasContain([largest], point)) return;
    const distance = distanceToRings(point, largest);
    if (distance > bestDistance) {
      best = point;
      bestDistance = distance;
    }
  };
  const count = outer.length > 1 && outer[0][0] === outer.at(-1)![0] && outer[0][1] === outer.at(-1)![1] ? outer.length - 1 : outer.length;
  consider([outer.slice(0, count).reduce((sum, [x]) => sum + x, 0) / count, outer.slice(0, count).reduce((sum, [, y]) => sum + y, 0) / count]);
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      consider([minX + ((maxX - minX) * (i + 0.5)) / (steps + 1), minY + ((maxY - minY) * (j + 0.5)) / (steps + 1)]);
    }
  }
  // Polígono fino demais para a grade: o meio da primeira aresta é melhor que nada.
  return best ?? [(outer[0][0] + outer[1][0]) / 2, (outer[0][1] + outer[1][1]) / 2];
}

/** Ponto onde os marcadores de uma zona se agrupam: o próprio ponto, se o local é um ponto. */
export function zoneAnchor(location: LocationDocument): [number, number] | null {
  if (!location.area) return null;
  if (location.area.trim().toUpperCase().startsWith("POINT")) {
    const [x, y] = parseWKTPoint(location.area);
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
  }
  return interiorPoint(parseWKTAreas(location.area));
}

/**
 * Tudo junto: as zonas com ocupantes, o ponto de cada uma e os marcadores já agrupados. `isVisible` (o filtro
 * do mapa) tira os ocupantes escondidos antes de agrupar: o grupo mostra só o que está ligado.
 */
export function zoneMarkers(
  rules: SpawnRule[],
  locations: LocationDocument[],
  keyOf: GroupKeyOf,
  isVisible: (occupant: MarkerOccupant) => boolean = () => true,
): ZoneMarkers[] {
  const occupants = occupantsByZone(rules, locations);
  return locations.flatMap((location) => {
    const entries = occupants.get(location.extId)?.filter((entry) => isVisible(entry.occupant));
    if (!entries || entries.length === 0) return [];
    const anchor = zoneAnchor(location);
    if (!anchor) return [];
    return [{ location, anchor, groups: groupOccupants(entries, keyOf) }];
  });
}

/**
 * Deslocamento em px de cada marcador em volta do ponto da zona: lado a lado, em linhas de até
 * `perRow`, centrado. Em px (e não em coordenada de jogo) para não se espalhar nem se amontoar com o zoom.
 */
export function clusterOffsets(count: number, size: number, perRow = 4, gap = 4): [number, number][] {
  const step = size + gap;
  const rows = Math.ceil(count / perRow);
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / perRow);
    const inRow = row === rows - 1 ? count - row * perRow : perRow;
    const column = index - row * perRow;
    return [(column - (inRow - 1) / 2) * step, (row - (rows - 1) / 2) * step];
  });
}

/** Um ocupante dentro de uma zona: quantos pontos fixos tem ali e se também nasce nela por regra. */
export interface ZoneContentEntry {
  occupant: MarkerOccupant;
  points: number;
  byRule: boolean;
}

export interface ZoneContentGroup {
  /** Chave do grupo (nó do layout, categoria principal); null é "Outros". */
  key: string | null;
  entries: ZoneContentEntry[];
}

/**
 * O que há numa zona: pontos com posição dentro da área (ou ligados a ela) e o que nasce nela por regra, um por
 * ocupante, agrupado por `keyOf`. Grupos maiores primeiro, "Outros" no fim; dentro, pelo nome.
 */
export function zoneContents(
  location: LocationDocument,
  markers: MapMarker[],
  rules: SpawnRule[],
  locations: LocationDocument[],
  keyOf: GroupKeyOf,
  /** Ordem dos grupos (a da árvore do layout); sem ela, os maiores primeiro. "Outros" fica sempre no fim. */
  rankOf?: (key: string) => number,
): ZoneContentGroup[] {
  const areas = parseWKTAreas(location.area);
  const entries = new Map<string, ZoneContentEntry>();
  const add = (occupant: MarkerOccupant, point: boolean) => {
    const key = `${occupant.kind ?? ""}:${occupant.extId}`;
    const entry = entries.get(key) ?? { occupant, points: 0, byRule: false };
    if (point) entry.points++;
    else entry.byRule = true;
    entries.set(key, entry);
  };
  markers.forEach((marker) => {
    if (!marker.position) return;
    const inside =
      marker.location === location.extId || (areas.length > 0 && areasContain(areas, parseWKTPoint(marker.position) as [number, number]));
    if (inside) marker.occupants.forEach((occupant) => add(occupant, true));
  });
  (occupantsByZone(rules, locations).get(location.extId) ?? []).forEach(({ occupant }) => add(occupant, false));

  const groups = new Map<string | null, ZoneContentEntry[]>();
  entries.forEach((entry) => {
    const key = keyOf(entry.occupant);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  });
  const name = (entry: ZoneContentEntry) => entry.occupant.name ?? entry.occupant.extId;
  return [...groups]
    .map(([key, list]) => ({ key, entries: list.sort((a, b) => name(a).localeCompare(name(b))) }))
    .sort((a, b) =>
      a.key === null ? 1 : b.key === null ? -1 : rankOf ? rankOf(a.key) - rankOf(b.key) : b.entries.length - a.entries.length,
    );
}
