import { Stack } from "@mui/material";
import type { RecipeUnlock, Reference } from "../../api/content";
import { sameTarget, type ReferenceIndex } from "../../api/references";
import { ContentLabel } from "../common/ContentLabel";
import { DataChip } from "../common/DataChip";
import { UNLOCK_LABELS, unlockLabel } from "./recipeLabels";

interface RecipeUnlocksProps {
  unlocks: RecipeUnlock[];
  references: ReferenceIndex;
  /** Alvo destacado, ex.: a fórmula da página. */
  highlight?: Reference;
  size?: "small" | "medium";
  disableLink?: boolean;
}

/**
 * O que libera a receita. Conteúdo (a fórmula, o evento) vira cartão que abre a página dele, onde está como
 * conseguir; o que é só texto (a profissão e o nível) vira selo.
 */
export function RecipeUnlocks({ unlocks, references, highlight, size = "small", disableLink = false }: RecipeUnlocksProps) {
  if (unlocks.length === 0) return null;
  return (
    <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap sx={{ minWidth: 0 }}>
      {unlocks.map((unlock, index) =>
        unlock.target ? (
          <ContentLabel
            key={index}
            target={unlock.target}
            resolved={references.find(unlock.target)}
            caption={[UNLOCK_LABELS[unlock.type] ?? unlock.type, unlock.value].filter(Boolean).join(" · ")}
            highlight={Boolean(highlight && sameTarget(unlock.target, highlight))}
            variant="outlined"
            size={size}
            disableLink={disableLink}
          />
        ) : (
          <DataChip key={index} label={unlockLabel(unlock)} />
        ),
      )}
    </Stack>
  );
}
