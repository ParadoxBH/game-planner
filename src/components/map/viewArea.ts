/** Folga em volta da tela, em telas de cada lado: arrastar um pouco já encontra os marcadores prontos. */
const MARGIN = 0.5;

/** Retângulo em posições desenhadas (lat, lng). */
export interface Box {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** A área do mapa com marcadores desenhados, e o zoom em que ela foi medida. */
export interface ViewArea extends Box {
  zoom: number;
}

export function viewArea(view: Box, zoom: number): ViewArea {
  const height = (view.north - view.south) * MARGIN;
  const width = (view.east - view.west) * MARGIN;
  return { south: view.south - height, west: view.west - width, north: view.north + height, east: view.east + width, zoom };
}

export function inArea(area: Box, [lat, lng]: [number, number]): boolean {
  return lat >= area.south && lat <= area.north && lng >= area.west && lng <= area.east;
}

/**
 * A área para a tela de agora: a mesma enquanto a tela couber nela, para um movimento curto não refazer nada.
 * Parado em outro zoom ela é medida de novo, senão ao aproximar sobraria quase o mapa inteiro.
 */
export function nextViewArea(current: ViewArea, view: Box, zoom: number, settled: boolean): ViewArea {
  const covers = inArea(current, [view.south, view.west]) && inArea(current, [view.north, view.east]);
  return covers && (!settled || current.zoom === zoom) ? current : viewArea(view, zoom);
}
