import { useMemo, useState } from "react";
import { Box, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import type { ReferenceIndex } from "../../api/references";
import { matchesConditions, type TimeOfDay, type WorldSample } from "../../domain/spawn/conditions";
import { ContentIcon } from "../common/ContentIcon";
import { LevelBadge } from "../common/LevelBadge";
import { previewAttributes } from "../preview/previewTarget";
import { SpawnConditionList } from "./SpawnConditions";
import type { ZoneGroup, ZoneOccupant } from "./zoneOccupants";

const PERIODS: [TimeOfDay, string][] = [
  ["dawn", "Amanhecer"],
  ["day", "Dia"],
  ["dusk", "Entardecer"],
  ["night", "Noite"],
];

interface ZoneOccupantPopupProps {
  zoneName: string;
  group: ZoneGroup;
  /** Nome da categoria principal do grupo. */
  categoryName: string | null;
  /** Clima escolhido no painel do mapa; nulo é desconhecido (não esmaece ninguém). */
  weather: string | null;
  /** Período ligado no painel de horário; vira a escolha inicial do popup. */
  timeOfDay?: TimeOfDay | null;
  references: ReferenceIndex;
  onExpand: (type: "item" | "entity", id: string) => void;
}

/** As condições de um ocupante na zona, sem a de categoria de local (já é a própria zona). */
function conditionsOf(entry: ZoneOccupant) {
  return entry.rules.flatMap((rule) => rule.conditions ?? []).filter((condition) => condition.type !== "location_category");
}

/**
 * O que nasce numa zona: um ocupante ou o grupo de uma categoria principal. Quem não casa com o clima
 * do painel e o período escolhido aqui fica esmaecido, mas continua na lista.
 */
export function ZoneOccupantPopup({ zoneName, group, categoryName, weather, timeOfDay = null, references, onExpand }: ZoneOccupantPopupProps) {
  const [period, setPeriod] = useState<TimeOfDay | null>(timeOfDay);
  const hasPeriods = useMemo(
    () => group.occupants.some((entry) => conditionsOf(entry).some((condition) => condition.type === "time_of_day")),
    [group],
  );
  const sample: WorldSample = { weather, timeOfDay: period };
  const title = group.category ? `${categoryName ?? group.category} (${group.occupants.length})` : null;

  return (
    <Stack spacing={1} sx={{ minWidth: 240, maxWidth: 320 }}>
      <Box>
        <Typography variant="subtitle2">{title ?? group.occupants[0].occupant.name ?? group.occupants[0].occupant.extId}</Typography>
        <Typography variant="caption" color="text.secondary">
          {zoneName}
        </Typography>
      </Box>
      {hasPeriods && (
        <ToggleButtonGroup
          size="small"
          exclusive
          value={period}
          onChange={(_, value: TimeOfDay | null) => setPeriod(value)}
          sx={{ "& .MuiToggleButton-root": { px: 0.75, py: 0.25, textTransform: "none", fontSize: 11 } }}
        >
          {PERIODS.map(([value, label]) => (
            <ToggleButton key={value} value={value}>
              {label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      <Stack spacing={0.75} sx={{ maxHeight: 280, overflowY: "auto", pr: 0.5 }}>
        {group.occupants.map((entry) => {
          const { occupant } = entry;
          const conditions = conditionsOf(entry);
          const off = matchesConditions(sample, conditions) === "fail";
          const name = occupant.name ?? occupant.extId;
          return (
            <Stack
              key={`${occupant.kind}:${occupant.extId}`}
              direction="row"
              spacing={1}
              alignItems="flex-start"
              {...previewAttributes(occupant)}
              onClick={() => onExpand(occupant.kind === "entity" ? "entity" : "item", occupant.extId)}
              sx={{ cursor: "pointer", opacity: off ? 0.4 : 1, transition: "opacity 0.2s" }}
            >
              <Box sx={{ position: "relative", width: 32, height: 32, flexShrink: 0 }}>
                <ContentIcon mediaId={occupant.iconMediaId} kind={occupant.kind ?? "item"} alt={name} size={32} />
                <LevelBadge level={occupant.level} />
              </Box>
              <Stack spacing={0.25} sx={{ minWidth: 0 }}>
                <Typography variant="body2" fontWeight={600} noWrap>
                  {name}
                </Typography>
                <SpawnConditionList conditions={conditions} references={references} />
              </Stack>
            </Stack>
          );
        })}
      </Stack>
    </Stack>
  );
}
