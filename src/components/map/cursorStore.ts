import { useSyncExternalStore } from "react";

export interface CursorState {
  /** Posição desenhada (lat, lng) sob o cursor. */
  latlng: [number, number];
  /** Nível de zoom; nulo antes de o mapa montar. */
  zoom: number | null;
}

/**
 * Cursor e zoom do mapa, fora do estado da tela: mudam a cada movimento do mouse, e só quem os mostra
 * (a barra de coordenadas e o desenho em andamento) precisa renderizar de novo.
 */
export function createCursorStore() {
  let state: CursorState = { latlng: [0, 0], zoom: null };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch: Partial<CursorState>) {
      state = { ...state, ...patch };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type CursorStore = ReturnType<typeof createCursorStore>;

export function useCursor(store: CursorStore): CursorState {
  return useSyncExternalStore(store.subscribe, store.get);
}
