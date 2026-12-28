import type { CategoryDocument, MapMarker, SpawnPointDocument } from "../../api/content";

/** Categoria principal que há no local, com quantos pontos dela. */
export interface PointCategory {
  extId: string;
  name: string;
  count: number;
}

type CategoryPoint = Pick<SpawnPointDocument, "extId">;
type CategoryMarker = Pick<MapMarker, "extId" | "occupants">;

/** Categorias dos ocupantes de cada ponto. O documento do ponto só cita o ocupante; quem as traz é o marcador. */
function categoriesByPoint(markers: CategoryMarker[]): Map<string, Set<string>> {
  return new Map(markers.map((marker) => [marker.extId, new Set(marker.occupants.flatMap((occupant) => occupant.categories))]));
}

/** As categorias principais presentes nos pontos, em ordem alfabética. */
export function pointCategories(
  points: CategoryPoint[],
  markers: CategoryMarker[],
  categories: Pick<CategoryDocument, "extId" | "name" | "primary">[],
): PointCategory[] {
  const byPoint = categoriesByPoint(markers);
  return categories
    .filter((category) => category.primary)
    .map(({ extId, name }) => ({ extId, name: name ?? extId, count: points.filter((point) => byPoint.get(point.extId)?.has(extId)).length }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** O que há de uma categoria nos pontos, com quantos pontos de cada (World Chest: 4), em ordem alfabética. */
export function categoryOccupants(points: CategoryPoint[], markers: CategoryMarker[], category: string | null): PointCategory[] {
  if (!category) return [];
  const ids = new Set(points.map((point) => point.extId));
  const found = new Map<string, PointCategory>();
  markers
    .filter((marker) => ids.has(marker.extId))
    .forEach((marker) => {
      const unique = new Map(marker.occupants.filter((each) => each.categories.includes(category)).map((each) => [each.extId, each]));
      unique.forEach(({ extId, name }) => {
        const entry = found.get(extId) ?? { extId, name: name ?? extId, count: 0 };
        entry.count++;
        found.set(extId, entry);
      });
    });
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Os pontos em que aparece o ocupante; sem ocupante, todos. */
export function pointsWithOccupant<T extends CategoryPoint>(points: T[], markers: CategoryMarker[], occupant: string | null): T[] {
  if (!occupant) return points;
  const ids = new Set(markers.filter((marker) => marker.occupants.some((each) => each.extId === occupant)).map((marker) => marker.extId));
  return points.filter((point) => ids.has(point.extId));
}

/** Os pontos em que aparece algo da categoria; sem categoria, todos. */
export function pointsInCategory<T extends CategoryPoint>(points: T[], markers: CategoryMarker[], category: string | null): T[] {
  if (!category) return points;
  const byPoint = categoriesByPoint(markers);
  return points.filter((point) => byPoint.get(point.extId)?.has(category));
}
