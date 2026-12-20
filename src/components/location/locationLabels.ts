import type { LocationDocument } from "../../api/content";
import { currentMedia } from "../../api/references";

export const LOCATION_TYPES = ["poi", "location", "biome", "region", "zone", "structure", "dungeon", "cave", "spawner"];

export const LOCATION_TYPE_LABELS: Record<string, string> = {
  poi: "Ponto de interesse",
  location: "Localização",
  biome: "Bioma",
  region: "Região",
  zone: "Zona",
  structure: "Estrutura",
  dungeon: "Masmorra",
  cave: "Caverna",
  spawner: "Gerador",
};

/** Nome do tipo de um local, no singular; tipo fora da lista aparece pelo próprio código. */
export function locationTypeLabel(type: string | null | undefined): string {
  const code = type ?? "region";
  return LOCATION_TYPE_LABELS[code] ?? code.replace(/_/g, " ");
}

/** A imagem que representa o local: o banner ou, na falta, a da galeria adicionada por último. */
export function locationImage(location: Pick<LocationDocument, "media"> | undefined): string | null {
  return currentMedia(location?.media, "banner") ?? currentMedia(location?.media, "screenshot");
}
