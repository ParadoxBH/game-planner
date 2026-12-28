import type { ReactNode } from "react";
import { Box, Button, Stack, Typography } from "@mui/material";
import { ArrowForward, Place } from "@mui/icons-material";
import { Link as RouterLink, useParams } from "react-router-dom";
import type { LocationDocument } from "../../api/content";
import { contentRoute, currentMedia, mediaUrl } from "../../api/references";
import { ContentIcon } from "../common/ContentIcon";
import { DataCard } from "../common/DataCard";
import { DataChip } from "../common/DataChip";
import { locationImage, locationTypeLabel } from "./locationLabels";

interface LocationCardProps {
  extId: string;
  /** O documento do local; enquanto não chega, o card aparece só com o nome. */
  location?: LocationDocument;
  /** Nome usado sem o documento. */
  name?: string;
  /** Local que contém este: diferencia os de mesmo nome (o "Camps" de cada região). */
  parentName?: string;
  /** false: o código é citado, mas o local não foi cadastrado, então não há tela para abrir. */
  registered?: boolean;
  /** Aonde o card leva, no lugar da tela do local. */
  to?: string;
  /** O que a tela quer dizer do local, ex.: a chance do item nele. */
  children?: ReactNode;
}

/** Card de um local: imagem, nome, tipo, resumo e o botão que abre a tela dele. */
export function LocationCard({ extId, location, name, parentName, registered = true, to, children }: LocationCardProps) {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const route = registered ? (to ?? contentRoute(gameId, "location", extId)) : null;
  const imageId = locationImage(location);
  const iconId = currentMedia(location?.media, "icon");

  return (
    <DataCard to={route} sx={{ p: 0, height: "100%", flexDirection: "column", alignItems: "stretch", overflow: "hidden" }}>
      {imageId ? (
        <Box
          component="img"
          src={mediaUrl(imageId, "thumb")}
          alt=""
          loading="lazy"
          sx={{ width: "100%", height: 140, objectFit: "cover", display: "block" }}
        />
      ) : (
        <Stack alignItems="center" justifyContent="center" sx={{ height: 72, bgcolor: "action.hover" }}>
          <Place color="disabled" fontSize="large" />
        </Stack>
      )}
      <Stack spacing={1} sx={{ p: 1.5, flex: 1, minWidth: 0, textAlign: "left" }}>
        <Stack direction="row" spacing={1} alignItems="center">
          {iconId && <ContentIcon mediaId={iconId} kind="location" size={28} />}
          <Typography variant="body1" fontWeight={800} noWrap sx={{ flex: 1, minWidth: 0 }}>
            {location?.name ?? name ?? extId}
          </Typography>
          {location && <DataChip label={locationTypeLabel(location.locationType)} />}
        </Stack>
        {parentName && (
          <Typography variant="caption" color="text.secondary" fontWeight={700}>
            Em {parentName}
          </Typography>
        )}
        {location?.summary && (
          <Typography variant="caption" color="text.secondary">
            {location.summary}
          </Typography>
        )}
        {children}
        {route && (
          <Button
            component={RouterLink}
            to={route}
            onClick={(event: React.MouseEvent) => event.stopPropagation()}
            size="small"
            variant="outlined"
            endIcon={<ArrowForward fontSize="small" />}
            sx={{ textTransform: "none", alignSelf: "flex-end", mt: "auto !important" }}
          >
            Detalhar
          </Button>
        )}
      </Stack>
    </DataCard>
  );
}
