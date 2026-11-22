import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button, CircularProgress, Grid, Paper, Stack, Tab, Tabs, Typography } from "@mui/material";
import { Bolt, Construction, Handyman, Map as MapIcon, OpenInNew, Place, Storefront, TravelExplore } from "@mui/icons-material";
import { ApiError } from "../../api/ApiError";
import type { CraftAmount, GatheringTarget, ItemDocument, ItemRelated, Reference, ResolvedReference } from "../../api/content";
import { contentRoute, ReferenceIndex, resolvedFrom } from "../../api/references";
import { useContentDetails } from "../../api/useContent";
import { ApiDroppedBy } from "../common/ApiRelatedLists";
import { ContentChip } from "../common/ContentChip";
import { DataCard } from "../common/DataCard";
import { DataChip } from "../common/DataChip";
import { DetainItem } from "../common/DetainItem";
import { SpawnPointsByMap } from "../common/SpawnPointsByMap";
import { ApiRecipeCard } from "../recipe/ApiRecipeCard";
import { ApiShopOffers, offersFor } from "../shop/ApiShopOffers";

type InfoTab = "find" | "craft" | "buy";

const TABS: { value: InfoTab; label: string; icon: React.ReactElement }[] = [
  { value: "find", label: "Onde encontrar", icon: <TravelExplore fontSize="small" /> },
  { value: "craft", label: "Como fazer", icon: <Construction fontSize="small" /> },
  { value: "buy", label: "Comprar", icon: <Storefront fontSize="small" /> },
];

/** Situação de um alvo da coleta, como o plano devolve. */
export type GatheringStatus = Pick<GatheringTarget, "needed" | "owned" | "crafted" | "missing" | "crafts">;

interface GatheringItemInfoProps {
  gameId: string;
  target: Reference;
  /** Quanto tenho do item em Meus itens. */
  have: number;
  /** Ausente quando o item só está em Meus itens, fora da lista de coleta. */
  status?: GatheringStatus;
}

const resolvedAmount = (amount: CraftAmount): ResolvedReference => ({
  kind: amount.target.kind ?? null,
  extId: amount.target.extId,
  resolvedKind: amount.target.kind ?? null,
  name: amount.name,
  iconMediaId: amount.iconMediaId,
});

/** As receitas que dá para fazer com Meus itens, e o que cada uma gasta de lá. */
function CraftsFromOwned({ gameId, status }: { gameId: string; status: GatheringStatus }) {
  return (
    <Paper elevation={0} sx={{ p: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
        <Handyman color="primary" fontSize="small" />
        <Typography variant="subtitle2" fontWeight={700}>
          Fabricar com meus itens
        </Typography>
        <DataChip label={`+${status.crafted}`} color="primary" />
      </Stack>
      <Stack spacing={1}>
        {status.crafts.map((craft) => (
          <DataCard key={craft.recipe} sx={{ p: 1, gap: 1, flexWrap: "wrap" }}>
            <Typography
              component={Link}
              to={contentRoute(gameId, "recipe", craft.recipe)!}
              variant="body2"
              fontWeight={700}
              sx={{ color: "inherit" }}
            >
              {craft.name ?? craft.recipe}
            </Typography>
            <DataChip label={`×${craft.batches}`} />
            {craft.stations.length > 0 && (
              <Typography variant="caption" color="text.secondary">
                {craft.stations.map((station) => station.name ?? station.extId).join(", ")}
              </Typography>
            )}
            <Stack direction="row" spacing={0.5} sx={{ ml: "auto" }}>
              {craft.consumed.map((amount) => (
                <ContentChip
                  key={amount.target.extId}
                  target={amount.target}
                  resolved={resolvedAmount(amount)}
                  amount={amount.amount}
                  size="small"
                />
              ))}
            </Stack>
          </DataCard>
        ))}
      </Stack>
    </Paper>
  );
}

/**
 * O que ajuda a coletar um item da lista: onde ele aparece ou dropa, as receitas que o fabricam e as
 * lojas que o vendem, lidos do mesmo agregado do detalhe de item. Monte com `key` pelo item para a
 * aba voltar à primeira com conteúdo ao trocar de item.
 */
export function GatheringItemInfo({ gameId, target, have, status }: GatheringItemInfoProps) {
  const details = useContentDetails<ItemDocument, ItemRelated>(gameId, "items", target.extId);
  const references = useMemo(() => new ReferenceIndex(details.data?.references), [details.data]);
  const [tab, setTab] = useState<InfoTab | null>(null);

  if (details.isPending) {
    return (
      <Stack alignItems="center" justifyContent="center" sx={{ flex: 1, p: 4 }}>
        <CircularProgress color="primary" />
      </Stack>
    );
  }

  if (details.isError) {
    const unregistered = details.error instanceof ApiError && details.error.kind === "unregistered-content";
    return (
      <Paper elevation={0} sx={{ p: 4 }}>
        <Typography color={unregistered ? "text.secondary" : "error"}>
          {unregistered ? `"${target.extId}" ainda não foi cadastrado.` : details.error.message}
        </Typography>
      </Paper>
    );
  }

  const { document: item, related } = details.data;
  const offers = offersFor(related.soldIn.content, target);
  const counts: Record<InfoTab, number> = {
    find: related.spawnPoints.total + related.dropPoints.total + related.droppedBy.total,
    craft: related.producedBy.total,
    buy: offers.length,
  };
  // Sem escolha do usuário, abre na primeira aba que tem algo a mostrar.
  const active = tab ?? TABS.find((candidate) => counts[candidate.value] > 0)?.value ?? "find";

  return (
    <Stack spacing={1} sx={{ flex: 1, minHeight: 0 }}>
      <Paper elevation={0} sx={{ p: 2 }}>
        <Stack direction="row" spacing={2} alignItems="center">
          <ContentChip target={target} resolved={resolvedFrom("item", item)} size="large" disableLink />
          <Stack spacing={0.5} sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h6" fontWeight={800} noWrap>
              {item.name ?? item.extId}
            </Typography>
            {item.summary && (
              <Typography variant="body2" color="text.secondary">
                {item.summary}
              </Typography>
            )}
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
              {status === undefined ? (
                <DataChip label={`Tenho ${have}`} />
              ) : (
                <>
                  <DataChip label={`Preciso ${status.needed}`} />
                  <DataChip label={`Tenho ${status.owned}`} />
                  {status.crafted > 0 && <DataChip label={`Fabricar ${status.crafted}`} />}
                  <DataChip
                    label={status.missing > 0 ? `Faltam ${status.missing}` : "Concluído"}
                    color={status.missing > 0 ? "primary" : "success"}
                  />
                </>
              )}
            </Stack>
          </Stack>
          <Button
            component={Link}
            to={contentRoute(gameId, "item", item.extId)!}
            size="small"
            variant="outlined"
            startIcon={<OpenInNew />}
            sx={{ textTransform: "none", flexShrink: 0 }}
          >
            Ver item
          </Button>
        </Stack>
      </Paper>

      {status && status.crafts.length > 0 && <CraftsFromOwned gameId={gameId} status={status} />}

      <Tabs value={active} onChange={(_event, next: InfoTab) => setTab(next)} variant="scrollable" allowScrollButtonsMobile>
        {TABS.map(({ value, label, icon }) => (
          <Tab
            key={value}
            value={value}
            icon={icon}
            iconPosition="start"
            label={`${label} (${counts[value]})`}
            disabled={counts[value] === 0}
            sx={{ textTransform: "none", minHeight: 48 }}
          />
        ))}
      </Tabs>

      <Stack sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        {counts[active] === 0 ? (
          <Paper elevation={0} sx={{ p: 4 }}>
            <Typography variant="body2" color="text.secondary" textAlign="center">
              Nenhuma informação cadastrada para este item.
            </Typography>
          </Paper>
        ) : (
          <Grid container spacing={1}>
            {active === "find" && (
              <>
                {related.spawnPoints.content.length > 0 && (
                  <SpawnPointsByMap
                    startIcon={<Place color="primary" />}
                    label="Onde aparece"
                    count={related.spawnPoints.total}
                    points={related.spawnPoints.content}
                    filter={{ param: "item", value: item.extId }}
                    references={references}
                  />
                )}
                {related.dropPoints.content.length > 0 && (
                  <SpawnPointsByMap
                    startIcon={<MapIcon color="primary" />}
                    label="Locais de drop"
                    count={related.dropPoints.total}
                    points={related.dropPoints.content}
                    filter={{ param: "item", value: item.extId }}
                    references={references}
                  />
                )}
                <DetainItem startIcon={<Bolt color="primary" />} label="Dropado por" count={related.droppedBy.total}>
                  {related.droppedBy.content.length > 0 && <ApiDroppedBy entities={related.droppedBy.content} target={target} />}
                </DetainItem>
              </>
            )}

            {active === "craft" &&
              related.producedBy.content.map((recipe) => (
                <Grid size={{ xs: 12, xl: 6 }} key={recipe.extId}>
                  <ApiRecipeCard recipe={recipe} references={references} highlight={target} />
                </Grid>
              ))}

            {active === "buy" && (
              <DetainItem startIcon={<Storefront color="primary" />} label="Vendido em" count={offers.length}>
                <ApiShopOffers offers={offers} references={references} />
              </DetainItem>
            )}
          </Grid>
        )}
      </Stack>
    </Stack>
  );
}
