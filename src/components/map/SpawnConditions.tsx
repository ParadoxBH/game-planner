import { Stack, Tooltip } from "@mui/material";
import type { SpawnCondition } from "../../api/content";
import type { ReferenceIndex } from "../../api/references";
import { GATING_TYPES } from "../../domain/spawn/conditions";
import { ContentLabel } from "../common/ContentLabel";
import { DataChip } from "../common/DataChip";
import { describeCondition } from "./spawnConditionLabels";

interface SpawnConditionListProps {
  conditions: SpawnCondition[];
  references?: ReferenceIndex;
  /** Só as que filtram, para a tela que já explica as descritivas de outro jeito. */
  gatingOnly?: boolean;
  /** Troca a tela do item ou da entidade por outra coisa, ex.: o resumo no painel do mapa. */
  onOpen?: (type: "entity" | "item", id: string) => void;
}

/**
 * As condições de um ponto de surgimento, como chips; a que pede um item ou entidade é um cartão dele. Linha negada sai em cor de erro: ela diz onde
 * a regra deixa de valer, e confundir isso com o contrário inverteria o sentido.
 */
export function SpawnConditionList({ conditions, references, gatingOnly, onOpen }: SpawnConditionListProps) {
  const shown = gatingOnly ? conditions.filter((condition) => GATING_TYPES.has(condition.type)) : conditions;
  if (shown.length === 0) return null;

  return (
    <Stack direction="row" flexWrap="wrap" alignItems="center" gap={0.5}>
      {shown.map((condition, index) => {
        const target = condition.target;
        const resolved = target ? references?.find(target) : undefined;
        const kind = resolved?.resolvedKind ?? target?.kind;
        if (target && (kind === "item" || kind === "entity")) {
          return (
            <ContentLabel
              key={`${condition.type}-${index}`}
              target={target}
              resolved={resolved}
              caption={describeCondition(condition, references, false)}
              variant="outlined"
              onClick={onOpen && (() => onOpen(kind, target.extId))}
              // O nome inteiro, mesmo no popup estreito: é ele que diz qual item usar.
              sx={{ "& .content-label-name": { whiteSpace: "normal" }, ...(condition.negated && { borderColor: "error.main" }) }}
            />
          );
        }
        const text = describeCondition(condition, references);
        return (
          <Tooltip key={`${condition.type}-${index}`} title={text}>
            <DataChip
              size="small"
              label={text}
              color={condition.negated ? "error" : undefined}
              variant={condition.negated ? "outlined" : "filled"}
            />
          </Tooltip>
        );
      })}
    </Stack>
  );
}
