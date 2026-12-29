import { useMemo } from "react";
import { Box, Button, Chip, Stack, Typography } from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import type { LocationDocument, MapMarker, SpawnRule } from "../../api/content";
import { ContentIcon } from "../common/ContentIcon";
import { zoneContents, type GroupKeyOf } from "./zoneOccupants";
import { PreviewTooltip } from "../preview/PreviewTooltip";

interface ZoneContentsPanelProps {
  location: LocationDocument;
  markers: MapMarker[];
  rules: SpawnRule[];
  locations: LocationDocument[];
  /** Grupo de cada ocupante (nó do layout ou categoria principal) e o nome dele na tela. */
  groupKeyOf: GroupKeyOf;
  groupLabel: (key: string) => string;
  /** Ordem dos grupos; sem ela, os maiores primeiro. */
  groupRank?: (key: string) => number;
  onExpand: (type: "item" | "entity", id: string) => void;
  onEdit?: () => void;
}

/**
 * Painel lateral de uma zona do mapa: o que há nela, agrupado como no filtro. Ponto fixo dentro da área conta
 * quantos são; o que nasce na zona por regra (peixe no lago) aparece vazado. Calculado só quando o painel abre.
 */
export function ZoneContentsPanel({
  location,
  markers,
  rules,
  locations,
  groupKeyOf,
  groupLabel,
  groupRank,
  onExpand,
  onEdit,
}: ZoneContentsPanelProps) {
  const groups = useMemo(
    () => zoneContents(location, markers, rules, locations, groupKeyOf, groupRank),
    [location, markers, rules, locations, groupKeyOf, groupRank],
  );
  const name = location.name ?? location.extId;
  const total = groups.reduce((sum, group) => sum + group.entries.length, 0);

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6">{name}</Typography>
        {location.summary && (
          <Typography variant="caption" color="text.secondary">
            {location.summary}
          </Typography>
        )}
      </Box>
      {total === 0 ? (
        <Typography variant="caption" color="text.secondary">
          Nada cadastrado nesta zona.
        </Typography>
      ) : (
        <Stack spacing={2}>
          {groups.map((group) => (
            <Box key={group.key ?? "__outros__"}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary", textTransform: "uppercase" }}>
                {group.key === null ? "Outros" : groupLabel(group.key)} ({group.entries.length})
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 0.5 }}>
                {group.entries.map(({ occupant, points, byRule }) => {
                  const label = occupant.name ?? occupant.extId;
                  const detail = [points > 0 ? `${points} ponto(s) aqui` : null, byRule ? "nasce na zona" : null]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <PreviewTooltip key={`${occupant.kind}:${occupant.extId}`} target={occupant} note={detail} title={detail} arrow>
                      <Chip
                        size="small"
                        variant={byRule && points === 0 ? "outlined" : "filled"}
                        icon={<ContentIcon mediaId={occupant.iconMediaId} kind={occupant.kind ?? "item"} alt="" size={16} />}
                        label={points > 1 ? `${label} ×${points}` : label}
                        onClick={() => onExpand(occupant.kind === "entity" ? "entity" : "item", occupant.extId)}
                      />
                    </PreviewTooltip>
                  );
                })}
              </Stack>
            </Box>
          ))}
        </Stack>
      )}
      {onEdit && (
        <Button size="small" startIcon={<EditIcon />} onClick={onEdit} sx={{ textTransform: "none", alignSelf: "flex-start" }}>
          Editar local
        </Button>
      )}
    </Stack>
  );
}
