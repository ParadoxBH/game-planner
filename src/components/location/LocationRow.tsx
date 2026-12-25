import { Box, Stack, Typography } from "@mui/material";
import { ChevronRight } from "@mui/icons-material";
import { useParams } from "react-router-dom";
import type { LocationDocument } from "../../api/content";
import { contentRoute } from "../../api/references";
import { LINK_OVERLAY_CONTAINER_SX, LinkOverlay } from "../common/LinkOverlay";
import { locationTypeLabel } from "./locationLabels";

interface LocationRowProps {
  extId: string;
  /** O documento do local; enquanto não chega, a linha aparece só com o nome. */
  location?: LocationDocument;
  /** Nome usado sem o documento. */
  name?: string;
  /** Local que contém este: diferencia os de mesmo nome (o "Camps" de cada região). */
  parentName?: string;
  /** false: o código é citado, mas o local não foi cadastrado, então não há tela para abrir. */
  registered?: boolean;
  /** Outra linha tem o mesmo nome e fica no mesmo lugar: mostra o resumo (ou o código) para distinguir. */
  ambiguous?: boolean;
}

/** Um local numa linha, para coluna estreita: nome, onde fica e o link para a tela dele. */
export function LocationRow({ extId, location, name, parentName, registered = true, ambiguous = false }: LocationRowProps) {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const route = registered ? contentRoute(gameId, "location", extId) : null;
  const detail = [location && locationTypeLabel(location.locationType), parentName].filter(Boolean).join(" · ");

  return (
    <Box
      sx={{
        position: "relative",
        py: 1,
        ...(route && { ...LINK_OVERLAY_CONTAINER_SX, "&:hover": { bgcolor: "action.hover" } }),
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center">
        <Box sx={{ flex: 1, minWidth: 0, textAlign: "left" }}>
          <Typography variant="body2" fontWeight={700} sx={{ overflowWrap: "anywhere" }}>
            {location?.name ?? name ?? extId}
          </Typography>
          {detail && (
            <Typography variant="caption" color="text.secondary" component="div">
              {detail}
            </Typography>
          )}
          {ambiguous && (
            <Typography variant="caption" color="text.disabled" component="div" sx={{ overflowWrap: "anywhere" }}>
              {location?.summary ?? extId}
            </Typography>
          )}
        </Box>
        {route && <ChevronRight fontSize="small" color="action" />}
      </Stack>
      {route && <LinkOverlay to={route} label={`Abrir ${location?.name ?? name ?? extId}`} />}
    </Box>
  );
}
