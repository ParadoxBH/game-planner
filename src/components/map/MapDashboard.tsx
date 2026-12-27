import { Link as RouterLink, useLocation } from "react-router-dom";
import { useMemo, useState } from "react";
import { Alert, Avatar, Box, Breadcrumbs, Button, CircularProgress, Grid, Link, Stack, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import MapIcon from "@mui/icons-material/Map";
import ExploreIcon from "@mui/icons-material/Explore";
import PetsIcon from "@mui/icons-material/Pets";
import StorefrontIcon from "@mui/icons-material/Storefront";
import InventoryIcon from "@mui/icons-material/Inventory";
import PlaceIcon from "@mui/icons-material/Place";
import LaunchIcon from "@mui/icons-material/Launch";
import FilterAltOffIcon from "@mui/icons-material/FilterAltOff";
import {
  MAX_PAGE_SIZE,
  type LocationDocument,
  type MapDocument,
  type MapMarker,
  type MarkerOccupant,
  type ShopDocument,
  type SpawnRule,
} from "../../api/content";
import { contentRoute, ReferenceIndex } from "../../api/references";
import { useContentList } from "../../api/useContent";
import { usePlatform } from "../../hooks/usePlatform";
import { ContentLabel } from "../common/ContentLabel";
import { DataCard } from "../common/DataCard";
import { DetainItem } from "../common/DetainItem";
import { StyledContainer } from "../common/StyledContainer";
import { plain } from "../location/locationTabs";
import { ApiShopCard, type ShopListView } from "../shop/ApiShopRenderers";
import { occupantCategory, typeLabel, UNCATEGORIZED } from "./MapFilterDrawer";
import { MapFocusedSpawns, type MapFocus } from "./MapFocusedSpawns";
import { MapLocationCard } from "./MapLocationCard";
import {
  buildLocationTree,
  descendants,
  groupByType,
  highlights,
  locationPath,
  occupantKey,
  occupantsByLocation,
  occupantsWithin,
  repeatedNames,
} from "./locationTree";

/** Ícones em cada card de local. */
const HIGHLIGHTS = 6;
/** Resultados mostrados na busca de locais; acima disso, é melhor refinar. */
const MAX_RESULTS = 60;

interface OccupantCount {
  occupant: MarkerOccupant;
  count: number;
}

interface MapDashboardProps {
  gameId: string;
  map: MapDocument;
  markers: MapMarker[];
  /** Regras sem posição: no mundo procedural, é tudo o que há. */
  rules: SpawnRule[];
  locations: LocationDocument[];
  loadingLocations: boolean;
  loadingOccupants: boolean;
  error: Error | null;
  /** Faltou ponto ou regra por causa do limite da API: as contagens são parciais. */
  truncated: boolean;
  /** Local aberto (?location=); nulo, o mapa inteiro. */
  locationId: string | null;
  categoryNames: Map<string, string>;
  availableViews: string[];
  onSwitchToMap: () => void;
  /** Filtro da URL (?entity= ou ?item=): em vez da visão geral, mostra onde esse conteúdo aparece. */
  focus?: MapFocus & { name: string | null; to: string; onClear: () => void };
}

/**
 * Visão geral do mapa: números, locais pela hierarquia (zona > região > bioma), ocupantes dos pontos por
 * categoria e lojas dos NPCs que aparecem nele. Com locationId, a mesma visão só daquele local.
 * Com focus, detalha só as ocorrências daquele item ou entidade, agrupadas por local.
 */
export const MapDashboard = ({
  gameId,
  map,
  markers,
  rules,
  locations,
  loadingLocations,
  loadingOccupants,
  error,
  truncated,
  locationId,
  categoryNames,
  availableViews,
  onSwitchToMap,
  focus,
}: MapDashboardProps) => {
  const theme = useTheme();
  const { pathname, search: urlQuery } = useLocation();
  const { isMobile } = usePlatform();
  const { spacing: dtSpacing, borderRadius: dtRadius } = theme.designTokens;
  const shops = useContentList<ShopDocument>(gameId, "shops", { size: MAX_PAGE_SIZE, references: true });

  const tree = useMemo(() => buildLocationTree(locations), [locations]);
  const path = useMemo(() => locationPath(tree, locationId), [tree, locationId]);
  const current = path.length > 0 ? path[path.length - 1] : undefined;
  const currentId = current?.extId;
  const inside = useMemo(() => (currentId ? descendants(tree, currentId) : locations), [tree, currentId, locations]);
  const level = useMemo(() => groupByType(currentId ? (tree.children.get(currentId) ?? []) : tree.roots), [tree, currentId]);

  // A busca vale para o nível em que foi digitada: abrir um resultado mostra o local, e não a busca nele.
  const [typed, setTyped] = useState<{ level: string | undefined; text: string }>({ level: undefined, text: "" });
  const search = typed.level === currentId ? typed.text : "";
  const results = useMemo(() => {
    const term = plain(search.trim());
    if (!term) return null;
    return inside.filter(
      (location) =>
        [location.name ?? "", location.extId, typeLabel(location.locationType ?? "region")].some((text) => plain(text).includes(term)),
    );
  }, [inside, search]);

  const scopedMarkers = useMemo(() => {
    if (!currentId) return markers;
    const ids = new Set([currentId, ...inside.map((location) => location.extId)]);
    return markers.filter((marker) => marker.location && ids.has(marker.location));
  }, [markers, currentId, inside]);

  const direct = useMemo(() => occupantsByLocation(markers, rules, locations), [markers, rules, locations]);
  // Os destaques comparam os locais do mesmo tipo entre si: o que é próprio de uma zona, não das outras.
  const iconsOf = useMemo(() => {
    const all = new Map<string, MarkerOccupant[]>();
    level.forEach((group) =>
      highlights(new Map(group.locations.map(({ extId }) => [extId, occupantsWithin(tree, direct, extId)])), HIGHLIGHTS).forEach(
        (occupants, extId) => all.set(extId, occupants),
      ),
    );
    return all;
  }, [level, tree, direct]);

  // Tudo o que se encontra aqui, com ou sem posição; no mapa inteiro, também o que não tem local.
  const found = useMemo(() => {
    if (currentId) return occupantsWithin(tree, direct, currentId);
    const all = new Map<string, MarkerOccupant>();
    [...markers, ...rules].forEach((point) => point.occupants.forEach((occupant) => all.set(occupantKey(occupant), occupant)));
    return all;
  }, [tree, direct, currentId, markers, rules]);

  const occupants = useMemo(() => {
    const counts = new Map<string, OccupantCount>();
    scopedMarkers.forEach((marker) =>
      marker.occupants.forEach((occupant) => {
        const key = occupantKey(occupant);
        const entry = counts.get(key);
        if (entry) entry.count++;
        else counts.set(key, { occupant, count: 1 });
      }),
    );
    return [...counts.values()];
  }, [scopedMarkers]);

  const groups = useMemo(() => {
    const byCategory = new Map<string, OccupantCount[]>();
    occupants.forEach((entry) => {
      const category = occupantCategory(entry.occupant);
      byCategory.set(category, [...(byCategory.get(category) ?? []), entry]);
    });
    return [...byCategory.entries()]
      .map(([category, entries]) => ({ category, entries: [...entries].sort((a, b) => b.count - a.count) }))
      .sort((a, b) => b.entries.length - a.entries.length);
  }, [occupants]);

  const foundList = [...found.values()];
  const foundIds = new Set(foundList.map((occupant) => occupant.extId));
  const mapShops = (shops.data?.content ?? []).filter((shop) => shop.npc && foundIds.has(shop.npc));
  const shopView = useMemo<ShopListView>(() => ({ gameId, references: new ReferenceIndex(shops.data?.references) }), [gameId, shops.data]);

  // Zero não informa nada: o número só aparece quando há o que contar.
  const stats = [
    { label: "Pontos", value: scopedMarkers.length, icon: <ExploreIcon />, color: "primary.main" },
    ...groupByType(inside).map((group) => ({
      label: typeLabel(group.type),
      value: group.locations.length,
      icon: <PlaceIcon />,
      color: "secondary.main",
    })),
    { label: "Entidades", value: foundList.filter((occupant) => occupant.kind === "entity").length, icon: <PetsIcon />, color: "success.main" },
    { label: "Itens", value: foundList.filter((occupant) => occupant.kind === "item").length, icon: <InventoryIcon />, color: "info.main" },
    { label: "Lojas", value: mapShops.length, icon: <StorefrontIcon />, color: "warning.main" },
  ].filter((stat) => stat.value > 0);

  /** Este dashboard aberto em outro local (nulo, o mapa inteiro), mantendo o resto da URL. */
  const levelUrl = (extId: string | null) => {
    const params = new URLSearchParams(urlQuery);
    if (extId) params.set("location", extId);
    else params.delete("location");
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const categoryLabel = (category: string) =>
    category === UNCATEGORIZED ? "Sem categoria" : categoryNames.get(category) ?? category.replace(/_/g, " ");

  if (focus) {
    const buttonSx = { borderRadius: 2, px: 2, textTransform: "none", fontWeight: 700, flex: isMobile ? 1 : undefined } as const;
    return (
      <StyledContainer
        title={focus.name ?? focus.value}
        label={`Onde aparece em ${map.name}: cada local com quantidade, chance, reaparecimento e condições.`}
        actionsEnd={
          <Stack direction="row" spacing={1} sx={{ flex: isMobile ? 1 : undefined }}>
            <Button variant="outlined" size="small" startIcon={<LaunchIcon />} component={RouterLink} to={focus.to} sx={buttonSx}>
              Detalhar
            </Button>
            <Button variant="outlined" size="small" startIcon={<FilterAltOffIcon />} onClick={focus.onClear} sx={buttonSx}>
              Ver todo o mapa
            </Button>
            {availableViews.includes("map") && (
              <Button variant="contained" size="small" startIcon={<MapIcon />} onClick={onSwitchToMap} sx={buttonSx}>
                Ver no mapa
              </Button>
            )}
          </Stack>
        }
      >
        <Stack flex={1} sx={{ overflowY: "auto" }}>
          <MapFocusedSpawns gameId={gameId} mapId={map.extId} focus={focus} />
        </Stack>
      </StyledContainer>
    );
  }

  // Com hierarquia, os locais são o caminho para explorar o mapa; sem ela, só uma lista, depois do conteúdo.
  const hasLevels = tree.children.size > 0;
  const sectionsOf = (locationGroups: typeof level) => locationGroups.map((group) => {
    const repeated = repeatedNames(group.locations);
    return (
      <DetainItem
        key={`local:${group.type}`}
        startIcon={<PlaceIcon color="primary" />}
        label={typeLabel(group.type)}
        count={group.locations.length}
      >
        <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))" }}>
          {group.locations.map((location) => (
            <MapLocationCard
              key={location.extId}
              location={location}
              // Local com outros dentro abre o próximo nível; o último nível, a tela dele.
              to={tree.children.has(location.extId) ? levelUrl(location.extId) : contentRoute(gameId, "location", location.extId)}
              inside={groupByType(descendants(tree, location.extId))}
              highlights={iconsOf.get(location.extId)}
              loading={loadingOccupants}
              ambiguous={repeated.has(location.name ?? location.extId)}
            />
          ))}
        </Box>
      </DetainItem>
    );
  });

  const locationSections = sectionsOf(level);

  return (
    <StyledContainer
      search={{ placeholder: current ? "Pesquisar locais aqui dentro..." : "Pesquisar estruturas e locais..." }}
      searchValue={search}
      onChangeSearch={inside.length > 0 ? (text) => setTyped({ level: currentId, text }) : undefined}
      title={current ? (current.name ?? current.extId) : map.name}
      label={current ? "O que há neste local e dentro dele." : "Visão geral do que existe neste mapa."}
      actionsStart={
        current && (
          <Breadcrumbs aria-label="Caminho do local">
            <Link component={RouterLink} to={levelUrl(null)} underline="hover" color="inherit">
              {map.name}
            </Link>
            {path.slice(0, -1).map((location) => (
              <Link key={location.extId} component={RouterLink} to={levelUrl(location.extId)} underline="hover" color="inherit">
                {location.name ?? location.extId}
              </Link>
            ))}
            <Typography color="text.primary">{current.name ?? current.extId}</Typography>
          </Breadcrumbs>
        )
      }
      actionsEnd={
        <Stack direction="row" spacing={1} sx={{ flex: isMobile ? 1 : undefined }}>
          {current && (
            <Button
              variant="outlined"
              startIcon={<LaunchIcon />}
              component={RouterLink}
              to={contentRoute(gameId, "location", current.extId)!}
              size="small"
              sx={{ borderRadius: 2, px: 2, textTransform: "none", fontWeight: 700, flex: isMobile ? 1 : undefined }}
            >
              Detalhar
            </Button>
          )}
          {availableViews.includes("map") && (
            <Button
              variant="contained"
              startIcon={<MapIcon />}
              onClick={onSwitchToMap}
              size="small"
              sx={{ borderRadius: 2, px: 3, textTransform: "none", fontWeight: 700, flex: isMobile ? 1 : undefined }}
            >
              Voltar para o mapa
            </Button>
          )}
        </Stack>
      }
    >
      <Stack key={currentId ?? ""} flex={1} spacing={1} sx={{ overflowY: "auto" }}>
        {error && <Alert severity="error">{error.message}</Alert>}
        {truncated && <Alert severity="warning">Este mapa tem mais pontos do que o limite de carga: as contagens são parciais.</Alert>}
        {locationId && !current && !loadingLocations && !error && (
          <Alert severity="info">Esse local não existe neste mapa. Mostrando o mapa inteiro.</Alert>
        )}
        {results && (
          <>
            {results.length === 0 && <Alert severity="info">Nenhum local com “{search.trim()}”.</Alert>}
            {results.length > MAX_RESULTS && (
              <Alert severity="info">
                Mostrando {MAX_RESULTS} de {results.length} locais. Escreva mais para refinar.
              </Alert>
            )}
            <Grid container spacing={1}>
              {sectionsOf(groupByType(results.slice(0, MAX_RESULTS)))}
            </Grid>
          </>
        )}
        {!results && (
          <>
            <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(auto-fit, minmax(150px, 1fr))" } }}>
              {stats.map((stat) => (
                <DataCard key={stat.label} sx={{ p: dtSpacing.cardPadding, borderRadius: dtRadius }}>
                  <Stack direction="row" spacing={dtSpacing.itemGap} alignItems="center">
                    <Avatar
                      sx={{ bgcolor: "rgba(255,255,255,0.03)", color: stat.color, width: 40, height: 40, border: 1, borderColor: "divider" }}
                    >
                      {stat.icon}
                    </Avatar>
                    <Stack>
                      <Typography variant="h6" fontWeight={900} sx={{ lineHeight: 1 }}>
                        {stat.value}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>
                        {stat.label}
                      </Typography>
                    </Stack>
                  </Stack>
                </DataCard>
              ))}
            </Box>
            {loadingLocations && (
              <Stack alignItems="center" sx={{ py: 4 }}>
                <CircularProgress />
              </Stack>
            )}
            {current && level.length === 0 && (
              <Alert severity="info">Não há outros locais dentro deste. Em “Detalhar” está tudo o que se encontra nele.</Alert>
            )}

            <Grid container spacing={1}>
              {hasLevels && locationSections}

              {groups.map(({ category, entries }) => (
                <DetainItem
                  key={category}
                  size={isMobile ? undefined : 6}
                  startIcon={<InventoryIcon color="primary" />}
                  label={categoryLabel(category)}
                  count={entries.length}
                >
                  <Grid container spacing={dtSpacing.itemGap}>
                    {entries.map(({ occupant, count }) => {
                      return (
                        <Grid size={{ xs: 12, sm: 6, md: 4 }} key={`${occupant.kind ?? ""}:${occupant.extId}`}>
                          <ContentLabel
                            variant="contained"
                            size="medium"
                            fullWidth
                            target={{ kind: occupant.kind, extId: occupant.extId }}
                            resolved={{
                              kind: occupant.kind,
                              extId: occupant.extId,
                              resolvedKind: occupant.name ? occupant.kind ?? "entity" : null,
                              name: occupant.name,
                              iconMediaId: occupant.iconMediaId,
                            }}
                            endAdornment={
                              count > 1 && (
                                <Typography variant="caption" sx={{ color: "primary.main", fontWeight: 800 }}>
                                  x{count}
                                </Typography>
                              )
                            }
                          />
                        </Grid>
                      );
                    })}
                  </Grid>
                </DetainItem>
              ))}

              <DetainItem size={isMobile ? undefined : 6} startIcon={<StorefrontIcon color="primary" />} label="Lojas" count={mapShops.length}>
                {mapShops.length > 0 && (
                  <Grid container spacing={1}>
                    {mapShops.map((shop) => (
                      <Grid size={{ xs: 6, md: 4 }} key={shop.extId}>
                        <ApiShopCard shop={shop} variant="compact" view={shopView} />
                      </Grid>
                    ))}
                  </Grid>
                )}
              </DetainItem>


              {!hasLevels && locationSections}
            </Grid>
          </>
        )}
      </Stack>
    </StyledContainer>
  );
};
