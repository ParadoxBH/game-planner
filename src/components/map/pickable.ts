import type { LatLngExpression, Layer } from "leaflet";

/**
 * Camada clicável do mapa, para o menu do botão direito listar tudo o que está sob o cursor. Polígono
 * acerta pela área (coordenadas de jogo); ponto e marcador, pela distância na tela.
 */
export interface Pickable {
  layer: Layer;
  label: string;
  secondary: string;
  kind: "spawn_point" | "location" | "shortcut";
  iconMediaId: string | null;
  areas?: [number, number][][][];
  /** Área do polígono; ponto e marcador ficam com 0, sempre antes. */
  size: number;
  /** Distância na tela, em px, que ainda acerta um ponto. */
  radius: number;
}

/** Liga a camada ao que se pode escolher enquanto ela está no mapa; a volta desliga. */
export type RegisterPickable = (key: string, entry: Omit<Pickable, "layer">) => (layer: Layer | null) => (() => void) | undefined;

/** Abre o popup da camada; a que só o cria no clique, ou abre um painel, recebe o clique. */
export function openPick({ layer }: Pickable, latlng?: LatLngExpression) {
  if (layer.getPopup()) layer.openPopup(latlng);
  else layer.fire("click", { latlng });
}
