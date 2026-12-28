/** Fonte externa dos dados de um jogo que pede crédito com link no rodapé. */
export interface DataCredit {
  name: string;
  url: string;
}

/** Id do jogo -> fonte. O link é condição de uso da API do MetaForge: não remova enquanto os dados vierem dela. */
const DATA_CREDITS: Record<string, DataCredit> = {
  farever: { name: "MetaForge", url: "https://metaforge.app" },
};

export function dataCredit(gameId: string | undefined): DataCredit | null {
  return (gameId && DATA_CREDITS[gameId]) || null;
}
