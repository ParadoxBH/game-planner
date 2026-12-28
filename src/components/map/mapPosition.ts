/** Onde o mapa está: o centro, em coordenadas de jogo, e o zoom. */
export interface MapPosition {
  x: number;
  y: number;
  zoom: number;
}

const PARAMS = ["x", "y", "zoom"] as const;

/** A posição guardada na URL (?x=&y=&zoom=); nula se falta algum valor ou ele não é número. */
export function readPosition(params: URLSearchParams): MapPosition | null {
  const [x, y, zoom] = PARAMS.map((name) => {
    const text = params.get(name);
    return text === null || text.trim() === "" ? NaN : Number(text);
  });
  return [x, y, zoom].every(Number.isFinite) ? { x, y, zoom } : null;
}

/** Os mesmos parâmetros, com a posição no lugar da anterior. */
export function withPosition(params: URLSearchParams, position: MapPosition): URLSearchParams {
  const next = new URLSearchParams(params);
  // Uma casa decimal basta para o centro da tela e deixa o link curto.
  next.set("x", String(Math.round(position.x * 10) / 10));
  next.set("y", String(Math.round(position.y * 10) / 10));
  next.set("zoom", String(Math.round(position.zoom * 100) / 100));
  return next;
}

/** Identifica a posição escrita nos parâmetros; vazio sem posição. */
export function positionKey(params: URLSearchParams): string {
  return readPosition(params) ? PARAMS.map((name) => params.get(name)).join("|") : "";
}

const storageKey = (gameId: string, mapId: string) => `map_position_${gameId}_${mapId}`;

/** A última posição do mapa nesta aba do navegador: vale para quem volta pelo menu, sem a posição no link. */
export function lastPosition(gameId: string, mapId: string): MapPosition | null {
  try {
    return readPosition(new URLSearchParams(sessionStorage.getItem(storageKey(gameId, mapId)) ?? ""));
  } catch {
    return null;
  }
}

export function rememberPosition(gameId: string, mapId: string, position: MapPosition): void {
  try {
    sessionStorage.setItem(storageKey(gameId, mapId), withPosition(new URLSearchParams(), position).toString());
  } catch {
    // Navegador sem armazenamento: a posição fica só no link.
  }
}
