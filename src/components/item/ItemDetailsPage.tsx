import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Breadcrumbs, Button, CircularProgress, Divider, Grid, Paper, Stack, Typography } from "@mui/material";
import { Build, Edit } from "@mui/icons-material";
import {
  Architecture,
  AutoFixHigh,
  Bolt,
  Construction,
  Extension,
  KeyboardDoubleArrowUp,
  Map as MapIcon,
  MenuBook,
  NavigateNext,
  Place,
  Redeem,
  Rule,
  Storefront,
  Style,
  Upgrade,
} from "@mui/icons-material";
import { ApiError } from "../../api/ApiError";
import type { ItemDocument, ItemRelated, Reference } from "../../api/content";
import { ReferenceIndex, resolvedFrom } from "../../api/references";
import { useAttributeDefinitions, useContentDetails, useRarities } from "../../api/useContent";
import { useGameAdmin, useGameEditor } from "../../hooks/useGameAdmin";
import { usePlatform } from "../../hooks/usePlatform";
import { formatAmount } from "../../utils/format";
import {
  ApiCollectionGroups,
  ApiDroppedBy,
  ApiRequiredBy,
  ApiRewardCodes,
  ApiVariants,
} from "../common/ApiRelatedLists";
import { ContentChip } from "../common/ContentChip";
import { ContentReferences } from "../common/ContentLabel";
import { DataChip } from "../common/DataChip";
import { DetailField, ReferenceChips } from "../common/DetailField";
import { DetainContainer } from "../common/DetainContainer";
import { DetainItem } from "../common/DetainItem";
import { SpawnPointsByMap } from "../common/SpawnPointsByMap";
import { StyledContainer } from "../common/StyledContainer";
import { ApiRecipeCard } from "../recipe/ApiRecipeCard";
import { ApiShopOffers, offersFor } from "../shop/ApiShopOffers";
import { AttributeTable } from "../common/AttributeTable";
import { ApiItemUpgrades } from "./ApiItemUpgrades";
import { ApiModifiedBy } from "./ApiModifiedBy";
import { ApiUpgradeUses } from "./ApiUpgradeUses";
import { BaseItemSources } from "./BaseItemSources";
import { ItemFormDialog } from "./ItemFormDialog";

/** Detalhe de item, lido do agregado /items/{id}/details da API. */
export function ItemDetailsPage() {
  const { gameId = "", itemId = "" } = useParams<{ gameId: string; itemId: string }>();
  const navigate = useNavigate();
  const { isMobile } = usePlatform();

  const details = useContentDetails<ItemDocument, ItemRelated>(gameId, "items", itemId);
  const rarities = useRarities(gameId);
  const attributes = useAttributeDefinitions(gameId);
  const references = useMemo(() => new ReferenceIndex(details.data?.references), [details.data]);
  const { canEdit } = useGameEditor(gameId);
  const { isAdmin } = useGameAdmin(gameId);
  const [editing, setEditing] = useState(false);

  if (details.isPending) {
    return (
      <StyledContainer title="Carregando..." label="Obtendo dados do item">
        <Stack alignItems="center" sx={{ py: 10 }}>
          <CircularProgress color="primary" />
        </Stack>
      </StyledContainer>
    );
  }

  if (details.isError) {
    const unregistered = details.error instanceof ApiError && details.error.kind === "unregistered-content";
    return (
      <StyledContainer
        title={unregistered ? "Item não cadastrado" : "Não foi possível abrir o item"}
        label={
          unregistered
            ? `"${itemId}" é citado em outros conteúdos, mas ainda não foi cadastrado.`
            : details.error.message
        }
      >
        <Typography variant="body2" color="text.secondary">
          Verifique o código ou volte para a <Link to={`/game/${gameId}/items/list`}>lista de itens</Link>.
        </Typography>
      </StyledContainer>
    );
  }

  const { document: item, related } = details.data;
  const self: Reference = { kind: "item", extId: item.extId };
  const rarity = item.rarityCode ? rarities.data?.find((candidate) => candidate.code === item.rarityCode) : undefined;
  const definitions = new Map((attributes.data ?? []).map((definition) => [definition.key, definition]));
  const offers = offersFor(related.soldIn.content, self);
  const upgrades = related.upgrades?.content ?? [];
  const upgradeUses = related.usedInUpgrades?.content ?? [];
  const modifiedBy = related.modifiedBy?.content ?? [];
  const hasOwnSource =
    [related.producedBy, related.droppedBy, related.dropPoints, related.spawnPoints].some((page) => page.total > 0) || offers.length > 0;
  const unlocks = related.unlocks?.content ?? [];
  const wildcards = related.categoryUpgrades?.content ?? [];

  return (
    <StyledContainer
      title={item.name}
      label={`Detalhes e origens do item ${item.extId}`}
      actionsStart={
        <Breadcrumbs separator={<NavigateNext fontSize="small" />}>
          <Link to={`/game/${gameId}`}>Dashboard</Link>
          <Link to={`/game/${gameId}/items`}>Itens</Link>
          <Typography color="primary">{item.name}</Typography>
        </Breadcrumbs>
      }
      actionsEnd={
        <Stack direction="row" spacing={1}>
          {(upgrades.length > 0 || modifiedBy.length > 0) && (
            <Button
              variant="outlined"
              size="small"
              startIcon={<Build />}
              component={Link}
              to={`/game/${gameId}/items/build/${encodeURIComponent(item.extId)}`}
              sx={{ textTransform: "none" }}
            >
              Montar
            </Button>
          )}
          {canEdit && (
            <Button variant="outlined" size="small" startIcon={<Edit />} onClick={() => setEditing(true)} sx={{ textTransform: "none" }}>
              Editar
            </Button>
          )}
        </Stack>
      }
    >
      <DetainContainer>
        <Paper elevation={0} sx={{ p: 2 }}>
          <Stack alignItems="center" spacing={1}>
            <ContentChip
              target={self}
              resolved={resolvedFrom("item", item)}
              level={item.level}
              rarityColor={rarity?.color}
              size="extraLarge"
              disableLink
            />
            <Typography variant="h5" fontWeight={800} textAlign="center" sx={{ color: rarity?.color ?? "primary.main" }}>
              {item.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Código: {item.extId}
            </Typography>
            {rarity && <DataChip label={rarity.name} sx={{ color: rarity.color }} />}
          </Stack>

          <Divider sx={{ my: 2 }} />

          <Stack spacing={2}>
            {item.categories.length > 0 && (
              <DetailField label="Categorias">
                <ContentReferences
                  entries={item.categories.map((id) => {
                    const target = { kind: "category", extId: id };
                    return { target, resolved: references.find(target) };
                  })}
                  variant="outlined"
                  size="medium"
                />
              </DetailField>
            )}

            {(item.summary || item.description) && (
              <DetailField label="Descrição">
                {item.summary && <Typography variant="body2">{item.summary}</Typography>}
                {item.description && (
                  <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-line" }}>
                    {item.description}
                  </Typography>
                )}
              </DetailField>
            )}

            {(item.baseBuyPrice !== null || item.baseSellPrice !== null) && (
              <DetailField label="Preços base">
                <Stack spacing={1}>
                  {[
                    { label: "Compra", value: item.baseBuyPrice },
                    { label: "Venda", value: item.baseSellPrice },
                  ]
                    .filter((price) => price.value !== null)
                    .map((price) => (
                      <Stack key={price.label} direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="body2" color="text.secondary">
                          {price.label}
                        </Typography>
                        {item.currency ? (
                          <ContentChip
                            target={item.currency}
                            resolved={references.find(item.currency)}
                            amount={price.value}
                            size="small"
                          />
                        ) : (
                          <Typography variant="body2" fontWeight={800}>
                            {formatAmount(price.value!)}
                          </Typography>
                        )}
                      </Stack>
                    ))}
                </Stack>
              </DetailField>
            )}

            {Object.keys(item.attributes).length > 0 && (
              <DetailField label="Atributos">
                <AttributeTable gameId={gameId} resource="items" attributes={item.attributes} definitions={definitions} />
              </DetailField>
            )}

            {item.variantOf && (
              <DetailField label="Variante de">
                <ReferenceChips targets={[{ kind: "item", extId: item.variantOf }]} references={references} size="medium" />
              </DetailField>
            )}

            {item.events.length > 0 && (
              <DetailField label="Eventos">
                <ContentReferences
                  entries={item.events.map((id) => {
                    const target = { kind: "event", extId: id };
                    return { target, resolved: references.find(target) };
                  })}
                  variant="outlined"
                  size="medium"
                />
              </DetailField>
            )}

            {related.collectionGroups.content.length > 0 && (
              <DetailField label="Coleções">
                <ApiCollectionGroups groups={related.collectionGroups.content} references={references} />
              </DetailField>
            )}
          </Stack>
        </Paper>

        {unlocks.length > 0 && (
          <DetainItem startIcon={<MenuBook color="primary" />} label="Ensina a receita" count={related.unlocks.total}>
            <Grid container spacing={1}>
              {unlocks.map((recipe) => (
                <Grid size={{ xs: 12, lg: 6 }} key={recipe.extId}>
                  <ApiRecipeCard recipe={recipe} references={references} highlight={self} />
                </Grid>
              ))}
            </Grid>
          </DetainItem>
        )}

        <DetainItem startIcon={<Construction color="primary" />} label="Produção" count={related.producedBy.total}>
          {related.producedBy.content.length > 0 && (
            <Grid container spacing={1}>
              {related.producedBy.content.map((recipe) => (
                <Grid size={{ xs: 12, lg: 6 }} key={recipe.extId}>
                  <ApiRecipeCard recipe={recipe} references={references} highlight={self} />
                </Grid>
              ))}
            </Grid>
          )}
        </DetainItem>

        <DetainItem startIcon={<Architecture color="primary" />} label="Utilizado em" count={related.usedIn.total}>
          {related.usedIn.content.length > 0 && (
            <Grid container spacing={1}>
              {related.usedIn.content.map((recipe) => (
                <Grid size={{ xs: 12, lg: 6 }} key={recipe.extId}>
                  <ApiRecipeCard recipe={recipe} references={references} highlight={self} />
                </Grid>
              ))}
            </Grid>
          )}
        </DetainItem>

        {(upgrades.length > 0 || wildcards.length > 0) && (
          <DetainItem startIcon={<Upgrade color="primary" />} label="Melhorias" count={upgrades.length + wildcards.length}>
            <ApiItemUpgrades
              gameId={gameId}
              item={item}
              upgrades={upgrades}
              wildcards={wildcards}
              definitions={definitions}
              references={references}
            />
          </DetainItem>
        )}

        {modifiedBy.length > 0 && (
          <DetainItem startIcon={<Extension color="primary" />} label="Modificado por" count={related.modifiedBy.total}>
            <ApiModifiedBy target={self} recipes={modifiedBy} definitions={definitions} references={references} />
          </DetainItem>
        )}

        {upgradeUses.length > 0 && (
          <DetainItem startIcon={<KeyboardDoubleArrowUp color="primary" />} label="Usado em melhorias" count={related.usedInUpgrades.total}>
            <ApiUpgradeUses gameId={gameId} target={self} recipes={upgradeUses} references={references} />
          </DetainItem>
        )}

        <DetainItem startIcon={<Style color="primary" />} label="Variantes" count={related.variants.total}>
          {related.variants.content.length > 0 && <ApiVariants kind="item" variants={related.variants.content} />}
        </DetainItem>

        {item.variantOf && !hasOwnSource && <BaseItemSources gameId={gameId} baseId={item.variantOf} />}

        <DetainItem size={isMobile ? undefined : 6} startIcon={<Bolt color="primary" />} label="Dropado por" count={related.droppedBy.total}>
          {related.droppedBy.content.length > 0 && <ApiDroppedBy entities={related.droppedBy.content} target={self} />}
        </DetainItem>

        <DetainItem size={isMobile ? undefined : 6} startIcon={<Storefront color="primary" />} label="Vendido em" count={offers.length}>
          {offers.length > 0 && <ApiShopOffers offers={offers} references={references} />}
        </DetainItem>

        {related.dropPoints.content.length > 0 && (
          <SpawnPointsByMap
            startIcon={<MapIcon color="primary" />}
            label="Locais de drop"
            relation="drops"
            count={related.dropPoints.total}
            points={related.dropPoints.content}
            filter={{ param: "item", value: item.extId }}
            references={references}
          />
        )}

        {related.spawnPoints.content.length > 0 && (
          <SpawnPointsByMap
            startIcon={<Place color="primary" />}
            label="Onde aparece"
            relation="occupant"
            count={related.spawnPoints.total}
            points={related.spawnPoints.content}
            filter={{ param: "item", value: item.extId }}
            references={references}
          />
        )}

        {(related.usePoints?.content.length ?? 0) > 0 && (
          <SpawnPointsByMap
            startIcon={<AutoFixHigh color="primary" />}
            label="Onde é usado"
            relation="uses"
            count={related.usePoints.total}
            points={related.usePoints.content}
            filter={{ param: "item", value: item.extId }}
            references={references}
          />
        )}

        <DetainItem size={isMobile ? undefined : 6} startIcon={<Rule color="primary" />} label="Exigido para coletar" count={related.requiredBy.total}>
          {related.requiredBy.content.length > 0 && <ApiRequiredBy entities={related.requiredBy.content} target={self} />}
        </DetainItem>

        <DetainItem size={isMobile ? undefined : 6} startIcon={<Redeem color="primary" />} label="Códigos de resgate" count={related.rewardOf.total}>
          {related.rewardOf.content.length > 0 && <ApiRewardCodes codes={related.rewardOf.content} target={self} />}
        </DetainItem>
      </DetainContainer>
      {editing && (
        <ItemFormDialog
          gameId={gameId}
          item={item}
          onClose={() => setEditing(false)}
          canDelete={isAdmin}
          onDeleted={() => navigate(`/game/${gameId}/items`)}
        />
      )}
    </StyledContainer>
  );
}
