import { useMemo, useState, useEffect, type ReactNode } from "react";
import { Box, Breadcrumbs, Button, Divider, Grid, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import {
  Map as MapIcon,
  Launch as LaunchIcon,
  Place as PlaceIcon,
  ArrowBack as ArrowBackIcon,
  NavigateNext as NavigateNextIcon,
} from "@mui/icons-material";
import { Link as RouterLink, useParams, useSearchParams } from "react-router-dom";
import { MAX_PAGE_SIZE, type LocationDocument, type MapDocument, type SpawnPointDocument } from "../../api/content";
import { contentRoute, ReferenceIndex } from "../../api/references";
import { and, rule } from "../../api/query";
import { useAllPoints, useContentList, useListing } from "../../api/useContent";
import { focusEntry, groupOccurrences, isFocusTarget, type Occurrence, type OccurrenceFocus } from "../location/occurrences";
import { LocationCard } from "../location/LocationCard";
import { LocationRow } from "../location/LocationRow";
import { MapView } from "../map/MapView";
import { MiniMapPreview } from "../map/MiniMapPreview";
import { ruleZones } from "../map/zoneOccupants";
import { usePlatform } from "../../hooks/usePlatform";
import { formatChance, formatRange } from "../../utils/format";
import { ContentReferences } from "./ContentLabel";
import { DataCard } from "./DataCard";
import { DataChip } from "./DataChip";
import { DetainItem } from "./DetainItem";
import { respawnLabel } from "../map/MapSpawnPopup";
import { SpawnConditionList } from "../map/SpawnConditions";

interface SpawnPointsByMapProps {
  points: SpawnPointDocument[];
  /** Filtro aplicado ao abrir o mapa: ?item=codigo ou ?entity=codigo. Sem ele, abre o mapa sem filtro. */
  filter?: OccurrenceFocus;
  references: ReferenceIndex;
  label?: string;
  startIcon?: ReactNode;
  count?: number;
  size?: any;
  /** Para coluna estreita: uma linha por local, sem os detalhes de cada ocorrência (estão na tela do local). */
  compact?: boolean;
  /**
   * Como o alvo do `filter` está nos pontos. Com ela, a seção lê todos os pontos (`points` é só a primeira página) e o
   * card abre a localização aqui mesmo; sem ela, abre a tela do local.
   */
  relation?: "occupant" | "drops" | "uses";
}

interface MapGroup {
  id: string;
  mapId: string | null;
  name: string;
  points: SpawnPointDocument[];
}

const EMPTY_LOCATIONS: LocationDocument[] = [];
/** Pontos sem mapa ficam juntos: cada local deles já tem o próprio card. */
const NO_MAP = "";
/** Cards de local mostrados antes do "Mostrar todos". */
const FIRST_CARDS = 12;
/** Linhas mostradas antes do "Mostrar todos" no modo compacto. */
const FIRST_ROWS = 6;
/** Ocorrências descritas num card de local; as demais estão na tela dele. */
const CARD_OCCURRENCES = 3;
/** Até quantos outros conteúdos do ponto cabem no card de local; acima disso, só a contagem. */
const CARD_OTHERS = 6;

/** As ocorrências de um local; sem um local único (várias zonas ou só posições no mapa), `locationIds` diz quais. */
interface LocationGroup {
  key: string;
  locationIds: string[];
  points: SpawnPointDocument[];
}

interface OccurrenceDetailsProps {
  occurrence: Occurrence;
  filter?: OccurrenceFocus;
  references: ReferenceIndex;
  /** As zonas já aparecem no card: a condição "em local da categoria" só repetiria o mesmo. */
  zonesShown: boolean;
  /** Com muita coisa no ponto, só conta: a lista está na tela do local. */
  compact?: boolean;
  /** O alvo é usado no ponto: o que mais há nele não vem com o alvo nem através dele. */
  used?: boolean;
  /** Diz quantos pontos são também quando é um só, para o cartão não ficar vazio. */
  showCount?: boolean;
}

/** Uma ocorrência do alvo: quantidade, chance, reaparecimento, condições e o que mais há no ponto. */
function OccurrenceDetails({ occurrence, filter, references, zonesShown, compact = false, used = false, showCount = false }: OccurrenceDetailsProps) {
  const { point, count } = occurrence;
  const shown = focusEntry(point, filter);
  const others = point.occupants.filter((entry) => !isFocusTarget(entry.target, filter));
  const respawn = respawnLabel(point.respawnMode, point.respawnDelayMinutes);
  const conditions = point.conditions.filter(
    (condition) =>
      !(zonesShown && condition.type === "location_category") &&
      // "Invocado com" a própria pedra não diz nada na tela dela.
      !(used && condition.target && isFocusTarget(condition.target, filter)),
  );
  const countOnly = compact && others.length > CARD_OTHERS;
  const othersLabel = used ? "No ponto" : filter?.param === "item" && !shown ? "Através de" : "Junto com";

  return (
    <Stack spacing={0.75}>
      {point.name && (
        <Typography variant="body2" fontWeight={700}>
          {point.name}
        </Typography>
      )}
      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center">
        {showCount ? (
          <DataChip label={count === 1 ? "1 ponto" : `${count} pontos`} color="primary" />
        ) : (
          count > 1 && <DataChip label={`${count}x`} color="primary" />
        )}
        {shown && shown.amount !== null && <DataChip label={`Quantidade: ${formatRange(shown.amount, shown.maxAmount)}`} />}
        {shown && shown.chance !== null && <DataChip label={`Chance: ${formatChance(shown.chance)}`} />}
        {respawn && <DataChip label={`Reaparece: ${respawn}`} />}
        {point.events.map((event) => (
          <DataChip key={event} color="info" variant="outlined" label={references.name({ kind: "event", extId: event })} />
        ))}
      </Stack>
      {point.summary && <Typography variant="body2">{point.summary}</Typography>}
      {conditions.length > 0 && <SpawnConditionList conditions={conditions} references={references} />}
      {countOnly && (
        <Typography variant="caption" color="text.secondary">
          {othersLabel} {others.length} {others.length === 1 ? "conteúdo" : "conteúdos"}
        </Typography>
      )}
      {others.length > 0 && !countOnly && (
        <Stack spacing={0.5}>
          <Typography variant="caption" color="text.secondary" fontWeight={700}>
            {othersLabel}
          </Typography>
          <ContentReferences
            variant="outlined"
            entries={others.map((entry) => ({
              target: entry.target,
              resolved: references.find(entry.target),
              amount: entry.amount,
              maxAmount: entry.maxAmount,
              chance: entry.chance,
            }))}
          />
        </Stack>
      )}
    </Stack>
  );
}

/**
 * Pontos de spawn / drop agrupados por mapa e, dentro dele, um card por local, que abre a tela do local. Ocorrências
 * idênticas viram uma só (ex.: "6x"); embaixo, o mini-mapa com os pontos. Com `relation`, o
 * card abre a localização aqui mesmo: o mapa interativo enquadrado nela, só com os pontos do alvo.
 */
export function SpawnPointsByMap({
  points: firstPoints,
  filter,
  references: givenReferences,
  label,
  startIcon,
  count,
  size,
  compact = false,
  relation,
}: SpawnPointsByMapProps) {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const { isMobile } = usePlatform();
  const titleSize = isMobile || compact ? undefined : 24;

  const allPoints = useAllPoints(gameId, relation ?? "occupant", filter && `${filter.param}:${filter.value}`, {
    enabled: Boolean(relation && filter) && (count ?? 0) > firstPoints.length,
  });
  const points = allPoints.data?.points ?? firstPoints;
  const references = useMemo(
    () => (allPoints.data ? new ReferenceIndex(allPoints.data.references) : givenReferences),
    [allPoints.data, givenReferences],
  );

  // Busca lista de mapas para renderizar o mini-mapa
  const mapsQuery = useContentList<MapDocument>(gameId, "maps", { size: MAX_PAGE_SIZE });
  const mapsMap = useMemo(
    () => new Map((mapsQuery.data?.content ?? []).map((m) => [m.extId, m])),
    [mapsQuery.data],
  );

  // Agrupa pontos por mapa
  const groups = useMemo(() => {
    const mapDict = new Map<string, SpawnPointDocument[]>();
    points.forEach((point) => {
      const key = point.map ?? NO_MAP;
      mapDict.set(key, [...(mapDict.get(key) ?? []), point]);
    });

    const result: MapGroup[] = [];
    mapDict.forEach((list, key) => {
      const mapId = list[0].map;
      const name = mapId ? references.name({ kind: "map", extId: mapId }) : "Sem mapa";
      result.push({ id: key, mapId, name, points: list });
    });
    return result;
  }, [points, references]);

  const isSingle = groups.length === 1;

  // Se houver apenas 1 grupo, inicia diretamente selecionado. Se houver vários, inicia no Nível 0 (lista).
  const [selectedId, setSelectedId] = useState<string | null>(isSingle ? groups[0]?.id ?? null : null);

  useEffect(() => {
    if (isSingle && groups[0]) {
      setSelectedId(groups[0].id);
    }
  }, [isSingle, groups]);

  // A localização aberta fica na URL: dá para guardar o link, e o Voltar do navegador retorna à lista.
  const [searchParams, setSearchParams] = useSearchParams();
  const inPlace = Boolean(filter && relation) && !compact;
  // A tela do item tem mais de uma seção: cada uma com o seu parâmetro.
  const locationParam = relation === "drops" ? "dropAt" : relation === "uses" ? "useAt" : "at";
  const requestedLocation = inPlace ? searchParams.get(locationParam) : null;
  const locationSearch = (locationId: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (locationId) next.set(locationParam, locationId);
    else next.delete(locationParam);
    return next;
  };
  const locationTo = (locationId: string) => (inPlace ? `?${locationSearch(locationId)}` : undefined);

  // Link direto para uma localização, com vários mapas: abre o mapa que a tem.
  const activeId = selectedId ?? (requestedLocation ? groups.find((g) => g.points.some((point) => point.location === requestedLocation))?.id : null);
  const activeGroup = activeId != null ? groups.find((g) => g.id === activeId) : null;
  const activeMapDoc = activeGroup?.mapId ? mapsMap.get(activeGroup.mapId) : undefined;
  // Locais do mapa aberto: dão nome e desenho às zonas das ocorrências sem posição.
  const needsZones = Boolean(activeGroup?.points.some((point) => !point.position));
  const locationsQuery = useListing<LocationDocument>(
    gameId,
    "locations",
    { size: MAX_PAGE_SIZE, where: and(activeGroup?.mapId ? rule("map", "equal", activeGroup.mapId) : undefined) },
    { enabled: Boolean(activeGroup?.mapId && needsZones) },
  );
  const mapLocations = locationsQuery.data?.content ?? EMPTY_LOCATIONS;
  const rootLabel = label ?? (filter?.param === "entity" ? "Onde aparece" : "Locais de drop");
  const icon = startIcon ?? (filter?.param === "entity" ? <PlaceIcon color="primary" /> : <MapIcon color="primary" />);

  // Um card por local; o que vale em várias zonas ou só tem posição no mapa fica num card próprio.
  const locationGroups = useMemo(() => {
    const byKey = new Map<string, LocationGroup>();
    (activeGroup?.points ?? []).forEach((point) => {
      const locationIds = (point.position ? [point.location] : ruleZones(point, mapLocations))
        .filter((id): id is string => Boolean(id))
        .sort();
      const key = locationIds.join("|");
      const group = byKey.get(key) ?? { key, locationIds, points: [] };
      group.points.push(point);
      byKey.set(key, group);
    });
    return [...byKey.values()];
  }, [activeGroup, mapLocations]);
  const singles = useMemo(() => locationGroups.filter((group) => group.locationIds.length === 1), [locationGroups]);
  const shared = locationGroups.filter((group) => group.locationIds.length !== 1);

  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? singles : singles.slice(0, FIRST_CARDS);
  // No modo compacto a regra que vale em vários locais vira uma linha para cada um.
  const rowIds = useMemo(() => [...new Set(locationGroups.flatMap((group) => group.locationIds))], [locationGroups]);
  const visibleRows = showAll ? rowIds : rowIds.slice(0, FIRST_ROWS);
  const rowLabel = (id: string) => `${locationById.get(id)?.name ?? id}|${locationById.get(id)?.parent ?? ""}`;
  const unplaced = locationGroups.find((group) => group.locationIds.length === 0);

  // Os documentos trazem imagem, tipo e resumo dos cards.
  const citedIds = useMemo(() => [...new Set(singles.map((group) => group.locationIds[0]))].sort().slice(0, MAX_PAGE_SIZE), [singles]);
  const citedQuery = useContentList<LocationDocument>(
    gameId,
    "locations",
    { size: MAX_PAGE_SIZE, where: and(rule("extId", "in", citedIds)), references: true },
    { enabled: citedIds.length > 0 },
  );
  const locationById = useMemo(
    () => new Map([...mapLocations, ...(citedQuery.data?.content ?? [])].map((location) => [location.extId, location])),
    [mapLocations, citedQuery.data],
  );
  const citedReferences = useMemo(() => new ReferenceIndex(citedQuery.data?.references), [citedQuery.data]);

  // Inclui as regras que valem em vários locais, este entre eles.
  const openPoints = useMemo(
    () =>
      requestedLocation ? locationGroups.filter((group) => group.locationIds.includes(requestedLocation)).flatMap((group) => group.points) : [],
    [locationGroups, requestedLocation],
  );

  if (!points || points.length === 0) return null;

  const openLocation = requestedLocation && openPoints.length > 0 ? requestedLocation : null;
  const locationName = (id: string) => locationById.get(id)?.name ?? references.name({ kind: "location", extId: id });
  const hasPlace = openPoints.some((point) => point.position) || Boolean(openLocation && locationById.get(openLocation)?.area);

  const used = relation === "uses";
  const mapRoute = (mapId: string) => {
    // O ?item= do mapa mostra onde ele se consegue, e não onde se usa.
    const search = filter && !used ? `?${filter.param}=${encodeURIComponent(filter.value)}` : "";
    return `/game/${gameId}/map/${encodeURIComponent(mapId)}${search}`;
  };

  const closeLocation = () => setSearchParams(locationSearch(null));
  const openRoot = () => {
    if (!isSingle) setSelectedId(null);
    if (openLocation) closeLocation();
  };
  const handleBack = () => {
    if (!openLocation) return setSelectedId(null);
    // Fica no mapa desta localização, mesmo que ele tenha vindo só do link.
    setSelectedId(activeGroup?.id ?? null);
    closeLocation();
  };
  const canGoRoot = Boolean(activeGroup && (!isSingle || openLocation));

  const breadcrumbTitle = (
    <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />}>
      <Typography
        variant="subtitle2"
        fontSize={titleSize}
        color={canGoRoot ? "primary" : "text.primary"}
        fontWeight={700}
        sx={{ cursor: canGoRoot ? "pointer" : "default" }}
        onClick={canGoRoot ? openRoot : undefined}
      >
        {rootLabel}
      </Typography>
      {activeGroup && !(compact && isSingle) && (
        <Typography
          variant="subtitle2"
          fontSize={titleSize}
          color={openLocation ? "primary" : "text.primary"}
          fontWeight={700}
          sx={{ cursor: openLocation ? "pointer" : "default" }}
          onClick={openLocation ? handleBack : undefined}
        >
          {activeGroup.name}
        </Typography>
      )}
      {openLocation && (
        <Typography variant="subtitle2" fontSize={titleSize} color="text.primary" fontWeight={700}>
          {locationName(openLocation)}
        </Typography>
      )}
    </Breadcrumbs>
  );

  const actionButtons = (
    <Stack direction="row" spacing={1} alignItems="center">
      {activeGroup && (!isSingle || openLocation) && (
        <Button
          size="small"
          variant="outlined"
          startIcon={<ArrowBackIcon fontSize="small" />}
          onClick={handleBack}
          sx={{ textTransform: "none", whiteSpace: "nowrap", flexShrink: 0 }}
        >
          Voltar
        </Button>
      )}
      {openLocation && (
        <Button
          size="small"
          variant="outlined"
          startIcon={<PlaceIcon fontSize="small" />}
          component={RouterLink}
          to={contentRoute(gameId, "location", openLocation)!}
          sx={{ textTransform: "none", whiteSpace: "nowrap", flexShrink: 0 }}
        >
          Ver local
        </Button>
      )}
      {activeGroup?.mapId && (compact || openLocation) && (
        <Tooltip title={`Abrir no mapa interativo: ${activeGroup.name}`}>
          <IconButton
            size="small"
            color="primary"
            component={RouterLink}
            to={mapRoute(activeGroup.mapId)}
            aria-label="Abrir no mapa interativo"
          >
            <LaunchIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
      {activeGroup?.mapId && !compact && !openLocation && (
        <Button
          size="small"
          variant="outlined"
          startIcon={<LaunchIcon fontSize="small" />}
          component={RouterLink}
          to={mapRoute(activeGroup.mapId)}
          sx={{ textTransform: "none" }}
        >
          Abrir no mapa interativo
        </Button>
      )}
    </Stack>
  );

  return (
    <DetainItem
      startIcon={icon}
      label={breadcrumbTitle}
      count={openLocation ? openPoints.length : (count ?? points.length)}
      actions={actionButtons}
      size={size}
    >
      <Stack spacing={2} sx={{ pt: 0.5 }}>
        {/* Nível 0: escolher o mapa, quando há mais de um */}
        {!activeGroup && (
          <Grid container spacing={1.5}>
            {groups.map((group) => (
              <Grid size={compact ? 12 : { xs: 12, sm: 6, md: 4 }} key={group.id}>
                <DataCard
                  onClick={() => setSelectedId(group.id)}
                  sx={{
                    p: 1.5,
                    gap: 1.5,
                    cursor: "pointer",
                    border: 1,
                    borderColor: "divider",
                    transition: "all 0.2s",
                    "&:hover": {
                      borderColor: "primary.main",
                      bgcolor: "rgba(255, 68, 0, 0.04)",
                    },
                  }}
                >
                  <MapIcon color="primary" />
                  <Stack spacing={0.25} sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" fontWeight={700} noWrap>
                      {group.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {group.points.length} {group.points.length === 1 ? "ocorrência" : "ocorrências"}
                    </Typography>
                  </Stack>
                </DataCard>
              </Grid>
            ))}
          </Grid>
        )}

        {/* Nível 1 compacto: uma linha por local; o mini-mapa só quando há o que desenhar nele */}
        {activeGroup && compact && (
          <Stack spacing={1.5}>
            {rowIds.length > 0 && (
              <Stack divider={<Divider />}>
                {visibleRows.map((id) => {
                  const location = locationById.get(id);
                  const resolved = references.find({ kind: "location", extId: id });
                  return (
                    <LocationRow
                      key={id}
                      extId={id}
                      location={location}
                      name={resolved?.name ?? undefined}
                      parentName={
                        location?.parent
                          ? locationById.get(location.parent)?.name ?? citedReferences.name({ kind: "location", extId: location.parent })
                          : undefined
                      }
                      registered={Boolean(location ?? resolved?.resolvedKind)}
                      ambiguous={rowIds.some((other) => other !== id && rowLabel(other) === rowLabel(id))}
                    />
                  );
                })}
              </Stack>
            )}
            {rowIds.length > visibleRows.length && (
              <Button size="small" onClick={() => setShowAll(true)} sx={{ textTransform: "none", alignSelf: "center" }}>
                Mostrar todos os {rowIds.length} locais
              </Button>
            )}
            {unplaced &&
              groupOccurrences(unplaced.points, filter).map((occurrence) => (
                <OccurrenceDetails
                  key={occurrence.point.extId}
                  occurrence={occurrence}
                  used={used}
                  filter={filter}
                  references={references}
                  zonesShown={false}
                  compact
                />
              ))}
            {activeMapDoc &&
              (activeGroup.points.some((point) => point.position) || rowIds.some((id) => locationById.get(id)?.area)) && (
                <MiniMapPreview
                  mapDoc={activeMapDoc}
                  points={activeGroup.points}
                  references={references}
                  filter={filter}
                  locations={mapLocations}
                  height={180}
                />
              )}
          </Stack>
        )}

        {/* Nível 2: a localização aberta, com o mapa interativo enquadrado nela */}
        {activeGroup && openLocation && (
          <Stack spacing={2}>
            <Divider />
            {activeMapDoc && hasPlace ? (
              <Box sx={{ height: isMobile ? "60vh" : "clamp(360px, 55vh, 640px)", borderRadius: 1, overflow: "hidden", isolation: "isolate" }}>
                <MapView
                  key={`${activeMapDoc.extId}:${openLocation}:${filter?.param}:${filter?.value}`}
                  embedded={{ mapId: activeMapDoc.extId, locationId: openLocation, focus: filter, focusField: relation, focusPoints: openPoints }}
                />
              </Box>
            ) : (
              !mapsQuery.isPending &&
              !citedQuery.isLoading &&
              !locationsQuery.isLoading && (
                <Typography variant="body2" color="text.secondary">
                  Esta localização não tem posição no mapa.
                </Typography>
              )
            )}
            <Grid container spacing={1.5}>
              {groupOccurrences(openPoints, filter).map((occurrence) => (
                <Grid size={{ xs: 12, sm: 6, lg: 4 }} key={occurrence.point.extId}>
                  <DataCard sx={{ p: 1.5, height: "100%", flexDirection: "column", alignItems: "stretch", textAlign: "left" }}>
                    <OccurrenceDetails occurrence={occurrence} used={used} filter={filter} references={references} zonesShown showCount />
                  </DataCard>
                </Grid>
              ))}
            </Grid>
          </Stack>
        )}

        {/* Nível 1: um card por local e o mini-mapa */}
        {activeGroup && !compact && !openLocation && (
          <Stack spacing={2}>
            <Divider />

            {singles.length > 0 && (
              <Grid container spacing={1.5}>
                {visible.map((group) => {
                  const locationId = group.locationIds[0];
                  const location = locationById.get(locationId);
                  const resolved = references.find({ kind: "location", extId: locationId });
                  // Sem cadastro não há tela do local: o card precisa mostrar tudo.
                  const registered = Boolean(location ?? resolved?.resolvedKind);
                  const occurrences = groupOccurrences(group.points, filter);
                  const described = registered ? occurrences.slice(0, CARD_OCCURRENCES) : occurrences;
                  const hidden = occurrences.length - described.length;
                  return (
                    <Grid size={{ xs: 12, sm: 6, lg: 4 }} key={group.key}>
                      <LocationCard
                        extId={locationId}
                        location={location}
                        name={resolved?.name ?? undefined}
                        parentName={location?.parent ? citedReferences.name({ kind: "location", extId: location.parent }) : undefined}
                        registered={registered}
                        to={locationTo(locationId)}
                      >
                        {described.map((occurrence) => (
                          <OccurrenceDetails
                            key={occurrence.point.extId}
                            occurrence={occurrence}
                            used={used}
                            filter={filter}
                            references={references}
                            zonesShown
                            compact={registered}
                          />
                        ))}
                        {hidden > 0 && (
                          <Typography variant="caption" color="text.secondary">
                            e mais {hidden} {hidden === 1 ? "ocorrência" : "ocorrências"}
                          </Typography>
                        )}
                      </LocationCard>
                    </Grid>
                  );
                })}
              </Grid>
            )}
            {singles.length > visible.length && (
              <Button size="small" variant="outlined" onClick={() => setShowAll(true)} sx={{ textTransform: "none", alignSelf: "center" }}>
                Mostrar todos os {singles.length} locais
              </Button>
            )}

            {shared.map((group) => (
              <DataCard key={group.key || "sem-local"} sx={{ p: 1.5, flexDirection: "column", alignItems: "stretch", gap: 1.5, textAlign: "left" }}>
                <Typography variant="body1" fontWeight={800}>
                  {group.locationIds.length > 0 ? `Vale em ${group.locationIds.length} locais` : "Sem local definido"}
                </Typography>
                {group.locationIds.length > 0 && (
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    {group.locationIds.map((id) => (
                      <Button
                        key={id}
                        size="small"
                        variant="outlined"
                        startIcon={<PlaceIcon fontSize="small" />}
                        component={RouterLink}
                        to={locationTo(id) ?? contentRoute(gameId, "location", id)!}
                        sx={{ textTransform: "none" }}
                      >
                        {locationName(id)}
                      </Button>
                    ))}
                  </Stack>
                )}
                {groupOccurrences(group.points, filter).map((occurrence) => (
                  <OccurrenceDetails
                    key={occurrence.point.extId}
                    occurrence={occurrence}
                    used={used}
                    filter={filter}
                    references={references}
                    zonesShown={group.locationIds.length > 0}
                  />
                ))}
              </DataCard>
            ))}

            {activeMapDoc && (
              <Stack spacing={1}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  Localização no mapa:
                </Typography>
                <MiniMapPreview
                  mapDoc={activeMapDoc}
                  points={activeGroup.points}
                  references={references}
                  filter={filter}
                  locations={mapLocations}
                />
              </Stack>
            )}
          </Stack>
        )}
      </Stack>
    </DetainItem>
  );
}
