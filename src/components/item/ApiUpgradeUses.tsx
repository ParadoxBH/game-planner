import { Box, Chip, Stack } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import type { RecipeDocument, Reference } from "../../api/content";
import { contentRoute, sameTarget, type ReferenceIndex } from "../../api/references";
import { listRowSx } from "../../theme/listRowSx";
import { formatAmount } from "../../utils/format";
import { ContentLabel } from "../common/ContentLabel";
import { recipeTitle } from "../recipe/ApiRecipeCard";
import { upgradeStep, wildcardUpgrade } from "./itemLevels";
import { PreviewTooltip } from "../preview/PreviewTooltip";

interface ApiUpgradeUsesProps {
  gameId: string;
  /** O material da página. */
  target: Reference;
  /** Melhorias de outros itens que gastam o material. */
  recipes: RecipeDocument[];
  references: ReferenceIndex;
}

interface UpgradeUse {
  item: Reference;
  /** `level` nulo: melhoria curinga, mais um nível a partir de qualquer um. */
  levels: { level: number | null; amount: number; recipe: RecipeDocument }[];
}

/**
 * Agrupa pelo item melhorado (ou pela categoria, na melhoria curinga), com os níveis em ordem e quanto do material
 * cada um gasta.
 */
function groupByItem(recipes: RecipeDocument[], target: Reference): UpgradeUse[] {
  const groups = new Map<string, UpgradeUse>();
  for (const recipe of recipes) {
    const step = upgradeStep(recipe);
    const upgraded = step?.target ?? wildcardUpgrade(recipe);
    if (!upgraded) continue;
    const amount = recipe.inputs.filter((input) => sameTarget(input.target, target)).reduce((sum, input) => sum + input.amount, 0);
    const key = `${upgraded.kind ?? ""}:${upgraded.extId}`;
    const group = groups.get(key) ?? { item: upgraded, levels: [] };
    group.levels.push({ level: step?.to ?? null, amount, recipe });
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    levels: group.levels.sort((a, b) => (a.level ?? Number.MAX_SAFE_INTEGER) - (b.level ?? Number.MAX_SAFE_INTEGER)),
  }));
}

/**
 * Onde o material entra nas melhorias de outros itens: uma linha por item melhorado, com um selo por nível
 * ("nível 3 · ×20") que leva à receita. Troca dezenas de cartões de receita por uma linha cada.
 */
export function ApiUpgradeUses({ gameId, target, recipes, references }: ApiUpgradeUsesProps) {
  const uses = groupByItem(recipes, target).sort((a, b) => references.name(a.item).localeCompare(references.name(b.item)));
  if (uses.length === 0) return null;

  return (
    <Box sx={{ border: 1, borderColor: "divider" }}>
      {uses.map((use, index) => (
        <Stack
          key={`${use.item.kind ?? ""}:${use.item.extId}`}
          direction={{ xs: "column", sm: "row" }}
          alignItems={{ xs: "stretch", sm: "center" }}
          spacing={1}
          sx={[listRowSx({ index }), { px: 1.5, py: 1 }]}
        >
          <Box sx={{ width: { sm: 260 }, flexShrink: 0, minWidth: 0 }}>
            <ContentLabel target={use.item} resolved={references.find(use.item)} />
          </Box>
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ flex: 1, minWidth: 0 }}>
            {use.levels.map(({ level, amount, recipe }) => (
              <PreviewTooltip key={recipe.extId} target={{ kind: "recipe", extId: recipe.extId }} title={recipeTitle(recipe, references)}>
                <Chip
                  size="small"
                  variant="outlined"
                  clickable
                  component={RouterLink}
                  to={contentRoute(gameId, "recipe", recipe.extId) ?? ""}
                  label={`${level === null ? "nível +1" : `nível ${level}`} · ×${formatAmount(amount)}`}
                />
              </PreviewTooltip>
            ))}
          </Stack>
        </Stack>
      ))}
    </Box>
  );
}
