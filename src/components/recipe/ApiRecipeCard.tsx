import { Stack, Typography } from "@mui/material";
import { ArrowForward } from "@mui/icons-material";
import { Link as RouterLink, useParams } from "react-router-dom";
import type { RecipeDocument, RecipeUnlock, Reference } from "../../api/content";
import { contentRoute, sameTarget, type ReferenceIndex } from "../../api/references";
import { formatDuration } from "../../utils/format";
import { ContentChip } from "../common/ContentChip";
import { ContentIcon } from "../common/ContentIcon";
import { PLAIN_LINK_SX } from "../common/LinkOverlay";
import { ContentReferences } from "../common/ContentLabel";
import { DataCard } from "../common/DataCard";
import { DataChip } from "../common/DataChip";
import { isUpgrade } from "../item/itemLevels";
import { UNLOCK_LABELS } from "./recipeLabels";
import { stationEntries } from "./recipeStations";
import { PreviewTooltip } from "../preview/PreviewTooltip";

export function unlockLabel(unlock: RecipeUnlock, references: ReferenceIndex): string {
  const parts = [unlock.target ? references.name(unlock.target) : null, unlock.value].filter(Boolean);
  return `${UNLOCK_LABELS[unlock.type] ?? unlock.type}: ${parts.join(" · ")}`;
}

/** Nome de exibição: o da receita ou, sem ele, o do primeiro produto. */
export function recipeTitle(recipe: RecipeDocument, references: ReferenceIndex): string {
  const firstOutput = recipe.outputs[0];
  return recipe.name ?? (firstOutput ? references.find(firstOutput.target)?.name : null) ?? recipe.extId;
}

interface ApiRecipeCardProps {
  recipe: RecipeDocument;
  /** Referências resolvidas da tela onde o card aparece. */
  references: ReferenceIndex;
  /** Alvo destacado nos ingredientes e produtos, ex.: o item da página. */
  highlight?: Reference;
  /** Substitui a navegação para o detalhe, ex.: escolher a receita num diálogo. */
  onClick?: () => void;
  /** Bancadas lado a lado em vez da lista vertical, ex.: na página da entidade. */
  inlineStations?: boolean;
}

/** Receita vinda da API: ingredientes, produtos, bancadas, desbloqueio e tempo. */
export function ApiRecipeCard({ recipe, references, highlight, onClick, inlineStations = false }: ApiRecipeCardProps) {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const isHighlight = (target: Reference) => Boolean(highlight && sameTarget(target, highlight));

  return (
    <DataCard
      onClick={onClick}
      to={onClick ? null : contentRoute(gameId, "recipe", recipe.extId)}
      sx={{ p: 1.5, flexDirection: "column", alignItems: "stretch", gap: 1.5, height: "100%" }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Typography variant="body2" fontWeight={700} noWrap>
          {recipeTitle(recipe, references)}
        </Typography>
        <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
          {isUpgrade(recipe) && <DataChip label="Melhoria" />}
          {recipe.craftTimeSeconds ? <DataChip label={formatDuration(recipe.craftTimeSeconds)} /> : null}
        </Stack>
      </Stack>

      <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" useFlexGap sx={{ py: 0.5 }}>
        {recipe.inputs.map((input, index) => (
          <ContentChip
            key={`input-${index}`}
            target={input.target}
            resolved={references.find(input.target)}
            amount={input.amount}
            level={input.level}
            levelOperator={input.levelOperator}
            notConsumed={input.notConsumed}
            highlight={isHighlight(input.target)}
            size="medium"
            disableLink={Boolean(onClick)}
          />
        ))}
        <ArrowForward sx={{ color: "text.disabled" }} />
        {recipe.outputs.map((output, index) => (
          <ContentChip
            key={`output-${index}`}
            target={output.target}
            resolved={references.find(output.target)}
            amount={output.amount}
            level={output.level}
            chance={output.chance}
            highlight={isHighlight(output.target)}
            product
            size="medium"
            disableLink={Boolean(onClick)}
          />
        ))}
      </Stack>

      {(recipe.stations.length > 0 || recipe.unlock.length > 0) && (
        <Stack spacing={1}>
          <ContentReferences entries={stationEntries(recipe, references, Boolean(onClick))} inline={inlineStations} />
          {recipe.unlock.length > 0 && (
            <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap>
              {recipe.unlock.map((unlock, index) => (
                <DataChip key={`unlock-${index}`} label={unlockLabel(unlock, references)} />
              ))}
            </Stack>
          )}
        </Stack>
      )}
    </DataCard>
  );
}

/** Receita na visão em ícones: o do primeiro produto. */
export function ApiRecipeIcon({ recipe, references }: { recipe: RecipeDocument; references: ReferenceIndex }) {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const output = recipe.outputs[0];
  const resolved = output ? references.find(output.target) : undefined;
  return (
    <PreviewTooltip target={{ kind: "recipe", extId: recipe.extId }} title={`${recipeTitle(recipe, references)} (${recipe.extId})`}>
      <Stack
        component={RouterLink}
        to={contentRoute(gameId, "recipe", recipe.extId)!}
        alignItems="center"
        justifyContent="center"
        sx={{ ...PLAIN_LINK_SX, width: "100%", height: "100%", p: 1 }}
      >
        <ContentIcon mediaId={resolved?.iconMediaId} kind={resolved?.resolvedKind ?? "recipe"} size={56} />
      </Stack>
    </PreviewTooltip>
  );
}
