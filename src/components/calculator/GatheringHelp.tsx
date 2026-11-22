import { Link } from "react-router-dom";
import { Button, Divider, Paper, Stack, Typography } from "@mui/material";
import { Category, OpenInNew } from "@mui/icons-material";
import type { GatheringTarget, ResolvedReference } from "../../api/content";
import { contentRoute } from "../../api/references";
import { DataChip } from "../common/DataChip";
import { idOf } from "./gathering";
import { GatheringCard, GatheringItems, type GatheringLayout } from "./GatheringCard";
import { GatheringItemInfo } from "./GatheringItemInfo";

const resolvedOf = (row: GatheringTarget): ResolvedReference => ({
  kind: row.target.kind ?? null,
  extId: row.target.extId,
  resolvedKind: row.target.kind ?? null,
  name: row.name,
  iconMediaId: row.iconMediaId,
});

const nameOf = (row: GatheringTarget) => row.name ?? row.target.extId;

/** Ingrediente que é categoria: qualquer membro serve, e o detalhe dela lista os membros. */
function CategoryTargetInfo({ gameId, row }: { gameId: string; row: GatheringTarget }) {
  return (
    <Paper elevation={0} sx={{ p: 3, flex: 1 }}>
      <Stack spacing={2} alignItems="flex-start">
        <Stack direction="row" spacing={1} alignItems="center">
          <Category color="primary" />
          <Typography variant="h6" fontWeight={800}>
            {nameOf(row)}
          </Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary">
          Qualquer item desta categoria serve. Faltam {row.missing}; já tenho {row.owned}.
        </Typography>
        <Button
          component={Link}
          to={contentRoute(gameId, "category", row.target.extId)!}
          size="small"
          variant="outlined"
          startIcon={<OpenInNew />}
          sx={{ textTransform: "none" }}
        >
          Ver itens da categoria
        </Button>
      </Stack>
    </Paper>
  );
}

function Section({ title, rows, selected, onSelect, chip, layout }: {
  layout: GatheringLayout;
  title: string;
  rows: GatheringTarget[];
  selected: GatheringTarget | undefined;
  onSelect: (id: string) => void;
  chip: (row: GatheringTarget) => React.ReactNode;
}) {
  if (rows.length === 0) return null;
  return (
    <Stack spacing={1}>
      <Typography variant="caption" color="text.secondary" fontWeight={800}>
        {title} ({rows.length})
      </Typography>
      <GatheringItems layout={layout} cardWidth={150}>
        {rows.map((row) => (
          <GatheringCard
            key={idOf(row)}
            layout={layout}
            target={row.target}
            resolved={resolvedOf(row)}
            selected={selected === row}
            onSelect={() => onSelect(idOf(row))}
            badge={chip(row)}
          >
            <Typography variant="caption" color="text.secondary">
              Preciso {row.needed} · Tenho {row.owned}
              {row.crafted > 0 && ` · Fabricar ${row.crafted}`}
            </Typography>
          </GatheringCard>
        ))}
      </GatheringItems>
    </Stack>
  );
}

interface GatheringHelpProps {
  gameId: string;
  /** Cada alvo do objetivo, já com os ingredientes das receitas somados. */
  rows: GatheringTarget[];
  /** Quanto tenho do alvo em Meus itens. */
  haveOf: (row: GatheringTarget) => number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  layout: GatheringLayout;
}

/**
 * Ajuda da coleta: à esquerda o que falta coletar e o que dá para fabricar com Meus itens; à direita,
 * o item escolhido, com onde encontrar, como fazer e onde comprar.
 */
export function GatheringHelp({ gameId, rows, haveOf, selectedId, onSelect, layout }: GatheringHelpProps) {
  const missing = rows.filter((row) => row.missing > 0);
  const toCraft = rows.filter((row) => row.missing === 0 && row.crafted > 0);
  const ready = rows.length - missing.length - toCraft.length;
  const listed = [...missing, ...toCraft];
  const selected = listed.find((row) => idOf(row) === selectedId) ?? listed[0];

  return (
    <Stack direction={{ xs: "column", lg: "row" }} spacing={2} sx={{ flex: 1, minHeight: 0, overflow: { lg: "hidden" } }}>
      <Paper elevation={0} sx={{ p: 2, display: "flex", flexDirection: "column", flex: { lg: layout === "cards" ? "0 0 460px" : "0 0 380px" }, minHeight: 0 }}>
        <Typography variant="subtitle2" sx={{ color: "primary.main", fontWeight: 800 }}>
          O QUE FALTA
        </Typography>
        <Divider sx={{ my: 1 }} />
        {rows.length === 0 ? (
          <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ py: 6 }}>
            Adicione objetivos na aba Geral.
          </Typography>
        ) : listed.length === 0 ? (
          <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ py: 6 }}>
            Nada falta: o objetivo está completo!
          </Typography>
        ) : (
          <Stack spacing={2} sx={{ flex: 1, minHeight: 0, overflowY: "auto", pr: 0.5 }}>
            <Section
              layout={layout}
              title="FALTA COLETAR"
              rows={missing}
              selected={selected}
              onSelect={onSelect}
              chip={(row) => <DataChip label={`Faltam ${row.missing}`} color="primary" />}
            />
            <Section
              layout={layout}
              title="FABRICAR COM MEUS ITENS"
              rows={toCraft}
              selected={selected}
              onSelect={onSelect}
              chip={(row) => <DataChip label={`Fabricar ${row.crafted}`} />}
            />
          </Stack>
        )}
        {ready > 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
            {ready} {ready === 1 ? "item já está completo" : "itens já estão completos"} com o que tenho.
          </Typography>
        )}
      </Paper>

      {!selected ? (
        <Paper elevation={0} sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", p: 4 }}>
          <Typography variant="body1" sx={{ opacity: 0.4 }}>
            Escolha um item da lista para ver onde encontrá-lo e como fazê-lo.
          </Typography>
        </Paper>
      ) : selected.target.kind === "category" ? (
        <CategoryTargetInfo gameId={gameId} row={selected} />
      ) : (
        <GatheringItemInfo key={idOf(selected)} gameId={gameId} target={selected.target} have={haveOf(selected)} status={selected} />
      )}
    </Stack>
  );
}
