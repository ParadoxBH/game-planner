import { useEffect, useMemo } from "react";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";
import { CircularProgress, Stack, Tab, Tabs, Typography } from "@mui/material";
import { ApiError } from "../../api/ApiError";
import { MAX_PAGE_SIZE, type LocationDocument } from "../../api/content";
import type { FilterValue, FilterValues } from "../../api/query";
import { contentRoute, currentMedia, ReferenceIndex, resolvedFrom } from "../../api/references";
import { useListing, useListingFilters } from "../../api/useContent";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { KEEP_FILTERS, usePagination } from "../../hooks/usePagination";
import { usePlatform } from "../../hooks/usePlatform";
import { useViewMode } from "../../hooks/useViewMode";
import { ContentIcon } from "../common/ContentIcon";
import { ContentLabel } from "../common/ContentLabel";
import { PLAIN_LINK_SX } from "../common/LinkOverlay";
import { ListingDataView } from "../common/ListingDataView";
import { QueryBuilder } from "../common/QueryBuilder";
import { StyledContainer } from "../common/StyledContainer";
import { ViewModeSelector } from "../common/ViewModeSelector";
import { LocationCard } from "./LocationCard";
import { locationImage, locationTypeLabel } from "./locationLabels";
import { PreviewTooltip } from "../preview/PreviewTooltip";

/** Lista de estruturas e demais locais, lida da API. O tipo fica no caminho e nas abas; a busca e o resto, no QueryBuilder. */
export function LocationsPage() {
  const { gameId = "", type } = useParams<{ gameId: string; type?: string }>();
  const navigate = useNavigate();
  const { isMobile } = usePlatform();
  const pages = usePagination<FilterValues>({ type: type ?? null });
  const [savedViewMode, setViewMode] = useViewMode("locations");
  // No celular não há cards, e quase nenhum local tem ícone próprio: a lista, com os nomes, é que serve.
  const viewMode = isMobile && savedViewMode === "cards" ? "list" : savedViewMode;

  // A API devolve no máximo 200 por página.
  useEffect(() => {
    if (pages.info.pagination.pageSize > MAX_PAGE_SIZE) pages.setPageSize(MAX_PAGE_SIZE);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pages` é recriado a cada render
  }, [pages.info.pagination.pageSize, pages.setPageSize]);

  const search = useDebouncedValue(pages.info.search);
  const { criteria, pagination } = pages.info;

  const listing = useListingFilters(gameId, "locations");
  const locations = useListing<LocationDocument>(gameId, "locations", {
    search,
    values: criteria,
    page: pagination.page - 1,
    size: Math.min(pagination.pageSize, MAX_PAGE_SIZE),
    sort: "name",
    references: true,
  });

  useEffect(() => {
    if (locations.data) pages.setTotalItems(locations.data.total);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pages` é recriado a cada render
  }, [locations.data, pages.setTotalItems]);

  const references = useMemo(() => new ReferenceIndex(locations.data?.references), [locations.data]);
  const parentName = (location: LocationDocument) =>
    location.parent ? references.name({ kind: "location", extId: location.parent }) : undefined;

  const listPath = `/game/${gameId}/locations/list`;
  const typePath = (value: string) => `${listPath}/${encodeURIComponent(value)}`;
  const types = listing.data?.filters.find((filter) => filter.key === "type")?.options ?? [];
  const typeName = type ? (types.find((option) => option.value === type)?.label ?? locationTypeLabel(type)) : "Todos os locais";

  const changeFilter = (key: string, value: FilterValue) => {
    if (key === "type") navigate(typeof value === "string" && value ? typePath(value) : listPath, { state: KEEP_FILTERS });
    else pages.setCriteria({ [key]: value });
  };

  return (
    <StyledContainer
      title={`${typeName} de ${gameId}`}
      label={isMobile ? undefined : "Pesquise pelo nome e veja o que há em cada local."}
      searchEnd={
        <>
          <Stack flex={1} direction="row" justifyContent="end" alignItems="center">
            <ViewModeSelector mode={viewMode} onChange={setViewMode} />
          </Stack>
          <QueryBuilder
            schema={listing.data}
            search={pages.info.search}
            onSearchChange={pages.setSearch}
            values={criteria}
            onChange={changeFilter}
          />
        </>
      }
      actionsStart={
        types.length > 0 && (
          <Tabs
            value={types.some((option) => option.value === type) ? type : type ? false : ""}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            aria-label="Tipo de local"
            sx={{ minHeight: 40, minWidth: 0, "& .MuiTab-root": { minHeight: 40, textTransform: "none", fontWeight: 700 } }}
          >
            <Tab value="" label="Todos" component={RouterLink} to={listPath} state={KEEP_FILTERS} />
            {types.map((option) => (
              <Tab
                key={option.value}
                value={option.value}
                label={option.count != null ? `${option.label} (${option.count})` : option.label}
                component={RouterLink}
                to={typePath(option.value)}
                state={KEEP_FILTERS}
              />
            ))}
          </Tabs>
        )
      }
      pages={pages}
    >
      {locations.isPending ? (
        <Stack alignItems="center" justifyContent="center" sx={{ py: 10, flex: 1 }}>
          <CircularProgress color="primary" />
        </Stack>
      ) : locations.isError ? (
        <Stack alignItems="center" spacing={1} sx={{ p: 4, flex: 1 }}>
          <Typography color="error" variant="h6" sx={{ fontWeight: 700 }}>
            Não foi possível carregar os locais.
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {locations.error instanceof ApiError ? locations.error.message : "Erro inesperado."}
          </Typography>
        </Stack>
      ) : (
        <ListingDataView
          data={locations.data.content}
          viewMode={viewMode}
          cardMinWidth={260}
          listHeader={[
            { label: "Local", width: "50%" },
            { label: "Tipo", width: "20%" },
            { label: "Dentro de", width: "30%", hidden: isMobile },
          ]}
          emptyMessage="Nenhum local encontrado com estes filtros."
          renderCard={(location) => <LocationCard extId={location.extId} location={location} parentName={parentName(location)} />}
          renderListItem={(location) => [
            <ContentLabel
              key="name"
              target={{ kind: "location", extId: location.extId }}
              resolved={resolvedFrom("location", location)}
              caption={(isMobile ? parentName(location) : null) ?? location.summary ?? undefined}
            />,
            locationTypeLabel(location.locationType),
            parentName(location) ?? "",
          ]}
          renderIconItem={(location) => (
            <PreviewTooltip
              target={{ kind: "location", extId: location.extId }}
              title={[location.name ?? location.extId, parentName(location)].filter(Boolean).join(" · ")}
            >
              <Stack
                component={RouterLink}
                to={contentRoute(gameId, "location", location.extId) ?? ""}
                alignItems="center"
                justifyContent="center"
                spacing={0.5}
                sx={{ ...PLAIN_LINK_SX, width: "100%", height: "100%", p: 0.5 }}
              >
                <ContentIcon
                  mediaId={currentMedia(location.media, "icon") ?? locationImage(location)}
                  kind="location"
                  alt={location.name ?? location.extId}
                  size={32}
                />
                <Typography
                  variant="caption"
                  align="center"
                  sx={{
                    width: "100%",
                    fontSize: "0.65rem",
                    lineHeight: 1.2,
                    overflowWrap: "anywhere",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {location.name ?? location.extId}
                </Typography>
              </Stack>
            </PreviewTooltip>
          )}
        />
      )}
    </StyledContainer>
  );
}
