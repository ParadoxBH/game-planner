import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LeafletEventHandlerFnMap, Map as LeafletMap, Marker as LeafletMarker } from "leaflet";
import { Popup, useMapEvents } from "react-leaflet";
import type { MapMarker } from "../../api/content";
import { mediaUrl } from "../../api/references";
import { typeLabel, SPAWN_TYPE } from "./MapFilterDrawer";
import { MapSpawnPopup } from "./MapSpawnPopup";
import { markerIconHtml, withPreview, type MarkerStyle } from "./markerIcon";
import type { RegisterPickable } from "./pickable";
import { StableMarker } from "./StableMarker";
import { inArea, nextViewArea, viewArea, type Box } from "./viewArea";

const MARKER_SIZE = 32;
/** Ponto sem ícone: uma bolinha. */
const DOT_SIZE = 14;
/** Acima disso, animar cada ícone no zoom trava o navegador: ver `many-markers` em App.css. */
const MANY_MARKERS = 150;

/** Um ponto de spawn que passou pelo filtro. */
export interface SpawnMarkerItem {
  marker: MapMarker;
  position: [number, number];
  iconId: string | null;
  collected: boolean;
  /** Quanto do tempo até reaparecer já passou, de 0 a 100; nulo quando não há contagem. */
  percent: number | null;
}

interface SpawnMarkerActions {
  gameId: string;
  pickable: RegisterPickable;
  onToggleCollected: (extId: string, wasCollected: boolean) => void;
  onExpand: (type: "entity" | "item", id: string) => void;
  onEdit?: (extId: string) => void;
}

function spawnIconHtml({ marker, iconId, collected, percent }: Omit<SpawnMarkerItem, "position">, size: number): string {
  const style: MarkerStyle = {
    background: "background: white;",
    inner: "white",
    border: 0,
    image: collected ? "opacity: 0.4; filter: grayscale(100%);" : "",
  };
  if (collected && percent !== null) {
    style.background = `background: conic-gradient(#4caf50 ${percent}%, #e0e0e0 ${percent}%);`;
    style.border = 6;
  }
  if (!iconId) {
    style.inner = "#2196f3";
    style.image = "display: none;";
    if (style.border === 0) {
      style.background = "background: #ffffff; box-shadow: 0 1px 4px rgba(0,0,0,0.4);";
      style.border = 3;
    }
  }
  return withPreview(
    markerIconHtml(iconId ? mediaUrl(iconId) : null, style, size, "custom-entity-icon"),
    marker.occupants,
    "neste ponto",
    marker.name,
  );
}

interface SpawnMarkerProps extends SpawnMarkerItem, SpawnMarkerActions {
  onPopup: (extId: string, open: boolean) => void;
}

/** Um ponto de spawn. O popup só passa a existir no primeiro clique: são centenas de pontos, e quase nenhum é aberto. */
const SpawnMarker = memo(
  ({ marker, position, iconId, collected, percent, gameId, pickable, onToggleCollected, onExpand, onEdit, onPopup }: SpawnMarkerProps) => {
    const { extId } = marker;
    const size = iconId ? MARKER_SIZE : DOT_SIZE;
    const layer = useRef<LeafletMarker | null>(null);
    const [clicked, setClicked] = useState(false);
    const iconHtml = useMemo(() => spawnIconHtml({ marker, iconId, collected, percent }, size), [marker, iconId, collected, percent, size]);
    const layerRef = useMemo(() => {
      const register = pickable(`spawn:${extId}`, {
        label: marker.name ?? (marker.occupants.map((occupant) => occupant.name ?? occupant.extId).join(", ") || extId),
        secondary: typeLabel(SPAWN_TYPE),
        kind: "spawn_point",
        iconMediaId: iconId,
        size: 0,
        radius: size / 2 + 4,
      });
      return (instance: LeafletMarker | null) => {
        layer.current = instance;
        return register(instance);
      };
    }, [pickable, marker, extId, iconId, size]);
    const eventHandlers = useMemo<LeafletEventHandlerFnMap>(
      () => ({
        click: () => setClicked(true),
        popupopen: () => onPopup(extId, true),
        popupclose: () => onPopup(extId, false),
      }),
      [extId, onPopup],
    );
    // O popup do primeiro clique acaba de ser ligado ao marcador; dos seguintes o Leaflet cuida.
    useEffect(() => {
      if (clicked) layer.current?.openPopup();
    }, [clicked]);
    return (
      // Sempre clicável: com uma ferramenta de desenho ativa, é o CSS do mapa que desliga o clique.
      <StableMarker
        position={position}
        size={size}
        className="custom-entity-icon"
        interactive
        layerRef={layerRef}
        iconHtml={iconHtml}
        eventHandlers={eventHandlers}
      >
        {clicked && (
          <Popup>
            <MapSpawnPopup
              gameId={gameId}
              marker={marker}
              isCollected={collected}
              onToggleCollected={() => onToggleCollected(extId, collected)}
              onExpand={onExpand}
              onEdit={onEdit ? () => onEdit(extId) : undefined}
            />
          </Popup>
        )}
      </StableMarker>
    );
  },
);

function viewOf(map: LeafletMap): Box {
  const view = map.getBounds();
  return { south: view.getSouth(), west: view.getWest(), north: view.getNorth(), east: view.getEast() };
}

/**
 * Os pontos de spawn que estão na tela, com uma folga em volta. Os demais entram ao mover o mapa: desenhar todos de
 * uma vez é o que trava o zoom num mapa cheio. O ponto de popup aberto fica, mesmo longe.
 */
export const SpawnMarkers = memo(({ items, ...actions }: { items: SpawnMarkerItem[] } & SpawnMarkerActions) => {
  const update = (settled: boolean) => setArea((current) => nextViewArea(current, viewOf(map), map.getZoom(), settled));
  const map = useMapEvents({
    move: () => update(false),
    moveend: () => update(true),
    resize: () => update(true),
  });
  const [area, setArea] = useState(() => viewArea(viewOf(map), map.getZoom()));
  const [openId, setOpenId] = useState<string | null>(null);
  const onPopup = useCallback((extId: string, open: boolean) => setOpenId((current) => (open ? extId : current === extId ? null : current)), []);
  const drawn = items.filter((item) => item.marker.extId === openId || inArea(area, item.position));
  const many = drawn.length > MANY_MARKERS;
  useEffect(() => {
    map.getContainer().classList.toggle("many-markers", many);
  }, [map, many]);
  return drawn.map((item) => <SpawnMarker key={item.marker.extId} {...item} {...actions} onPopup={onPopup} />);
});
