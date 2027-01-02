import type { RecipeUnlock } from "../../api/content";

/** Tipos de desbloqueio de receita conhecidos, pelo código; tipo novo aparece com o próprio código. */
export const UNLOCK_LABELS: Record<string, string> = {
  blueprint: "Esquema",
  event: "Evento",
  quest: "Quest",
  requirement: "Requisito",
  research: "Pesquisa",
  skill: "Habilidade",
  station_level: "Nível da bancada",
  tool: "Ferramenta",
};

/** Desbloqueio que é só texto, ex.: "Habilidade: Blacksmith 3". */
export function unlockLabel(unlock: RecipeUnlock): string {
  return `${UNLOCK_LABELS[unlock.type] ?? unlock.type}: ${unlock.value ?? ""}`;
}
