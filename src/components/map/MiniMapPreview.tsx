import { useEffect, useMemo } from "react";
import { Box, Stack, Typography, useTheme } from "@mui/material";
import { MapContainer, ImageOverlay, TileLayer, CircleMarker, Polygon, Tooltip, Rectangle, useMap, useMapEvents } from "react-leaflet";
import type { LocationDocument, MapDocument, Reference, SpawnPointDocument } from "../../api/content";
import type { ReferenceIndex } from "../../api/references";
import { formatChance, formatRange } from "../../utils/format";
import { getPublicUrl } from "../../utils/pathUtils";
import { parseWKTAreas, parseWKTPoint } from "../../utils/wkt";
import { createMapCRS, leafletBounds, mapImageUrl, pointLatLng } from "./mapGeometry";
import { ruleZones } from "./zoneOccupants";

function MapResizeHandler() {
  const map = useMapEvents({});
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [map]);
  return null;
}

/** As zonas onde valem os pontos sem posição (peixe que nasce num lago): pelo local ou pela categoria de local. */
function zonesOfPoints(points: SpawnPointDocument[], locations: LocationDocument[]): LocationDocument[] {
  const ids = new Set(points.filter((point) => !point.position).flatMap((point) => ruleZones(point, locations)));
  return locations.filter((location) => ids.has(location.extId) && location.area);
}

/** Enquadra o mini-mapa no que foi desenhado (pontos e zonas), uma vez, depois de montar. */
function FitToShapes({ latlngs }: { latlngs: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (latlngs.length === 0) return;
    const timer = setTimeout(() => map.fitBounds(latlngs, { padding: [24, 24], maxZoom: map.getZoom() + 2 }), 200);
    return () => clearTimeout(timer);
  }, [map, latlngs]);
  return null;
}

/** Mini-mapa com os pontos e as zonas de uma ocorrência, ou com a área do local em `highlight`. */
export function MiniMapPreview({
  mapDoc,
  points,
  references,
  filter,
  locations,
  highlight,
  height = 260,
}: {
  mapDoc: MapDocument;
  points: SpawnPointDocument[];
  references: ReferenceIndex;
  filter?: { param: "item" | "entity"; value: string };
  /** Locais do mapa: as zonas das regras sem posição são desenhadas. */
  locations: LocationDocument[];
  /** Desenha sempre estes locais, em vez das zonas tiradas dos pontos: a tela do próprio local. */
  highlight?: LocationDocument[];
  height?: number | string;
}) {
  const theme = useTheme();
  const bounds = useMemo(() => leafletBounds(mapDoc), [mapDoc]);
  const crs = useMemo(() => createMapCRS(bounds, mapDoc.tiles), [bounds, mapDoc.tiles]);
  const singleImageUrl = mapImageUrl(mapDoc);

  const validPoints = useMemo(() => points.filter((p) => Boolean(p.position)), [points]);
  const positions = useMemo(() => validPoints.map((p) => pointLatLng(p.position!)), [validPoints]);
  const zones = useMemo(
    () => (highlight ? highlight.filter((location) => location.area) : zonesOfPoints(points, locations)),
    [highlight, points, locations],
  );
  // Cada zona em latlng: polígonos (com furos) ou um ponto.
  const zoneShapes = useMemo(
    () =>
      zones.map((zone) => {
        const area = zone.area!;
        if (area.trim().toUpperCase().startsWith("POINT")) {
          const [x, y] = parseWKTPoint(area);
          return { zone, point: [y, x] as [number, number], polygons: null };
        }
        const polygons = parseWKTAreas(area).map((polygon) => polygon.map((ring) => ring.map(([x, y]) => [y, x] as [number, number])));
        return { zone, point: null, polygons };
      }),
    [zones],
  );
  const shapeLatLngs = useMemo(
    () => [
      ...positions,
      ...zoneShapes.flatMap((shape) => (shape.point ? [shape.point] : shape.polygons!.flatMap((polygon) => polygon[0] ?? []))),
    ],
    [positions, zoneShapes],
  );

  const center = useMemo(() => {
    if (positions.length > 0) {
      const avgLat = positions.reduce((s, p) => s + p[0], 0) / positions.length;
      const avgLng = positions.reduce((s, p) => s + p[1], 0) / positions.length;
      return [avgLat, avgLng] as [number, number];
    }
    return [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2] as [number, number];
  }, [positions, bounds]);

  if (validPoints.length === 0 && zoneShapes.length === 0) {
    return (
      <Box sx={{ p: 2, bgcolor: "rgba(255,255,255,0.03)", borderRadius: 2, border: "1px dashed", borderColor: "divider", textAlign: "center" }}>
        <Typography variant="caption" color="text.secondary">
          {points.some((point) => !point.position)
            ? "Aparece numa zona que ainda não foi desenhada neste mapa."
            : "Ocorrência sem coordenadas geográficas fixas no mapa."}
        </Typography>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        height,
        width: "100%",
        borderRadius: theme.designTokens?.borderRadius ?? 2,
        overflow: "hidden",
        border: 1,
        borderColor: "divider",
        position: "relative",
      }}
    >
      <MapContainer
        crs={crs}
        bounds={bounds as any}
        center={center}
        zoom={mapDoc.minZoom ?? 0}
        scrollWheelZoom={false}
        style={{ height: "100%", width: "100%", background: theme.palette.background.default }}
      >
        <MapResizeHandler />
        {mapDoc.mapType === "single" && singleImageUrl && (
          <ImageOverlay url={getPublicUrl(singleImageUrl)} bounds={bounds as any} />
        )}
        {mapDoc.mapType === "tile" && (mapDoc.urlPattern ?? mapDoc.imageUrl) && (
          <TileLayer url={getPublicUrl(mapDoc.urlPattern ?? mapDoc.imageUrl)} noWrap={true} />
        )}
        {mapDoc.mapType === "layered" && mapDoc.urlPattern && (
          <ImageOverlay url={getPublicUrl(mapDoc.urlPattern.replace("{layer}", "0"))} bounds={bounds as any} />
        )}
        {mapDoc.mapType === "procedural" && (
          <Rectangle bounds={bounds as any} pathOptions={{ color: "#1a237e", fillColor: "#1a237e", fillOpacity: 1 }} />
        )}

        <FitToShapes latlngs={shapeLatLngs} />
        {zoneShapes.map(({ zone, point, polygons }) => {
          const name = zone.name ?? zone.extId;
          const style = { color: theme.palette.primary.main, fillColor: theme.palette.primary.main, fillOpacity: 0.35, weight: 2 };
          const label = (
            <Tooltip sticky>
              <Typography variant="body2" fontWeight={700}>
                {name}
              </Typography>
            </Tooltip>
          );
          return point ? (
            <CircleMarker key={zone.extId} center={point} radius={10} pathOptions={style}>
              {label}
            </CircleMarker>
          ) : (
            <Polygon key={zone.extId} positions={polygons!} pathOptions={style}>
              {label}
            </Polygon>
          );
        })}
        {validPoints.map((point) => {
          const pos = pointLatLng(point.position!);
          const isFocus = (target: Reference) => filter && target.extId === filter.value && (target.kind ?? filter.param) === filter.param;
          const occupant = point.occupants.find((entry) => isFocus(entry.target));
          const drop = point.drops.find((entry) => isFocus(entry.target));
          const shown = occupant ?? drop;

          return (
            <CircleMarker
              key={point.extId}
              center={pos}
              radius={8}
              pathOptions={{
                color: "#ffffff",
                fillColor: theme.palette.primary.main,
                fillOpacity: 0.9,
                weight: 2,
              }}
            >
              <Tooltip permanent={false}>
                <Stack spacing={0.25} sx={{ p: 0.5 }}>
                  <Typography variant="body2" fontWeight={700}>
                    {point.name || (point.location ? references.name({ kind: "location", extId: point.location }) : "Ponto de Drop")}
                  </Typography>
                  {shown?.amount !== null && shown?.amount !== undefined && (
                    <Typography variant="caption">Quantidade: {formatRange(shown.amount, shown.maxAmount)}</Typography>
                  )}
                  {shown?.chance !== null && shown?.chance !== undefined && (
                    <Typography variant="caption">Chance: {formatChance(shown.chance)}</Typography>
                  )}
                </Stack>
              </Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </Box>
  );
}
