import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Box, Breadcrumbs, Button, CircularProgress, Divider, Grid, Paper, Stack, Typography } from "@mui/material";
import { AddPhotoAlternate, Edit, Launch, Map as MapIcon, NavigateNext, PhotoLibrary, Place } from "@mui/icons-material";
import { ApiError } from "../../api/ApiError";
import { MAX_PAGE_SIZE, type LocationDocument, type LocationRelated, type MapDocument, type SpawnPointDocument } from "../../api/content";
import { and, rule } from "../../api/query";
import { contentRoute, mediaUrl, ReferenceIndex, resolvedFrom } from "../../api/references";
import { useContentDetails, useContentDocument, useContentList } from "../../api/useContent";
import { useGameEditor } from "../../hooks/useGameAdmin";
import { usePlatform } from "../../hooks/usePlatform";
import { useViewMode } from "../../hooks/useViewMode";
import { useAddImages } from "../common/contentForm";
import { ContentChip } from "../common/ContentChip";
import { DataChip } from "../common/DataChip";
import { DetailField, ReferenceChips } from "../common/DetailField";
import { DetainContainer } from "../common/DetainContainer";
import { StyledContainer } from "../common/StyledContainer";
import { ViewModeSelector } from "../common/ViewModeSelector";
import { MiniMapPreview } from "../map/MiniMapPreview";
import { ruleZones } from "../map/zoneOccupants";
import { LocationCard } from "./LocationCard";
import { LocationContents, LocationTabs } from "./LocationContents";
import { LocationFormDialog } from "./LocationFormDialog";
import { LocationGallery } from "./LocationGallery";
import { LocationImagesDialog } from "./LocationImagesDialog";
import { draftUploads, hasGalleryImages, locationImage, locationImages, locationTypeLabel } from "./locationLabels";
import { locationTabs, sortedSections, type LocationTab } from "./locationTabs";

/** Descrição com uma linha por dado: em "Tamanho: 52 × 18", o rótulo fica em destaque. */
function DescriptionLines({ text }: { text: string }) {
  return (
    <Stack spacing={0.5}>
      {text.split("\n").map((line, index) => {
        const [, label, value] = /^([^:]{1,30}):\s+(.+)$/.exec(line) ?? [];
        return (
          <Typography key={index} variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere", minHeight: "1em" }}>
            {label ? (
              <>
                <Box component="span" sx={{ color: "text.primary", fontWeight: 700 }}>
                  {label}:
                </Box>{" "}
                {value}
              </>
            ) : (
              line
            )}
          </Typography>
        );
      })}
    </Stack>
  );
}

/** Detalhe de um local (bioma, estrutura, masmorra...): imagens, descrição, tudo o que há nele e onde fica. */
export function LocationDetailsPage() {
  const { gameId = "", locationId = "" } = useParams<{ gameId: string; locationId: string }>();
  // Outro local é outra tela: a busca, a aba e a imagem aberta recomeçam.
  return <LocationDetails key={`${gameId}:${locationId}`} gameId={gameId} locationId={locationId} />;
}

function LocationDetails({ gameId, locationId }: { gameId: string; locationId: string }) {
  const { isMobile } = usePlatform();
  const { canEdit } = useGameEditor(gameId);
  const [editing, setEditing] = useState(false);
  const [addingImages, setAddingImages] = useState(false);
  const imageWrites = useAddImages(gameId, "locations");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<string | null>(null);
  // No celular não há o modo de cards, como nas outras telas.
  const [viewMode, setViewMode] = useViewMode("location_contents", isMobile ? "list" : "cards");

  const details = useContentDetails<LocationDocument, LocationRelated>(gameId, "locations", locationId);
  const location = details.data?.document;
  const map = useContentDocument<MapDocument>(gameId, "maps", location?.map);

  // O detalhe traz os pontos ligados ao local; as regras "em todo local da categoria" são lidas à parte.
  const categories = location?.categories ?? [];
  const categoryRules = useContentList<SpawnPointDocument>(
    gameId,
    "spawn-points",
    {
      size: MAX_PAGE_SIZE,
      where: and(rule("condition", "equal", "location_category"), rule("conditionTarget", "in", categories)),
      references: true,
    },
    { enabled: categories.length > 0 },
  );
  const rulesData = categories.length > 0 ? categoryRules.data : undefined;

  const references = useMemo(
    () => new ReferenceIndex([...(rulesData?.references ?? []), ...(details.data?.references ?? [])]),
    [details.data, rulesData],
  );
  const points = useMemo(() => {
    if (!details.data) return [];
    const { document, related } = details.data;
    const byId = new Map(related.spawnPoints.content.map((point) => [point.extId, point]));
    (rulesData?.content ?? []).forEach((point) => {
      const sameMap = !point.map || !document.map || point.map === document.map;
      if (!point.position && sameMap && ruleZones(point, [document]).includes(document.extId)) byId.set(point.extId, point);
    });
    return [...byId.values()];
  }, [details.data, rulesData]);
  const sections = useMemo(() => sortedSections(points), [points]);
  const highlight = useMemo(() => (location ? [location] : []), [location]);

  if (details.isPending) {
    return (
      <StyledContainer title="Carregando..." label="Obtendo dados do local">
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
        title={unregistered ? "Local não cadastrado" : "Não foi possível abrir o local"}
        label={unregistered ? `"${locationId}" é citado em outros conteúdos, mas ainda não foi cadastrado.` : details.error.message}
      >
        <Typography variant="body2" color="text.secondary">
          Verifique o código ou volte para os <Link to={`/game/${gameId}/map`}>mapas</Link>.
        </Typography>
      </StyledContainer>
    );
  }

  const { document, related } = details.data;
  const { spawnPoints, children } = related;
  const name = document.name ?? document.extId;
  const imageId = locationImage(document);
  const images = locationImages(document);
  const hasGallery = hasGalleryImages(document);
  const mapLink = document.map
    ? { to: contentRoute(gameId, "map", document.map)!, name: references.name({ kind: "map", extId: document.map }) }
    : null;
  const parentLink = document.parent
    ? { to: contentRoute(gameId, "location", document.parent)!, name: references.name({ kind: "location", extId: document.parent }) }
    : null;
  // Nos locais importados, o resumo é só o caminho do arquivo, que já está no código.
  const summary = document.summary && !document.extId.endsWith(document.summary.replace(/\.\*$/, "")) ? document.summary : null;
  const hasPlace = Boolean(document.area) || points.some((point) => point.position);

  const extraTabs: LocationTab[] = [];
  if (children.total > 0) {
    extraTabs.push({
      value: "children",
      label: "Locais",
      icon: <Place />,
      count: children.total,
      content: (
        <>
          <Grid container spacing={1.5}>
            {children.content.map((child) => (
              <Grid size={{ xs: 12, sm: 6, lg: 4 }} key={child.extId}>
                <LocationCard extId={child.extId} location={child} />
              </Grid>
            ))}
          </Grid>
          {children.total > children.content.length && (
            <Typography variant="caption" color="text.secondary">
              Mostrando {children.content.length} de {children.total}.
            </Typography>
          )}
        </>
      ),
    });
  }
  if (images.length > 0 || canEdit) {
    extraTabs.push({
      value: "images",
      label: "Imagens",
      icon: <PhotoLibrary />,
      count: images.length,
      // Só com o ícone e o banner, que já aparecem ao lado, o mapa é mais útil de início.
      secondary: !hasGallery,
      content: (
        <>
          {canEdit && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<AddPhotoAlternate />}
              onClick={() => {
                imageWrites.clearError();
                setAddingImages(true);
              }}
              sx={{ textTransform: "none", alignSelf: "flex-end" }}
            >
              Adicionar imagens
            </Button>
          )}
          {images.length > 0 && <LocationGallery name={name} images={images} />}
        </>
      ),
    });
  }
  if (map.data && hasPlace) {
    extraTabs.push({
      value: "map",
      label: "Mapa",
      icon: <MapIcon />,
      content: (
        <>
          {mapLink && (
            <Button
              component={Link}
              to={mapLink.to}
              size="small"
              variant="outlined"
              startIcon={<Launch fontSize="small" />}
              sx={{ textTransform: "none", alignSelf: "flex-end" }}
            >
              Abrir no mapa interativo
            </Button>
          )}
          <MiniMapPreview
            mapDoc={map.data}
            points={points}
            references={references}
            locations={highlight}
            highlight={highlight}
            // Ocupa a altura do cartão: o que sobra depois do botão e das margens.
            height={isMobile ? 360 : "max(260px, calc(100cqh - 84px))"}
          />
        </>
      ),
    });
  }
  const tabs = locationTabs(sections, extraTabs, tab, search, references);
  const hasSelector = tabs.active !== null;
  // A busca é do conteúdo: digitar no Mapa ou nas Imagens leva de volta a ele.
  const changeSearch = (value: string) => {
    setSearch(value);
    if (value && tabs.extra) setTab(null);
  };
  const editButton = canEdit ? (
    <Button variant="outlined" size="small" startIcon={<Edit />} onClick={() => setEditing(true)} sx={{ textTransform: "none", flexShrink: 0 }}>
      Editar
    </Button>
  ) : undefined;

  return (
    <StyledContainer
      title={name}
      label={locationTypeLabel(document.locationType)}
      search={{ placeholder: "Pesquisar neste local..." }}
      searchValue={search}
      onChangeSearch={points.length > 0 ? changeSearch : undefined}
      searchEnd={
        (hasSelector || (canEdit && !isMobile)) && (
          <>
            {hasSelector && <ViewModeSelector mode={viewMode} onChange={setViewMode} />}
            {!isMobile && editButton}
          </>
        )
      }
      actionsStart={
        !isMobile ? (
          <Breadcrumbs separator={<NavigateNext fontSize="small" />}>
            <Link to={`/game/${gameId}`}>Dashboard</Link>
            {mapLink && <Link to={mapLink.to}>{mapLink.name}</Link>}
            {parentLink && <Link to={parentLink.to}>{parentLink.name}</Link>}
            <Typography color="primary">{name}</Typography>
          </Breadcrumbs>
        ) : undefined
      }
      actionsEnd={isMobile ? editButton : <LocationTabs tabs={tabs} onChange={setTab} />}
    >
      <DetainContainer sideWidth={360} fitItems>
        {/* Sem flexShrink 0, o painel encolhe até a altura da tela e corta o final em vez de rolar. */}
        <Paper elevation={0} sx={{ overflow: "hidden", flexShrink: 0, textAlign: "left" }}>
          {imageId && (
            <Box
              component="img"
              src={mediaUrl(imageId, "thumb")}
              alt={name}
              sx={{ width: "100%", height: 200, objectFit: "cover", display: "block" }}
            />
          )}
          <Stack direction="row" alignItems="center" spacing={2} sx={{ p: 2 }}>
            <ContentChip
              target={{ kind: "location", extId: document.extId }}
              resolved={resolvedFrom("location", document)}
              size="large"
              disableLink
            />
            <Stack spacing={0.75} alignItems="flex-start" sx={{ minWidth: 0 }}>
              <Typography variant="h6" fontWeight={800} color="primary.main" sx={{ overflowWrap: "anywhere", lineHeight: 1.2 }}>
                {name}
              </Typography>
              <DataChip label={locationTypeLabel(document.locationType)} />
            </Stack>
          </Stack>

          <Divider />

          <Stack spacing={2} sx={{ p: 2 }}>
            {(summary || document.description) && (
              <DetailField label="Descrição">
                {summary && (
                  <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                    {summary}
                  </Typography>
                )}
                {document.description && <DescriptionLines text={document.description} />}
              </DetailField>
            )}
            {mapLink && (
              <DetailField label="Mapa">
                <Link to={mapLink.to}>{mapLink.name}</Link>
              </DetailField>
            )}
            {parentLink && (
              <DetailField label="Dentro de">
                <Link to={parentLink.to}>{parentLink.name}</Link>
              </DetailField>
            )}
            {document.categories.length > 0 && (
              <DetailField label="Categorias">
                <ReferenceChips targets={document.categories.map((extId) => ({ kind: "category", extId }))} references={references} />
              </DetailField>
            )}
            {document.events.length > 0 && (
              <DetailField label="Eventos">
                <ReferenceChips targets={document.events.map((extId) => ({ kind: "event", extId }))} references={references} />
              </DetailField>
            )}
            <DetailField label="Código">
              <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                {document.extId}
              </Typography>
            </DetailField>
          </Stack>
        </Paper>

        <LocationContents
          tabs={tabs}
          references={references}
          locationName={name}
          viewMode={viewMode}
          header={
            isMobile && (
              <Box sx={{ mb: 1.5 }}>
                <LocationTabs tabs={tabs} onChange={setTab} />
              </Box>
            )
          }
          footer={
            spawnPoints.total > spawnPoints.content.length && (
              <Typography variant="caption" color="text.secondary">
                Lidos {spawnPoints.content.length} de {spawnPoints.total} pontos deste local.
              </Typography>
            )
          }
        />
      </DetainContainer>

      {addingImages && (
        <LocationImagesDialog
          title={`Adicionar imagens a ${name}`}
          submitLabel="Enviar"
          saving={imageWrites.saving}
          error={imageWrites.error}
          onClose={() => setAddingImages(false)}
          onSubmit={async (added) => {
            if (await imageWrites.add(document.extId, draftUploads(added))) setAddingImages(false);
          }}
        />
      )}
      {editing && <LocationFormDialog gameId={gameId} location={document} onClose={() => setEditing(false)} />}
    </StyledContainer>
  );
}
