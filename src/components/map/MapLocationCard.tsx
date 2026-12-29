import { Avatar, Box, Skeleton, Stack, Typography } from "@mui/material";
import { ChevronRight } from "@mui/icons-material";
import type { LocationDocument, MarkerOccupant } from "../../api/content";
import { currentMedia, mediaUrl } from "../../api/references";
import { ContentIcon } from "../common/ContentIcon";
import { DataCard } from "../common/DataCard";
import { DataChip } from "../common/DataChip";
import { locationImage } from "../location/locationLabels";
import { typeLabel } from "./MapFilterDrawer";
import { occupantKey, type LocationTypeGroup } from "./locationTree";
import { PreviewTooltip } from "../preview/PreviewTooltip";

/** Resumo de uma palavra só é código do jogo (Zone2_Tier3), não texto para ler. */
const isCode = (text: string) => !/\s/.test(text.trim());

interface MapLocationCardProps {
  location: LocationDocument;
  to: string | null;
  /** O que há dentro do local, por tipo. */
  inside: LocationTypeGroup[];
  /** Ocupantes que representam o local. */
  highlights?: MarkerOccupant[];
  /** Os ocupantes ainda estão chegando: guarda o lugar dos ícones. */
  loading?: boolean;
  /** Outro card da lista tem o mesmo nome: mostra o código para distinguir. */
  ambiguous?: boolean;
}

/** Um local no dashboard do mapa: nome, o que contém e os ícones do que se encontra nele. */
export function MapLocationCard({ location, to, inside, highlights = [], loading = false, ambiguous = false }: MapLocationCardProps) {
  const name = location.name ?? location.extId;
  const iconId = currentMedia(location.media, "icon");
  const imageId = locationImage(location);
  const prose = location.summary && !isCode(location.summary) ? location.summary : location.description;

  return (
    <DataCard
      to={to}
      sx={{
        height: "100%",
        flexDirection: "column",
        alignItems: "stretch",
        gap: 1,
        textAlign: "left",
        ...(imageId && {
          backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.85) 100%), url(${mediaUrl(imageId, "thumb")})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }),
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center">
        {iconId && <Avatar src={mediaUrl(iconId)} alt="" variant="rounded" sx={{ width: 32, height: 32 }} />}
        <Typography variant="subtitle1" component="h3" fontWeight={800} sx={{ flex: 1, minWidth: 0, lineHeight: 1.25, overflowWrap: "anywhere" }}>
          {name}
        </Typography>
        {to && <ChevronRight fontSize="small" color="action" />}
      </Stack>
      {ambiguous && (
        <Typography variant="caption" color="text.disabled" sx={{ overflowWrap: "anywhere" }}>
          {location.summary ?? location.extId}
        </Typography>
      )}
      {prose && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            whiteSpace: "pre-line",
            overflowWrap: "anywhere",
            display: "-webkit-box",
            WebkitLineClamp: 3,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {prose}
        </Typography>
      )}
      {inside.length > 0 && (
        <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
          {inside.map((group) => (
            <DataChip key={group.type} label={`${typeLabel(group.type)}: ${group.locations.length}`} />
          ))}
        </Stack>
      )}
      {loading ? (
        <Skeleton variant="rounded" height={36} sx={{ mt: "auto" }} />
      ) : (
        highlights.length > 0 && (
          <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" sx={{ mt: "auto" }}>
            {highlights.map((occupant) => (
              <PreviewTooltip key={occupantKey(occupant)} target={occupant} title={occupant.name ?? occupant.extId}>
                <Box
                  data-above-link=""
                  sx={{ width: 36, height: 36, display: "grid", placeItems: "center", borderRadius: 1, bgcolor: "rgba(255,255,255,0.05)" }}
                >
                  <ContentIcon mediaId={occupant.iconMediaId} kind={occupant.kind} alt={occupant.name ?? occupant.extId} size={30} />
                </Box>
              </PreviewTooltip>
            ))}
          </Stack>
        )
      )}
    </DataCard>
  );
}
