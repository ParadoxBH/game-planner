import { useMemo, useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import {
  Box,
  Button,
  Divider,
  FormControlLabel,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { Add, CheckCircle, ClearAll, HelpOutline, Remove, ViewList } from "@mui/icons-material";
import type { GatheringQuantity, GatheringTarget, Reference, RecipeDocument, ResolvedReference } from "../../api/content";
import { sameTarget } from "../../api/references";
import { useContentDocuments, useGatheringPlan } from "../../api/useContent";
import { useStoredState } from "../../hooks/useCollectedMembers";
import { usePlatform } from "../../hooks/usePlatform";
import { useViewMode } from "../../hooks/useViewMode";
import { ApiContentSelector } from "../common/ApiContentSelector";
import { ContentChip } from "../common/ContentChip";
import { DataChip } from "../common/DataChip";
import { StyledContainer } from "../common/StyledContainer";
import { ViewModeSelector } from "../common/ViewModeSelector";
import { CollectionProgress } from "../item/CollectionProgress";
import { GatheringCard, GatheringItems, type GatheringLayout } from "./GatheringCard";
import { GatheringHelp } from "./GatheringHelp";
import {
  idOf,
  isRecipe,
  objectiveTargets,
  recipeNeeds,
  type ListedItem,
  type ObjectiveEntry,
  type OwnedItem,
} from "./gathering";

type ListKind = "objective" | "owned";
type View = "general" | "help";

const NO_ENTRIES: ObjectiveEntry[] = [];
const NO_OWNED: OwnedItem[] = [];

/** Quantidade digitada como inteiro não negativo; vazio ou inválido vale 0. */
const toCount = (value: string) => Math.max(0, Math.floor(Number(value) || 0));

/** Mudança a partir do valor atual, para cliques seguidos somarem. */
type CountChange = (current: number) => number;

/** Quantidade com − e +, nunca abaixo de `min`. Não seleciona a linha em que está. */
function AmountField({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (change: CountChange) => void }) {
  return (
    <Stack direction="row" spacing={0.25} alignItems="center" onClick={(event) => event.stopPropagation()}>
      <IconButton size="small" disabled={value <= min} onClick={() => onChange((current) => Math.max(min, current - 1))}>
        <Remove fontSize="small" />
      </IconButton>
      <TextField
        type="number"
        size="small"
        label={label}
        value={value}
        onChange={(event) => {
          const typed = Math.max(min, toCount(event.target.value));
          onChange(() => typed);
        }}
        inputProps={{ min, style: { textAlign: "center", padding: "4px 8px" } }}
        sx={{ width: 72 }}
      />
      <IconButton size="small" onClick={() => onChange((current) => current + 1)}>
        <Add fontSize="small" />
      </IconButton>
    </Stack>
  );
}

interface ListPanelProps {
  title: string;
  /** Largura fixa da coluna na tela larga; sem ela, a coluna ocupa o espaço que sobra. */
  width?: number;
  layout: GatheringLayout;
  /** Largura mínima de cada card na grade. */
  cardWidth?: number;
  count: number;
  onAdd: () => void;
  onClear: () => void;
  /** Entre o título e a lista, quando ela tem itens. */
  summary?: ReactNode;
  emptyMessage: string;
  children: ReactNode;
}

/** Coluna com título, Adicionar e Limpar, e a lista rolando por baixo. */
function ListPanel({ title, width, layout, cardWidth, count, onAdd, onClear, summary, emptyMessage, children }: ListPanelProps) {
  return (
    <Paper
      elevation={0}
      sx={{ p: 2, display: "flex", flexDirection: "column", flex: { lg: width ? `0 0 ${width}px` : 1 }, minWidth: 0, minHeight: 0 }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Typography variant="subtitle2" sx={{ color: "primary.main", fontWeight: 800 }}>
          {title}
        </Typography>
        <Stack direction="row" spacing={1}>
          {count > 0 && (
            <Button startIcon={<ClearAll />} color="inherit" size="small" onClick={onClear}>
              Limpar
            </Button>
          )}
          <Button startIcon={<Add />} variant="contained" size="small" onClick={onAdd}>
            Adicionar
          </Button>
        </Stack>
      </Stack>

      {count > 0 && summary && <Stack sx={{ mt: 1.5 }}>{summary}</Stack>}

      <Divider sx={{ my: 1 }} />

      {count === 0 ? (
        <Stack alignItems="center" justifyContent="center" sx={{ flex: 1, py: 8, opacity: 0.6, textAlign: "center" }}>
          <Typography variant="body2">{emptyMessage}</Typography>
          <Typography variant="caption">Clique em "Adicionar" para começar.</Typography>
        </Stack>
      ) : (
        <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", pr: 0.5 }}>
          <GatheringItems layout={layout} cardWidth={cardWidth}>
            {children}
          </GatheringItems>
        </Box>
      )}
    </Paper>
  );
}

const resolvedOf = (row: GatheringTarget | undefined, target: Reference): ResolvedReference => ({
  kind: target.kind ?? null,
  extId: target.extId,
  resolvedKind: target.kind ?? null,
  name: row?.name ?? null,
  iconMediaId: row?.iconMediaId ?? null,
});

/** Parte do alvo que já está garantida (tenho ou dá para fabricar), de 0 a 1. */
const coverage = (row: GatheringTarget | undefined) => (row && row.needed > 0 ? (row.needed - row.missing) / row.needed : 0);

/**
 * Planejador de coleta. Na aba Geral, o objetivo (itens, ou receitas cujos ingredientes viram alvos)
 * ao lado de Meus itens; o servidor desconta de cada alvo o que tenho dele e o que dá para fabricar
 * com o resto. Na aba Ajuda, o que falta e, do item escolhido, onde encontrar e como fazer. As duas
 * listas ficam guardadas no navegador, por jogo.
 */
export function GatheringPlanner() {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const [entries, setEntries] = useStoredState<ObjectiveEntry[]>(`gp_gathering_${gameId}`, NO_ENTRIES);
  const [owned, setOwned] = useStoredState<OwnedItem[]>(`gp_inventory_${gameId}`, NO_OWNED);
  const [view, setView] = useState<View>("general");
  const [helpSelectedId, setHelpSelectedId] = useState<string | null>(null);
  const [hideDone, setHideDone] = useState(false);
  const [adding, setAdding] = useState<ListKind | null>(null);
  const [viewMode, setViewMode] = useViewMode("gathering", "list");
  // No celular não há grade: o seletor nem oferece cards.
  const { isMobile } = usePlatform();
  const layout: GatheringLayout = !isMobile && viewMode === "cards" ? "cards" : "list";
  const cards = layout === "cards";

  const ownedAmounts = useMemo(() => new Map(owned.map((item) => [idOf(item), item.amount])), [owned]);
  const haveOf = (item: { target: Reference }) => ownedAmounts.get(idOf(item)) ?? 0;

  const recipeIds = entries.filter(isRecipe).map((entry) => entry.target.extId);
  const recipes = useContentDocuments<RecipeDocument>(gameId, "recipes", recipeIds);

  const planTargets = useMemo(() => objectiveTargets(entries, recipes), [entries, recipes]);
  const planOwned = useMemo<GatheringQuantity[]>(
    () => owned.map((item) => ({ target: item.target, amount: item.amount })),
    [owned],
  );
  const plan = useGatheringPlan(gameId, planTargets, planOwned);

  // Do plano, quando ele já é desta lista; até lá (ou se falhar), conta só o que tenho do próprio alvo.
  const rows: GatheringTarget[] = planTargets.map((quantity) => {
    const planned = plan.data?.targets.find((candidate) => sameTarget(candidate.target, quantity.target));
    if (planned && planned.needed === quantity.amount) return planned;
    const entry = entries.find((candidate) => sameTarget(candidate.target, quantity.target));
    const have = Math.min(haveOf(quantity), quantity.amount);
    return {
      target: quantity.target,
      name: planned?.name ?? entry?.resolved.name ?? null,
      iconMediaId: planned?.iconMediaId ?? entry?.resolved.iconMediaId ?? null,
      needed: quantity.amount,
      owned: have,
      crafted: 0,
      missing: quantity.amount - have,
      crafts: [],
    };
  });
  const rowOf = (target: Reference) => rows.find((row) => sameTarget(row.target, target));
  const used = new Map((plan.data?.used ?? []).map((amount) => [idOf(amount), amount.amount]));
  const listed = new Set(entries.filter((entry) => !isRecipe(entry)).map(idOf));

  const isDone = (entry: ObjectiveEntry) => {
    if (!isRecipe(entry)) return rowOf(entry.target)?.missing === 0;
    const recipe = recipes.get(entry.target.extId);
    return Boolean(recipe) && recipe!.inputs.every((input) => rowOf(input.target)?.missing === 0);
  };
  const visible = hideDone ? entries.filter((entry) => !isDone(entry)) : entries;
  const progress = {
    done: rows.reduce((sum, row) => sum + row.needed - row.missing, 0),
    total: rows.reduce((sum, row) => sum + row.needed, 0),
  };
  const doneCount = entries.filter(isDone).length;
  const missingCount = rows.filter((row) => row.missing > 0).length;

  const openHelp = (target: Reference) => {
    setHelpSelectedId(idOf({ target }));
    setView("help");
  };

  const changeNeeded = (target: Reference, change: CountChange) =>
    setEntries((previous) =>
      previous.map((entry) => (sameTarget(entry.target, target) ? { ...entry, needed: Math.max(1, change(entry.needed)) } : entry)),
    );

  /** Muda quanto tenho do item; chegando a zero, ele sai de Meus itens. */
  const changeOwned = (item: ListedItem, change: CountChange) =>
    setOwned((previous) => {
      const current = previous.find((candidate) => sameTarget(candidate.target, item.target));
      const amount = Math.max(0, change(current?.amount ?? 0));
      if (amount === 0) return previous.filter((candidate) => candidate !== current);
      return current
        ? previous.map((candidate) => (candidate === current ? { ...candidate, amount } : candidate))
        : [...previous, { target: item.target, resolved: item.resolved, amount }];
    });

  const add = (selection: ResolvedReference) => {
    const item: ListedItem = {
      target: { kind: selection.resolvedKind ?? selection.kind, extId: selection.extId },
      resolved: selection,
    };
    if (adding === "objective") {
      setEntries((previous) =>
        previous.some((entry) => sameTarget(entry.target, item.target))
          ? previous.map((entry) => (sameTarget(entry.target, item.target) ? { ...entry, needed: entry.needed + 1 } : entry))
          : [...previous, { ...item, needed: 1 }],
      );
    } else {
      changeOwned(item, (current) => current + 1);
    }
    setAdding(null);
  };

  const removeEntry = (target: Reference) =>
    setEntries((previous) => previous.filter((candidate) => !sameTarget(candidate.target, target)));

  const statusLine = (row: GatheringTarget | undefined, done: boolean) => (
    <Stack sx={{ flex: 1, minWidth: 0, textAlign: cards ? "center" : "right" }}>
      <Typography variant="caption" color="text.secondary" noWrap>
        Tenho {row?.owned ?? 0}
        {(row?.crafted ?? 0) > 0 && ` · Fabricar ${row!.crafted}`}
      </Typography>
      <Typography variant="caption" fontWeight={800} color={done ? "success.light" : "primary.light"}>
        {done ? "Concluído" : `Faltam ${row?.missing ?? 0}`}
      </Typography>
    </Stack>
  );

  const objectiveRow = (entry: ObjectiveEntry) => {
    const done = isDone(entry);
    const bar = (value: number) => (
      <LinearProgress
        variant="determinate"
        value={value * 100}
        color={done ? "success" : "primary"}
        sx={{ height: 4, borderRadius: 2 }}
      />
    );

    if (!isRecipe(entry)) {
      const row = rowOf(entry.target);
      return (
        <GatheringCard
          key={idOf(entry)}
          layout={layout}
          target={entry.target}
          resolved={entry.resolved}
          onSelect={() => openHelp(entry.target)}
          onRemove={() => removeEntry(entry.target)}
          badge={done && <CheckCircle color="success" fontSize="small" />}
        >
          <Stack direction={cards ? "column-reverse" : "row"} spacing={1} alignItems="center" sx={{ width: "100%" }}>
            <AmountField label="Preciso" value={entry.needed} min={1} onChange={(change) => changeNeeded(entry.target, change)} />
            {statusLine(row, done)}
          </Stack>
          {row && row.needed !== entry.needed && (
            <Typography variant="caption" color="text.secondary">
              Somando as receitas do objetivo, são {row.needed} ao todo.
            </Typography>
          )}
          {bar(coverage(row))}
        </GatheringCard>
      );
    }

    const recipe = recipes.get(entry.target.extId);
    const needs = recipe ? recipeNeeds(recipe, entry.needed) : [];
    const doneInputs = needs.filter((need) => rowOf(need.target)?.missing === 0).length;
    const covered = needs.length ? needs.reduce((sum, need) => sum + coverage(rowOf(need.target)), 0) / needs.length : 0;
    return (
      <GatheringCard
        key={idOf(entry)}
        layout={layout}
        target={entry.target}
        resolved={entry.resolved}
        onRemove={() => removeEntry(entry.target)}
        badge={
          <>
            <DataChip label="Receita" />
            {done && <CheckCircle color="success" fontSize="small" />}
          </>
        }
      >
        <Stack direction={cards ? "column-reverse" : "row"} spacing={1} alignItems="center" sx={{ width: "100%" }}>
          <AmountField label="Vezes" value={entry.needed} min={1} onChange={(change) => changeNeeded(entry.target, change)} />
          <Typography variant="caption" color="text.secondary" sx={{ flex: 1, textAlign: cards ? "center" : "right" }}>
            {recipe ? `${doneInputs} de ${needs.length} ingredientes prontos` : "Carregando receita..."}
          </Typography>
        </Stack>
        {needs.length > 0 && (
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap justifyContent={cards ? "center" : "flex-start"}>
            {needs.map((need) => {
              const row = rowOf(need.target);
              const ready = row?.missing === 0;
              return (
                <Box
                  key={idOf(need)}
                  onClick={(event) => {
                    event.stopPropagation();
                    openHelp(need.target);
                  }}
                  title={`${row?.name ?? need.target.extId}: ${ready ? "pronto" : `faltam ${row?.missing ?? need.amount}`}`}
                  sx={{ position: "relative", cursor: "pointer", opacity: ready ? 0.6 : 1 }}
                >
                  <ContentChip target={need.target} resolved={resolvedOf(row, need.target)} amount={need.amount} size="small" disableLink />
                  {ready && (
                    <CheckCircle color="success" sx={{ position: "absolute", top: -4, right: -4, fontSize: 14 }} />
                  )}
                </Box>
              );
            })}
          </Stack>
        )}
        {bar(covered)}
      </GatheringCard>
    );
  };

  return (
    <StyledContainer
      title="Planejador de coleta"
      label="Monte o objetivo, informe o que já tem e veja o que falta e onde encontrar."
      searchEnd={
        <Stack direction="row" spacing={1} alignItems="center">
        <ViewModeSelector mode={viewMode} onChange={setViewMode} modes={["list", "cards"]} />
        <Tabs value={view} onChange={(_event, next: View) => setView(next)}>
          <Tab value="general" label="Geral" icon={<ViewList fontSize="small" />} iconPosition="start" sx={{ textTransform: "none", minHeight: 48 }} />
          <Tab
            value="help"
            label={missingCount > 0 ? `Ajuda (${missingCount})` : "Ajuda"}
            icon={<HelpOutline fontSize="small" />}
            iconPosition="start"
            sx={{ textTransform: "none", minHeight: 48 }}
          />
        </Tabs>
        </Stack>
      }
    >
      {view === "help" ? (
        <GatheringHelp
          gameId={gameId}
          rows={rows}
          haveOf={haveOf}
          selectedId={helpSelectedId}
          onSelect={setHelpSelectedId}
          layout={layout}
        />
      ) : (
        <Stack direction={{ xs: "column", lg: "row" }} spacing={2} sx={{ flex: 1, minHeight: 0, overflow: { lg: "hidden" } }}>
          <ListPanel
            title="OBJETIVO"
            layout={layout}
            cardWidth={240}
            count={entries.length}
            onAdd={() => setAdding("objective")}
            onClear={() => setEntries(NO_ENTRIES)}
            emptyMessage="Nenhum objetivo ainda: adicione itens ou receitas."
            summary={
              <Stack spacing={1}>
                <CollectionProgress progress={progress} />
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="caption" color="text.secondary">
                    {doneCount} de {entries.length} {entries.length === 1 ? "objetivo concluído" : "objetivos concluídos"}
                  </Typography>
                  <FormControlLabel
                    control={<Switch size="small" checked={hideDone} onChange={(event) => setHideDone(event.target.checked)} />}
                    label={<Typography variant="caption">Ocultar concluídos</Typography>}
                    sx={{ mr: 0 }}
                  />
                </Stack>
                {plan.isError && (
                  <Typography variant="caption" color="error">
                    Não deu para calcular o que fabricar com Meus itens: {plan.error.message}
                  </Typography>
                )}
              </Stack>
            }
          >
            {visible.length === 0 && (
              <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ py: 4, gridColumn: "1 / -1" }}>
                Tudo coletado!
              </Typography>
            )}
            {visible.map(objectiveRow)}
          </ListPanel>

          <ListPanel
            title="MEUS ITENS"
            width={cards ? 460 : 380}
            layout={layout}
            cardWidth={150}
            count={owned.length}
            onAdd={() => setAdding("owned")}
            onClear={() => setOwned(NO_OWNED)}
            emptyMessage="Nenhum item guardado."
            summary={
              <Typography variant="caption" color="text.secondary">
                {owned.length} {owned.length === 1 ? "item" : "itens"}, {owned.reduce((sum, item) => sum + item.amount, 0)} no total
              </Typography>
            }
          >
            {owned.map((item) => (
              <GatheringCard
                key={idOf(item)}
                layout={layout}
                target={item.target}
                resolved={item.resolved}
                onRemove={() => changeOwned(item, () => 0)}
                badge={
                  <>
                    {listed.has(idOf(item)) && <DataChip label="No objetivo" color="primary" />}
                    {used.has(idOf(item)) && <DataChip label={`Usa ${used.get(idOf(item))}`} />}
                  </>
                }
              >
                <AmountField label="Tenho" value={item.amount} min={1} onChange={(change) => changeOwned(item, change)} />
              </GatheringCard>
            ))}
          </ListPanel>
        </Stack>
      )}

      <ApiContentSelector
        open={adding !== null}
        onClose={() => setAdding(null)}
        onConfirm={add}
        gameId={gameId}
        title={adding === "owned" ? "Adicionar aos meus itens" : "Adicionar ao objetivo"}
        kinds={adding === "owned" ? ["items"] : ["items", "recipes"]}
      />
    </StyledContainer>
  );
}
