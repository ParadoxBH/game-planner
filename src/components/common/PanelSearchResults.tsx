import { useEffect, useMemo } from "react";
import { CircularProgress, Stack, Typography } from "@mui/material";
import { ApiError } from "../../api/ApiError";
import { MAX_PAGE_SIZE, type EntityDocument, type ItemDocument, type RecipeDocument, type ShopDocument } from "../../api/content";
import { ReferenceIndex } from "../../api/references";
import { useContentList, useListing, useRarities } from "../../api/useContent";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import type { PaginationController } from "../../hooks/usePagination";
import { ApiEntityCard, ApiEntityIcon, entityRarityColor, type EntityListView } from "../entity/ApiEntityRenderers";
import { ApiItemCard, ApiItemIcon, rarityColorOf, type ItemListView } from "../item/ApiItemRenderers";
import { ApiRecipeCard, ApiRecipeIcon } from "../recipe/ApiRecipeCard";
import { ListingDataView } from "./ListingDataView";

/** As listagens que têm painel. */
export type PanelResource = "items" | "entities" | "recipes";

type PanelDocument = ItemDocument | EntityDocument | RecipeDocument;

interface PanelSearchResultsProps {
  gameId: string;
  resource: PanelResource;
  pages: PaginationController<object>;
  emptyMessage: string;
}

/** O que a busca do painel encontra na listagem inteira, sem filtro de categoria ou bancada. */
export function PanelSearchResults({ gameId, resource, pages, emptyMessage }: PanelSearchResultsProps) {
  const search = useDebouncedValue(pages.info.search);
  const { pagination } = pages.info;
  const { setTotalItems } = pages;

  const results = useListing<PanelDocument>(gameId, resource, {
    search,
    page: pagination.page - 1,
    size: Math.min(pagination.pageSize, MAX_PAGE_SIZE),
    references: resource === "recipes",
  });
  const rarities = useRarities(gameId);
  const shops = useContentList<ShopDocument>(gameId, "shops", { size: MAX_PAGE_SIZE }, { enabled: resource === "entities" });

  useEffect(() => {
    if (results.data) setTotalItems(results.data.total);
  }, [results.data, setTotalItems]);

  const references = useMemo(() => new ReferenceIndex(results.data?.references), [results.data]);
  // O card compacto não mostra categorias nem atributos.
  const view = useMemo<ItemListView & EntityListView>(
    () => ({
      gameId,
      showPrices: false,
      rarities: new Map((rarities.data ?? []).map((rarity) => [rarity.code, rarity])),
      categories: new Map(),
      attributes: new Map(),
      shopNpcs: new Set((shops.data?.content ?? []).flatMap((shop) => (shop.npc ? [shop.npc] : []))),
    }),
    [gameId, rarities.data, shops.data],
  );

  if (results.isPending) {
    return (
      <Stack alignItems="center" sx={{ py: 10 }}>
        <CircularProgress color="primary" />
      </Stack>
    );
  }
  if (results.isError) {
    return (
      <Typography color="error" sx={{ p: 4, textAlign: "center" }}>
        {results.error instanceof ApiError ? results.error.message : "Não foi possível pesquisar."}
      </Typography>
    );
  }

  const content = results.data.content;
  if (resource === "items") {
    return (
      <ListingDataView
        data={content as ItemDocument[]}
        viewMode="cards"
        variant="compact"
        cardMinWidth={200}
        emptyMessage={emptyMessage}
        getRowColor={(item) => rarityColorOf(view, item)}
        renderCard={(item, variant) => <ApiItemCard item={item} variant={variant} view={view} />}
        renderIconItem={(item) => <ApiItemIcon item={item} view={view} />}
      />
    );
  }
  if (resource === "entities") {
    return (
      <ListingDataView
        data={content as EntityDocument[]}
        viewMode="cards"
        variant="compact"
        cardMinWidth={200}
        emptyMessage={emptyMessage}
        getRowColor={(entity) => entityRarityColor(view, entity)}
        renderCard={(entity, variant) => <ApiEntityCard entity={entity} variant={variant} view={view} />}
        renderIconItem={(entity) => <ApiEntityIcon entity={entity} view={view} />}
      />
    );
  }
  return (
    <ListingDataView
      data={content as RecipeDocument[]}
      viewMode="cards"
      cardMinWidth={320}
      emptyMessage={emptyMessage}
      renderCard={(recipe) => <ApiRecipeCard recipe={recipe} references={references} />}
      renderIconItem={(recipe) => <ApiRecipeIcon recipe={recipe} references={references} />}
    />
  );
}
