import React, { useMemo } from "react";
import { divIcon, type LeafletEventHandlerFnMap, type Marker as LeafletMarker } from "leaflet";
import { Marker } from "react-leaflet";

export interface StableMarkerProps {
  position: [number, number];
  iconHtml: string;
  size: number;
  className: string;
  interactive: boolean;
  layerRef?: React.Ref<LeafletMarker>;
  /** Deslocamento em px a partir da posição, para vários marcadores dividirem o mesmo ponto. */
  offset?: [number, number];
  eventHandlers?: LeafletEventHandlerFnMap;
  children?: React.ReactNode;
}

/** Marcador com ícone em HTML, refeito só quando o ícone muda. */
export const StableMarker = ({ position, iconHtml, size, className, interactive, layerRef, offset, eventHandlers, children }: StableMarkerProps) => {
  const [dx, dy] = offset ?? [0, 0];
  const icon = useMemo(
    () => divIcon({ html: iconHtml, iconAnchor: [size / 2 - dx, size / 2 - dy], popupAnchor: [0, -size / 2], className }),
    [iconHtml, size, className, dx, dy],
  );
  return (
    <Marker ref={layerRef} position={position} icon={icon} interactive={interactive} eventHandlers={eventHandlers}>
      {children}
    </Marker>
  );
};
