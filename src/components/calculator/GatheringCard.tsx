import type { ReactNode } from "react";
import { Box, IconButton, Stack, Typography } from "@mui/material";
import { Delete } from "@mui/icons-material";
import type { Reference, ResolvedReference } from "../../api/content";
import { ContentChip } from "../common/ContentChip";
import { DataCard } from "../common/DataCard";

/** Como as listas do planejador aparecem: uma linha por item ou uma grade de cards. */
export type GatheringLayout = "list" | "cards";

/** Os itens de uma lista do planejador, um embaixo do outro ou numa grade com cards de `cardWidth` no mínimo. */
export function GatheringItems({ layout, cardWidth = 180, children }: { layout: GatheringLayout; cardWidth?: number; children: ReactNode }) {
  return layout === "cards" ? (
    <Box sx={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${cardWidth}px, 1fr))`, gap: 1, alignContent: "start" }}>
      {children}
    </Box>
  ) : (
    <Stack spacing={1}>{children}</Stack>
  );
}

interface GatheringCardProps {
  layout: GatheringLayout;
  target: Reference;
  resolved: ResolvedReference;
  selected?: boolean;
  onSelect?: () => void;
  onRemove?: () => void;
  /** Ao lado do nome, na linha; embaixo dele, no card. */
  badge?: ReactNode;
  children?: ReactNode;
}

/** Item numa lista do planejador: ícone, nome, o que vier ao lado do nome, o remover e o conteúdo abaixo. */
export function GatheringCard({ layout, target, resolved, selected, onSelect, onRemove, badge, children }: GatheringCardProps) {
  const name = resolved.name ?? target.extId;
  const remove = onRemove && (
    <IconButton
      size="small"
      color="error"
      onClick={(event) => {
        event.stopPropagation();
        onRemove();
      }}
      sx={layout === "cards" ? { position: "absolute", top: 4, right: 4 } : undefined}
    >
      <Delete fontSize="small" />
    </IconButton>
  );
  const highlight = selected ? { borderColor: "primary.main", bgcolor: "rgba(255, 68, 0, 0.08)" } : {};

  if (layout === "cards") {
    return (
      <DataCard
        onClick={onSelect}
        sx={{ p: 1.5, pt: 2, gap: 1, flexDirection: "column", alignItems: "center", textAlign: "center", ...highlight }}
      >
        {remove}
        <ContentChip target={target} resolved={resolved} size="medium" disableLink />
        <Typography
          variant="body2"
          fontWeight={600}
          title={name}
          sx={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", wordBreak: "break-word" }}
        >
          {name}
        </Typography>
        {badge && (
          <Stack direction="row" spacing={0.5} justifyContent="center" alignItems="center" flexWrap="wrap" useFlexGap>
            {badge}
          </Stack>
        )}
        {children && (
          <Stack spacing={1} alignItems="center" sx={{ width: "100%", mt: "auto" }}>
            {children}
          </Stack>
        )}
      </DataCard>
    );
  }

  return (
    <DataCard onClick={onSelect} sx={{ p: 1, gap: 1, flexDirection: "column", alignItems: "stretch", ...highlight }}>
      <Stack direction="row" spacing={1} alignItems="center">
        <ContentChip target={target} resolved={resolved} size="small" disableLink />
        <Typography variant="body2" fontWeight={600} sx={{ flex: 1, minWidth: 0 }} noWrap>
          {name}
        </Typography>
        {badge}
        {remove}
      </Stack>
      {children}
    </DataCard>
  );
}
