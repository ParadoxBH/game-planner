import { Box, Typography, Paper, Stack, Collapse } from "@mui/material";
import { useState } from "react";
import { OutputField } from "../common/OutputField";
import type { MapDocument } from "../../api/content";
import { theme } from "../../theme/theme";
import { usePlatform } from "../../hooks/usePlatform";
import { areasContain } from "../../utils/wkt";
import { useCursor, type CursorStore } from "./cursorStore";
import { MAP_PLACEHOLDER, mapThumbnail } from "./mapGeometry";

interface MapInfoOverlayProps {
  gameName?: string;
  cursor: CursorStore;
  /** Da posição desenhada para as coordenadas de jogo (x, y). */
  toGame: (latlng: [number, number]) => [number, number];
  /** Zonas do mapa, da menor para a maior. */
  zones: CursorZone[];
  maps: MapDocument[];
  selectedMapId: string;
  onSelectMap: (id: string) => void;
}

interface CursorZone {
  name: string;
  areas: [number, number][][][];
}

/** Zona, coordenadas e zoom sob o cursor: à parte porque renderiza a cada movimento do mouse. */
const CursorFields = ({ cursor, toGame, zones }: Pick<MapInfoOverlayProps, "cursor" | "toGame" | "zones">) => {
  const { latlng, zoom } = useCursor(cursor);
  const [x, y] = toGame(latlng);
  const region = zones.find((zone) => areasContain(zone.areas, [x, y]))?.name ?? "Desconhecido";
  return (
    <Stack direction={"row"} spacing={1.5}>
      <OutputField label="Região" values={[region]} flex={1} />
      <OutputField label="Coordenadas" values={[`X: ${x.toFixed(1)}, Y: ${y.toFixed(1)}`]} flex={1.5} />
      <OutputField label="Zoom" values={[zoom === null ? "—" : String(zoom)]} flex={0.6} />
    </Stack>
  );
};

export const MapInfoOverlay = ({
  gameName,
  cursor,
  toGame,
  zones,
  maps,
  selectedMapId,
  onSelectMap,
}: MapInfoOverlayProps) => {
  const [expanded, setExpanded] = useState(false);
  const currentMap = maps.find((map) => map.extId === selectedMapId);
  const { isMobile } = usePlatform();

  return (
    <Paper
      elevation={0}
      sx={{
        backgroundColor: theme.designTokens.colors.glassBg,
        backdropFilter: theme.designTokens.colors.glassFilter,
        borderRadius: 1,
        border: 1,
        borderColor: "divider",
        color: "text.primary",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        width: isMobile ? "auto" : "400px",
        transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
      }}
    >
      <Stack m={isMobile ? 2 : 2.5} spacing={isMobile ? 0 : 2}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Stack alignItems={"start"}>
            <Typography variant="subtitle2" sx={{ color: "designTokens.colors.fieldLabel", fontSize: "0.65rem" }}>
              Explorando
            </Typography>
            <Typography variant="h6" sx={{ letterSpacing: "-0.5px" }}>
              {currentMap?.name || gameName}
            </Typography>
          </Stack>
          <Box
            onClick={() => setExpanded(!expanded)}
            sx={{
              width: 56,
              height: 56,
              borderRadius: 1,
              border: 1,
              borderColor: "divider",
              overflow: "hidden",
              cursor: "pointer",
              position: "relative",
              transition: "transform 0.2s",
              "&:hover": { transform: "scale(1.05)" },
              boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
            }}
          >
            <img
              src={(currentMap && mapThumbnail(currentMap)) || MAP_PLACEHOLDER}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
            <Stack sx={{ position: "absolute", bottom: 0, width: "100%", bgcolor: "rgba(0,0,0,0.6)", textAlign: "center" }}>
              <Typography variant="caption" sx={{ fontSize: "9px", fontWeight: 800 }}>
                MAPAS
              </Typography>
            </Stack>
          </Box>
        </Stack>
        <Collapse in={expanded} sx={{ p: 0, m: 0 }}>
          <Stack spacing={1}>
            <Typography variant="subtitle2" sx={{ color: "designTokens.colors.fieldLabel", display: "block", fontSize: "0.65rem" }}>
              SELECIONAR MAPA
            </Typography>
            <Stack direction="row" spacing={1} sx={{ overflowX: "auto" }}>
              {maps.map((map) => (
                <Box
                  key={map.extId}
                  onClick={() => {
                    onSelectMap(map.extId);
                    setExpanded(false);
                  }}
                  sx={{
                    minWidth: 80,
                    height: 80,
                    borderRadius: 1,
                    border: selectedMapId === map.extId ? 2 : 1,
                    borderColor: selectedMapId === map.extId ? "primary.main" : "divider",
                    overflow: "hidden",
                    cursor: "pointer",
                    position: "relative",
                    opacity: selectedMapId === map.extId ? 1 : 0.7,
                    transition: "all 0.2s",
                    "&:hover": { opacity: 1, borderColor: "rgba(255,255,255,0.5)" },
                  }}
                >
                  <img src={mapThumbnail(map) ?? MAP_PLACEHOLDER} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  <Typography
                    variant="caption"
                    sx={{ position: "absolute", bottom: 0, width: "100%", bgcolor: "rgba(0,0,0,0.7)", fontSize: "10px", textAlign: "center", p: 0.5 }}
                  >
                    {map.name}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Stack>
        </Collapse>
        {!isMobile && (
          <CursorFields cursor={cursor} toGame={toGame} zones={zones} />
        )}
      </Stack>
    </Paper>
  );
};
