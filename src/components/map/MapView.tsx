import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  CircularProgress,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip as TooltipReact,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import AddLocationAltIcon from "@mui/icons-material/AddLocationAlt";
import RuleIcon from "@mui/icons-material/Rule";
import ShortcutIcon from "@mui/icons-material/Shortcut";
import LaunchIcon from "@mui/icons-material/Launch";
import MapIcon from "@mui/icons-material/Map";
import DashboardIcon from "@mui/icons-material/Dashboard";
import { useTheme } from "@mui/material/styles";
import {
  divIcon,
  type CircleMarker as LeafletCircleMarker,
  type LatLngBoundsExpression,
  type Layer,
  type LeafletMouseEvent,
  type Map as LeafletMap,
  type Marker as LeafletMarker,
} from "leaflet";
import {
  CircleMarker,
  ImageOverlay,
  MapContainer,
  Marker,
  Pane,
  Polygon,
  Polyline,
  Popup,
  Rectangle,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { Link as RouterLink, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from "react-router-dom";
import {
  MAX_PAGE_SIZE,
  type CategoryDocument,
  type EntityDocument,
  type EventDocument,
  type ItemDocument,
  type LocationDocument,
  type MapDocument,
  type MapMarker,
  type MediaLink,
  type SpawnRule,
  type ShortcutDocument,
  type SpawnPointDocument,
} from "../../api/content";
import { formatChance } from "../../utils/format";
import { previewAttributes } from "../preview/previewTarget";
import { contentRoute, currentMedia, mediaUrl, ReferenceIndex } from "../../api/references";
import { useContentDocument, useContentList, useGame, useListing, useMapLayouts, useMapLocations, useMapMarkers, useSpawnRules } from "../../api/useContent";
import { flattenNodes, layoutAttributeKeys, placeOccupant, resolveLayout } from "../../domain/mapLayout/layout";
import { and, rule } from "../../api/query";
import { useEventFilter } from "../../context/EventFilterContext";
import { useStoredState } from "../../hooks/useCollectedMembers";
import { useGameAdmin, useGameEditor } from "../../hooks/useGameAdmin";
import { usePlatform } from "../../hooks/usePlatform";
import { getPublicUrl } from "../../utils/pathUtils";
import { getDailyResetTimes, getWeeklyResetTimes } from "../../utils/timeUtils";
import { areasContain, areasSize, formatWKTPoint, formatWKTPolygon, parseWKTAreas, parseWKTPoint, rotateLatLng } from "../../utils/wkt";
import { BoundBoxEditorPanel, type Bounds as BoundBoxBounds } from "./BoundBoxEditorPanel";
import { InfoDrawer } from "./InfoDrawer";
import { MapDashboard } from "./MapDashboard";
import {
  computeFilterStats,
  locationCategoryKey,
  locationFilterKeys,
  locationTypeOf,
  MapFilterDrawer,
  occupantCategory,
  SHORTCUT_TYPE,
  SPAWN_TYPE,
  typeLabel,
  type FilterEntity,
  type FilterStats,
} from "./MapFilterDrawer";
import { ContentIcon } from "../common/ContentIcon";
import { MapFormDialog } from "./MapFormDialog";
import { MapInfoOverlay } from "./MapInfoOverlay";
import { MapSpawnPopup } from "./MapSpawnPopup";
import { MapToolbox } from "./MapToolbox";
import { MapWeatherPanel } from "./MapWeatherPanel";
import { MapTimeOfDayPanel } from "./MapTimeOfDayPanel";
import { createMapCRS, leafletBounds, mapImageUrl, type LatLngBounds } from "./mapGeometry";
import markerTemplate from "./marker-icon.html?raw";
import { MapContentDialog, type DrawnGeometry, type EditingContent } from "./MapContentDialog";
import { ShortcutDialog, type ShortcutEndDraft, type ShortcutEndName } from "./ShortcutDialog";
import { ShortcutPopup } from "./ShortcutPopup";
import { shortcutName } from "./shortcutLabels";
import { ZoneOccupantPopup } from "./ZoneOccupantPopup";
import { lastPosition, positionKey, readPosition, rememberPosition, withPosition } from "./mapPosition";
import type { OccurrenceFocus } from "../location/occurrences";
import { matchesConditions, type TimeOfDay } from "../../domain/spawn/conditions";
import { ZoneContentsPanel } from "./ZoneContentsPanel";
import { clusterOffsets, primaryCategory, ruleZones, zoneMarkers } from "./zoneOccupants";
import { MapLayoutTree, type LayoutFilter } from "./MapLayoutTree";
import type { PreviewOccupant } from "./useMapLayoutDraft";

export interface NavigationItem {
  /** location: uma zona do mapa, com o que há nela. */
  type: "entity" | "item" | "location";
  id: string;
}

const MARKER_SIZE = 32;
const EMPTY_MARKERS: MapMarker[] = [];
const EMPTY_LOCATIONS: LocationDocument[] = [];
const EMPTY_SHORTCUTS: ShortcutDocument[] = [];
const EMPTY_RULES: SpawnRule[] = [];
const ZONE_MARKER_SIZE = 30;
const SHORTCUT_SIZE = 26;
/** Atalho que leva a algum lugar, e a ponta de chegada de um atalho só de ida. */
const SHORTCUT_COLOR = "#7e57c2";
const ARRIVAL_COLOR = "#78909c";
/** Símbolos do Material: ida e volta, só ida (a saída) e a chegada. */
const SHORTCUT_PATHS = {
  both: "M6.99 11 3 15l3.99 4v-3H14v-2H6.99zM21 9l-3.99-4v3H10v2h7.01v3z",
  departure: "m21 11-6-6v5H8c-2.76 0-5 2.24-5 5v4h2v-4c0-1.65 1.35-3 3-3h7v5z",
  arrival: "M11 7 9.6 8.4l2.6 2.6H2v2h10.2l-2.6 2.6L11 17l5-5zm9 12h-8v2h8c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-8v2h8z",
};
const DEFAULT_BOUNDS: LatLngBounds = [
  [0, 0],
  [1000, 1000],
];
/** Locais desenhados com o nome fixo e sem clique; os demais tipos abrem popup. */
const LABELED_LOCATION_TYPES = new Set(["location", "region", "biome"]);

/** Fundo do mapa procedural, que não tem imagem: tudo o que não é bioma é mar. */
const OCEAN = "#123a4a";
/** O local selecionado: azul, para não se confundir com o laranja dos demais. */
const SELECTED_COLOR = "#40a9ff";

/**
 * Cor de um local desenhado. Cada bioma fica com um matiz próprio, tirado do código: uma paleta
 * fixa só serviria para um jogo, e aqui qualquer jogo pode ter bioma.
 */
function locationColor(type: string, extId: string, fallback: string): string {
  if (type !== "biome") return fallback;
  let hash = 0;
  for (let i = 0; i < extId.length; i++) hash = (hash * 31 + extId.charCodeAt(i)) | 0;
  return `hsl(${Math.abs(hash) % 360}, 55%, 55%)`;
}
const TRANSPARENT_PIXEL = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1' height='1'></svg>";

/** Enquadra o mapa no local, uma vez, depois de o cartão ter o tamanho final. */
const FitTo = ({ latlngs }: { latlngs: [number, number][] }) => {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || latlngs.length === 0) return;
    const timer = setTimeout(() => {
      done.current = true;
      map.invalidateSize();
      // Um ponto só não tem extensão: sem teto, o zoom iria até o fim.
      const single = latlngs.every(([lat, lng]) => lat === latlngs[0][0] && lng === latlngs[0][1]);
      map.fitBounds(latlngs, { padding: [24, 24], ...(single && { maxZoom: map.getZoom() + 2 }) });
    }, 150);
    return () => clearTimeout(timer);
  }, [map, latlngs]);
  return null;
};

/**
 * Nomes de lugar que se sobrepõem não dão para ler: em cada zoom ficam só os que cabem, e os demais aparecem ao
 * aproximar. `labels` muda quando os locais desenhados mudam.
 */
const PlaceLabelFit = ({ labels }: { labels: unknown }) => {
  const map = useMap();
  useEffect(() => {
    let timer = 0;
    const fit = () => {
      window.clearTimeout(timer);
      // Só depois da animação de zoom: no meio dela as posições na tela ainda são as antigas.
      timer = window.setTimeout(() => {
        const kept: DOMRect[] = [];
        // Os curtos primeiro: assim cabem mais nomes.
        [...map.getContainer().querySelectorAll<HTMLElement>(".place-label")]
          .map((element) => ({ element, box: element.getBoundingClientRect() }))
          .sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)
          .forEach(({ element, box }) => {
            const overlaps = kept.some((other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top);
            element.classList.toggle("place-label-hidden", overlaps);
            if (!overlaps) kept.push(box);
          });
      }, 300);
    };
    fit();
    map.on("zoomend moveend", fit);
    return () => {
      window.clearTimeout(timer);
      map.off("zoomend moveend", fit);
    };
  }, [map, labels]);
  return null;
};

/** Segue o cursor e o zoom do mapa, para a barra de coordenadas. */
const CursorTracker = ({ onMouseMove, onZoom }: { onMouseMove: (coords: [number, number]) => void; onZoom: (zoom: number) => void }) => {
  const map = useMapEvents({
    mousemove(event) {
      onMouseMove([event.latlng.lat, event.latlng.lng]);
    },
    zoomend() {
      onZoom(map.getZoom());
    },
  });
  // O zoom inicial vem do mapa, antes de qualquer movimento.
  useEffect(() => onZoom(map.getZoom()), [map, onZoom]);
  return null;
};

interface PositionInUrlProps {
  toLatLng: (x: number, y: number) => [number, number];
  toGame: (latlng: [number, number]) => [number, number];
}

/** Guarda na URL onde o mapa está, a cada movimento, e segue a posição de um link ou do Voltar do navegador. */
const PositionInUrl = ({ toLatLng, toGame }: PositionInUrlProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigationType = useNavigationType();
  const { pathname } = useLocation();
  const browserPath = useRef(window.location.pathname);
  useEffect(() => {
    browserPath.current = window.location.pathname;
  }, [pathname]);
  const map = useMapEvents({
    moveend() {
      // Já saindo para outra tela (o mapa ainda deslizando): escrever aqui desfaria a navegação.
      if (window.location.pathname !== browserPath.current) return;
      const center = map.getCenter();
      const [x, y] = toGame([center.lat, center.lng]);
      // Os parâmetros do endereço atual: os do render podem estar um movimento atrás.
      const current = new URLSearchParams(window.location.search);
      const next = withPosition(current, { x, y, zoom: map.getZoom() });
      // Substitui a entrada do histórico: o Voltar sai do mapa em vez de desfazer cada movimento.
      if (next.toString() !== current.toString()) setSearchParams(next, { replace: true });
    },
  });
  const key = positionKey(searchParams);
  const applied = useRef(key);
  useEffect(() => {
    // Substituição é a escrita daqui mesmo; só link e Voltar/Avançar movem o mapa.
    if (navigationType !== "REPLACE" && key && key !== applied.current) {
      const position = readPosition(searchParams)!;
      map.setView(toLatLng(position.x, position.y), position.zoom);
    }
    applied.current = key;
  }, [key, navigationType, searchParams, map, toLatLng]);
  return null;
};

/** Leva o mapa até o ponto, ao seguir um atalho; fecha o popup aberto e chega perto. */
const FocusOn = ({ latlng, at }: { latlng: [number, number]; at: number }) => {
  const map = useMap();
  useEffect(() => {
    map.closePopup();
    const max = map.getMaxZoom();
    // Mapa sem zoom máximo cadastrado: aproxima dois níveis de onde está.
    map.setView(latlng, Number.isFinite(max) ? Math.max(map.getZoom(), max - 1) : map.getZoom() + 2);
    // Só quando se pede de novo (at), não a cada render com a mesma posição.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, at]);
  return null;
};

/** Marcador de uma ponta do atalho: o ícone dele, ou o símbolo do sentido. */
function shortcutIconHtml(path: string, color: string, iconUrl: string | null): string {
  const inner = iconUrl
    ? `<img src="${iconUrl}" style="width: 80%; height: 80%; object-fit: contain;" />`
    : `<svg viewBox="0 0 24 24" width="16" height="16" fill="white"><path d="${path}" /></svg>`;
  return `<div style="width: ${SHORTCUT_SIZE}px; height: ${SHORTCUT_SIZE}px; border-radius: 50%; background: ${iconUrl ? "white" : color};
    border: 3px solid ${color}; box-sizing: border-box; display: flex; align-items: center; justify-content: center;
    box-shadow: 0 2px 8px rgba(0,0,0,0.5); overflow: hidden;">${inner}</div>`;
}

/** Enter fecha a zona desenhada; Esc desiste dela. O mesmo que os botões da caixa de ferramentas. */
const DrawKeyboard = ({ onFinish, onCancel }: { onFinish: () => void; onCancel: () => void }) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter") onFinish();
      else if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onFinish, onCancel]);
  return null;
};

interface MapEventsHandlerProps {
  onClick: (coords: [number, number]) => void;
  onDoubleClick: () => void;
  /** Botão direito: a posição no mapa e o ponto da tela, para abrir o menu ali. */
  onContextMenu: (event: LeafletMouseEvent, map: LeafletMap) => void;
}

const MapEventsHandler = ({ onClick, onDoubleClick, onContextMenu }: MapEventsHandlerProps) => {
  const map = useMapEvents({
    click(event) {
      if (!event.originalEvent.shiftKey) onClick([event.latlng.lat, event.latlng.lng]);
    },
    dblclick() {
      onDoubleClick();
    },
    // Chega aqui também quando o clique é sobre um polígono ou marcador: o evento sobe até o mapa.
    contextmenu(event) {
      event.originalEvent.preventDefault();
      onContextMenu(event, map);
    },
  });
  return null;
};

/** Todas as chaves de categoria de local dos tipos dados (padrão: todos). */
function allLocationCategoryKeys(stats: FilterStats, types?: string[]): string[] {
  return Object.entries(stats.locationCategories)
    .filter(([type]) => !types || types.includes(type))
    .flatMap(([type, categories]) => categories.map(([category]) => locationCategoryKey(type, category)));
}

/** Valores de cada filtro do mapa, para perceber o que surgiu depois de um cadastro. */
interface KnownFilters {
  types: Set<string>;
  locationCategories: Set<string>;
  categories: Set<string>;
  entities: Set<string>;
}

const escapeHtml = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** O marcador com o card de resumo do primeiro ocupante; os demais entram como contagem. O clique segue abrindo o popup. */
function withPreview(html: string, occupants: MapMarker["occupants"], place: string, name?: string | null): string {
  const [first] = occupants;
  if (!first) return html;
  const others = occupants.length - 1;
  const note = [
    name,
    first.chance !== null && formatChance(first.chance),
    first.level !== null && `nível ${first.level}`,
    others > 0 && `e mais ${others} ${place}`,
  ].filter(Boolean);
  const attributes = Object.entries(previewAttributes({ kind: first.kind, extId: first.extId }, note.join(" · ")));
  return attributes.length > 0 ? `<div ${attributes.map(([name, value]) => `${name}="${escapeHtml(value)}"`).join(" ")}>${html}</div>` : html;
}

interface StableMarkerProps {
  position: [number, number];
  iconHtml: string;
  size: number;
  className: string;
  interactive: boolean;
  layerRef?: React.Ref<LeafletMarker>;
  /** Deslocamento em px a partir da posição, para vários marcadores dividirem o mesmo ponto. */
  offset?: [number, number];
  children?: React.ReactNode;
}

const StableMarker = ({ position, iconHtml, size, className, interactive, layerRef, offset, children }: StableMarkerProps) => {
  const [dx, dy] = offset ?? [0, 0];
  const icon = useMemo(
    () => divIcon({ html: iconHtml, iconAnchor: [size / 2 - dx, size / 2 - dy], popupAnchor: [0, -size / 2], className }),
    [iconHtml, size, className, dx, dy],
  );
  return (
    <Marker ref={layerRef} position={position} icon={icon} interactive={interactive}>
      {children}
    </Marker>
  );
};

interface MarkerStyle {
  background: string;
  inner: string;
  border: number;
  image: string;
}

function markerIconHtml(iconUrl: string | null, style: MarkerStyle, size: number, className: string): string {
  return markerTemplate
    .replaceAll("{{ICON_URL}}", iconUrl ?? TRANSPARENT_PIXEL)
    .replaceAll("{{CLASS_NAME}}", className)
    .replaceAll("{{BACKGROUND_STYLE}}", style.background)
    .replaceAll("{{INNER_COLOR}}", style.inner)
    .replaceAll("{{BORDER_WIDTH}}", String(style.border))
    .replaceAll("{{SIZE}}", String(size))
    .replaceAll("{{IMAGE_STYLE}}", style.image);
}

/**
 * Camada clicável do mapa, para o menu do botão direito listar tudo o que está sob o cursor. Polígono
 * acerta pela área (coordenadas de jogo); ponto e marcador, pela distância na tela.
 */
interface Pickable {
  layer: Layer;
  label: string;
  secondary: string;
  kind: "spawn_point" | "location" | "shortcut";
  iconMediaId: string | null;
  areas?: [number, number][][][];
  /** Área do polígono; ponto e marcador ficam com 0, sempre antes. */
  size: number;
  /** Distância na tela, em px, que ainda acerta um ponto. */
  radius: number;
}

interface CollectedState {
  collected: boolean;
  /** Quanto do tempo até reaparecer já passou, de 0 a 100; nulo quando não há contagem. */
  percent: number | null;
}

/** Situação de um ponto marcado como coletado, pelo modo de respawn e pelos horários de reset do jogo. */
function collectedState(marker: MapMarker, collectedAt: number | undefined, now: number, resetTime?: string, resetDay?: number): CollectedState {
  if (!collectedAt) return { collected: false, percent: null };
  const mode = marker.respawnMode ?? "respawn";
  if (mode === "respawn") {
    if (!marker.respawnDelayMinutes) return { collected: true, percent: null };
    const total = marker.respawnDelayMinutes * 60_000;
    const elapsed = now - collectedAt;
    return elapsed >= total ? { collected: false, percent: null } : { collected: true, percent: (elapsed / total) * 100 };
  }
  if (mode === "daily" || mode === "weekly") {
    const { lastReset, nextReset } =
      mode === "daily" ? getDailyResetTimes(now, resetTime) : getWeeklyResetTimes(now, resetTime, resetDay);
    if (collectedAt < lastReset) return { collected: false, percent: null };
    return { collected: true, percent: ((now - lastReset) / (nextReset - lastReset)) * 100 };
  }
  return { collected: true, percent: null };
}

interface FilterBannerProps {
  label: string;
  document: { name: string | null; media: MediaLink[] } | undefined;
  /** A página do conteúdo filtrado. */
  to: string;
  onClear: () => void;
}

/** Aviso de filtro vindo da URL (?item= ou ?entity=), com atalho para a página e para remover. */
function FilterBanner({ label, document, to, onClear }: FilterBannerProps) {
  const theme = useTheme() as any;
  const { isMobile } = usePlatform();
  const iconId = document ? currentMedia(document.media, "icon") ?? currentMedia(document.media, "screenshot") : null;
  return (
    <Paper
      elevation={0}
      sx={{
        backgroundColor: theme.designTokens.colors.glassBg,
        backdropFilter: theme.designTokens.colors.glassFilter,
        borderRadius: 1,
        border: 1,
        borderColor: "primary.main",
        color: "text.primary",
        p: 2,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: isMobile ? "auto" : "400px",
      }}
    >
      <Stack direction="row" spacing={2} alignItems="center">
        <Avatar
          src={iconId ? mediaUrl(iconId) : undefined}
          variant="rounded"
          sx={{ width: 40, height: 40, bgcolor: "rgba(0,0,0,0.3)", border: 1, borderColor: "divider" }}
        />
        <Stack>
          <Typography variant="caption" sx={{ color: "primary.main", fontWeight: 800 }}>
            {label}
          </Typography>
          <Typography variant="subtitle2" fontWeight={700}>
            {document?.name ?? "..."}
          </Typography>
        </Stack>
      </Stack>
      <Stack direction="row" spacing={0.5}>
        <TooltipReact title="Detalhar" disableInteractive placement="top">
          <IconButton component={RouterLink} to={to} size="small" sx={{ color: "text.secondary" }}>
            <LaunchIcon fontSize="small" />
          </IconButton>
        </TooltipReact>
        <TooltipReact title="Remover filtro" disableInteractive placement="top">
          <IconButton onClick={onClear} size="small" sx={{ color: "text.secondary" }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </TooltipReact>
      </Stack>
    </Paper>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", height: "100%", width: "100%", gap: 2 }}>
      <CircularProgress color="primary" />
      <Typography>{text}</Typography>
    </Box>
  );
}

/** O mapa dentro da tela de um local: só o que há nele, enquadrado nele. */
export interface EmbeddedMap {
  mapId: string;
  locationId: string;
  /** Categoria que começa ligada; nula, todas. Trocar refaz o filtro. */
  category?: string | null;
  /** Só este ocupante começa ligado (os baús, por exemplo). */
  occupant?: string | null;
  /** Só os pontos deste item ou entidade, na tela dele. */
  focus?: OccurrenceFocus;
  /** Como ele está nos pontos: aparecendo ou no drop. */
  focusField?: "occupant" | "drops";
  /** Os pontos dele neste local: entre as regras sem posição, só estas valem. */
  focusPoints?: SpawnPointDocument[];
}

/**
 * Mapa do jogo lido da API: imagem ou tiles, pontos de spawn, áreas dos locais, climas e ferramentas de marcação.
 * Com `embedded`, o mapa e o local vêm de fora, não da URL.
 */
export const MapView = ({ embedded }: { embedded?: EmbeddedMap }) => {
  const theme = useTheme() as any;
  const { gameId = "", mapId: routeMapId, view: routeView } = useParams();
  const urlMapId = embedded?.mapId ?? routeMapId;
  const urlView = embedded ? "map" : routeView;
  const focusItemId = embedded?.focus?.param === "item" ? embedded.focus.value : null;
  const focusField = embedded?.focusField ?? "occupant";
  const focusPoints = embedded?.focusPoints;
  const focusEntityId = embedded?.focus?.param === "entity" ? embedded.focus.value : null;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const filterItemId = embedded ? null : searchParams.get("item");
  const filterEntityId = embedded ? null : searchParams.get("entity");
  const { isMobile } = usePlatform();
  const { activeEventIds, toggleEvent } = useEventFilter();

  const [cursorCoords, setCursorCoords] = useState<[number, number]>([0, 0]);
  const [navigationStack, setNavigationStack] = useState<NavigationItem[]>([]);
  const [snackbar, setSnackbar] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<"point" | "polygon" | null>(null);
  const [currentPoints, setCurrentPoints] = useState<[number, number][]>([]);
  const [isBoundBoxEditorOpen, setIsBoundBoxEditorOpen] = useState(false);
  const { isAdmin } = useGameAdmin(gameId);
  const { canEdit } = useGameEditor(gameId);
  const [isEditingMap, setIsEditingMap] = useState(false);
  const [previewBounds, setPreviewBounds] = useState<BoundBoxBounds | null>(null);
  // O que acabou de ser desenhado e espera o registro; nulo, nada em aberto.
  const [drawn, setDrawn] = useState<DrawnGeometry | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  // O registro aberto para edição, e o que espera um desenho novo no lugar da geometria dele.
  const [editing, setEditing] = useState<EditingContent | null>(null);
  // Cadastro de regra de surgimento sem posição (ex.: peixe que nasce em locais da categoria Rio).
  const [newRule, setNewRule] = useState(false);
  const [redrawFor, setRedrawFor] = useState<EditingContent | null>(null);
  // Atalho aberto no formulário: edição (editId) ou cadastro novo, com as pontas já conhecidas.
  const [shortcutForm, setShortcutForm] = useState<{
    editId?: string;
    initial?: { origin: ShortcutEndDraft; destination: ShortcutEndDraft };
  } | null>(null);
  // Ponta de atalho sendo marcada: o formulário fica escondido até o clique, que vai para `apply`.
  const [shortcutPick, setShortcutPick] = useState<{ apply: (wkt: string) => void } | null>(null);
  // Aonde o mapa vai depois de seguir um atalho; `at` distingue dois pedidos para o mesmo lugar.
  const [focus, setFocus] = useState<{ mapId: string; x: number; y: number; at: number } | null>(null);
  const [visibleTypes, setVisibleTypes] = useState<string[]>([]);
  // Períodos ligados no painel de horário; nenhum é "qualquer hora".
  const [activeTimes, setActiveTimes] = useState<TimeOfDay[]>([]);
  const [visibleLocationCategories, setVisibleLocationCategories] = useState<string[]>([]);
  const [visibleCategories, setVisibleCategories] = useState<string[]>([]);
  const [visibleEntities, setVisibleEntities] = useState<string[]>([]);
  const [filtersFor, setFiltersFor] = useState<string | null>(null);
  const [hideCollected, setHideCollected] = useState(false);
  const [collectedPoints, setCollectedPoints] = useStoredState<Record<string, number>>(`collected_points_${gameId}`, {});
  const [now, setNow] = useState(Date.now());
  // Menu do botão direito: onde foi no mapa e onde abrir na tela.
  const [contextMenu, setContextMenu] = useState<{
    latlng: [number, number];
    screen: { left: number; top: number };
    /** Tudo o que está sob o cursor, do mais específico para o maior. */
    picks: Pickable[];
  } | null>(null);
  const knownFilters = useRef<KnownFilters | null>(null);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const maps = useContentList<MapDocument>(gameId, "maps", { size: MAX_PAGE_SIZE, sort: "name" });
  const game = useGame(gameId);
  const mapList = maps.data?.content;
  const selectedMap = mapList?.find((map) => map.extId === urlMapId);
  const selectedMapId = selectedMap?.extId;
  const urlFiltered = Boolean(filterItemId || filterEntityId);
  // ?location= limita o mapa a um local, como na tela dele, com a categoria que estava escolhida lá. No dashboard o
  // mesmo parâmetro é o local aberto na navegação, que precisa da lista inteira.
  const showsMap = (urlView ?? selectedMap?.defaultView ?? selectedMap?.availableViews[0] ?? "map") === "map";
  const filterLocationId = !embedded && showsMap ? searchParams.get("location") : null;
  const scopeLocationId = embedded?.locationId ?? filterLocationId;
  const scopeCategory = (embedded ? embedded.category : filterLocationId && searchParams.get("category")) || null;
  const scopeOccupant = (embedded ? embedded.occupant : filterLocationId && searchParams.get("occupant")) || null;

  const markerFilter = useMemo(
    () =>
      and(
        filterItemId && rule("yields", "equal", `item:${filterItemId}`),
        focusItemId && rule(focusField, "equal", `item:${focusItemId}`),
        filterEntityId && rule("occupant", "equal", `entity:${filterEntityId}`),
        focusEntityId && rule(focusField, "equal", `entity:${focusEntityId}`),
        scopeLocationId && rule("location", "equal", scopeLocationId),
      ),
    [filterItemId, filterEntityId, focusItemId, focusEntityId, focusField, scopeLocationId],
  );
  // Layout do filtro montado pelo admin (o do mapa, senão o do jogo); sem layout, o filtro é automático.
  const mapLayouts = useMapLayouts(gameId);
  const layout = useMemo(() => resolveLayout(mapLayouts.data, selectedMapId), [mapLayouts.data, selectedMapId]);
  const layoutKeys = useMemo(() => layoutAttributeKeys(layout?.nodes), [layout]);
  const markers = useMapMarkers(gameId, selectedMapId, markerFilter, layoutKeys);
  const locations = useMapLocations(gameId, selectedMapId);
  // Atalhos com alguma ponta neste mapa; as referências dão nome aos requisitos no popup.
  const shortcuts = useListing<ShortcutDocument>(
    gameId,
    "shortcuts",
    { size: MAX_PAGE_SIZE, references: true, where: and(selectedMapId && rule("map", "equal", selectedMapId)) },
    { enabled: Boolean(selectedMapId) },
  );
  const events = useContentList<EventDocument>(gameId, "events", { size: MAX_PAGE_SIZE, sort: "name" });
  const categories = useContentList<CategoryDocument>(gameId, "categories", { size: MAX_PAGE_SIZE, sort: "name" });
  const filterItem = useContentDocument<ItemDocument>(gameId, "items", filterItemId);
  // Regras sem posição (peixe que nasce num lago, em todo rio): viram marcadores dentro das zonas.
  const spawnRules = useSpawnRules(gameId, selectedMapId, layoutKeys);
  const filterEntity = useContentDocument<EntityDocument>(gameId, "entities", filterEntityId);

  const markerList = markers.data?.content ?? EMPTY_MARKERS;
  // Limitado a um local, só ele e os que ficam dentro dele.
  const locationList = useMemo(() => {
    const all = locations.data ?? EMPTY_LOCATIONS;
    return scopeLocationId
      ? all.filter((location) => location.extId === scopeLocationId || location.parent === scopeLocationId)
      : all;
  }, [locations.data, scopeLocationId]);
  const shortcutList = shortcuts.data?.content ?? EMPTY_SHORTCUTS;
  const shortcutReferences = useMemo(() => new ReferenceIndex(shortcuts.data?.references), [shortcuts.data]);
  // Como os marcadores, regra de evento só vale com um dos eventos ativos; com ?item= ou ?entity=, só a do filtro.
  const zoneRules = useMemo(
    () =>
      (spawnRules.data?.content ?? EMPTY_RULES).filter(
        (spawnRule) =>
          !spawnRule.position &&
          (!scopeLocationId || ruleZones(spawnRule, locationList).some((zone) => locationList.some((location) => location.extId === zone))) &&
          ((spawnRule.events ?? []).length === 0 || spawnRule.events.some((event) => activeEventIds.includes(event))) &&
          (!focusPoints || focusPoints.some((point) => point.extId === spawnRule.extId)) &&
          (!filterItemId || (spawnRule.occupants ?? []).some((occupant) => occupant.kind === "item" && occupant.extId === filterItemId)) &&
          (!filterEntityId || (spawnRule.occupants ?? []).some((occupant) => occupant.kind === "entity" && occupant.extId === filterEntityId)),
      ),
    [spawnRules.data, activeEventIds, filterItemId, filterEntityId, scopeLocationId, focusPoints, locationList],
  );
  const stats = useMemo(
    () => computeFilterStats([...markerList, ...(zoneRules as unknown as MapMarker[])], locationList, shortcutList.length),
    [markerList, zoneRules, locationList, shortcutList.length],
  );
  // Um ocupante por ext id, para a pré-visualização do editor de layout.
  const previewOccupants = useMemo(() => {
    const unique = new Map<string, PreviewOccupant>();
    [...markerList, ...(zoneRules as unknown as MapMarker[])].forEach((marker) =>
      marker.occupants.forEach((occupant) => {
        if (!unique.has(occupant.extId)) unique.set(occupant.extId, occupant);
      }),
    );
    return [...unique.values()];
  }, [markerList, zoneRules]);
  // Onde cada ocupante cai no layout (por ext id, o mesmo do filtro de ocupantes) e o que fica escondido de
  // partida: nó com defaultVisible false esconde ele e os descendentes.
  const layoutFilter = useMemo(() => {
    if (!layout) return null;
    const nodeOf = new Map<string, string | null>();
    const entitiesByNode = new Map<string, Record<string, FilterEntity>>();
    const others: Record<string, FilterEntity> = {};
    [...markerList, ...(zoneRules as unknown as MapMarker[])].forEach((marker) =>
      marker.occupants.forEach((occupant) => {
        if (!nodeOf.has(occupant.extId)) nodeOf.set(occupant.extId, placeOccupant(layout.nodes, occupant));
        const nodeId = nodeOf.get(occupant.extId) ?? null;
        const bucket = nodeId === null ? others : (entitiesByNode.get(nodeId) ?? {});
        if (nodeId !== null) entitiesByNode.set(nodeId, bucket);
        const entity = (bucket[occupant.extId] ??= { count: 0, name: occupant.name ?? occupant.extId, iconMediaId: occupant.iconMediaId });
        entity.count++;
      }),
    );
    const hiddenNodes = new Set<string>();
    const hide = (nodes: typeof layout.nodes, hidden: boolean) =>
      nodes.forEach((node) => {
        const off = hidden || node.defaultVisible === false;
        if (off) hiddenNodes.add(node.id);
        hide(node.children, off);
      });
    hide(layout.nodes, false);
    const nodeById = new Map(flattenNodes(layout.nodes).map((node) => [node.id, node]));
    const filter: LayoutFilter = { nodes: layout.nodes, entitiesByNode, others };
    return {
      filter,
      nodeOf,
      nodeById,
      /** O ocupante começa ligado? */
      startsVisible: (extId: string) => !hiddenNodes.has(nodeOf.get(extId) ?? ""),
    };
  }, [layout, markerList, zoneRules]);
  // Zonas do mapa (locais com polígono), da menor para a maior: a primeira que contém o cursor é a
  // mais específica.
  const zones = useMemo(
    () =>
      locationList
        .map((location) => ({ name: location.name ?? location.extId, areas: parseWKTAreas(location.area) }))
        .filter((zone) => zone.areas.length > 0)
        .map((zone) => ({ ...zone, size: areasSize(zone.areas) }))
        .sort((a, b) => a.size - b.size),
    [locationList],
  );
  const categoryNames = useMemo(
    () => new Map((categories.data?.content ?? []).map((category) => [category.extId, category.name])),
    [categories.data],
  );

  const bounds = useMemo<LatLngBounds>(() => (selectedMap ? leafletBounds(selectedMap) : DEFAULT_BOUNDS), [selectedMap]);
  const rotate = selectedMap?.rotate ?? 0;
  const crs = useMemo(() => createMapCRS(bounds, selectedMap?.tiles ?? null), [bounds, selectedMap]);
  const availableViews = selectedMap && selectedMap.availableViews.length > 0 ? selectedMap.availableViews : ["map", "dashboard"];
  const defaultView = selectedMap?.defaultView ?? availableViews[0] ?? "map";
  const viewMode = urlView ?? defaultView;

  /** Coordenadas de jogo (x, y) para a posição desenhada, com a rotação do mapa. */
  const toLatLng = useCallback(
    (x: number, y: number): [number, number] => (rotate ? rotateLatLng([y, x], bounds, rotate) : [y, x]),
    [rotate, bounds],
  );

  // Limitado a um local, o mapa abre na área dele; sem área, nos pontos.
  const fitLatLngs = useMemo<[number, number][]>(() => {
    if (!scopeLocationId || !locations.data || !markers.data || markers.isPlaceholderData) return [];
    const own = locationList.find((location) => location.extId === scopeLocationId);
    const area = parseWKTAreas(own?.area ?? null).flat(2);
    return (area.length > 0 ? area : markerList.map((marker) => parseWKTPoint(marker.position))).map(([x, y]) => toLatLng(x, y));
  }, [scopeLocationId, locations.data, markers.data, markers.isPlaceholderData, locationList, markerList, toLatLng]);

  // Sem mapa na URL, abre o primeiro na visão padrão dele.
  useEffect(() => {
    if (urlMapId || !mapList || mapList.length === 0) return;
    const first = mapList[0];
    navigate(`/game/${gameId}/map/${encodeURIComponent(first.extId)}/${first.defaultView ?? first.availableViews[0] ?? "map"}`, {
      replace: true,
    });
  }, [urlMapId, mapList, gameId, navigate]);

  // A posição do link, de quem o abriu ou do próprio movimento, é a última deste mapa.
  useEffect(() => {
    const position = embedded ? null : readPosition(searchParams);
    if (position && selectedMapId) rememberPosition(gameId, selectedMapId, position);
  }, [embedded, searchParams, gameId, selectedMapId]);

  // Visão que o mapa não oferece volta para a padrão.
  useEffect(() => {
    if (!embedded && selectedMap && !availableViews.includes(viewMode)) {
      navigate(`/game/${gameId}/map/${encodeURIComponent(selectedMap.extId)}/${defaultView}`, { replace: true });
    }
  }, [selectedMap, viewMode, availableViews.join(","), defaultView, gameId, navigate, embedded]);

  useEffect(() => {
    setPreviewBounds(null);
  }, [selectedMapId]);

  // De que são os filtros de partida: do mapa ou, limitado a um local, também dele e da categoria escolhida.
  const filtersKey = selectedMapId && scopeLocationId ? `${selectedMapId}|${scopeLocationId}|${scopeCategory ?? ""}|${scopeOccupant ?? ""}` : selectedMapId;

  // Filtros de partida, uma vez por mapa: os padrões do mapa ou tudo que há nele.
  useEffect(() => {
    // Ao trocar o filtro da URL, os pontos do filtro anterior ficam na tela até os novos chegarem: não servem de base.
    if (markers.isPlaceholderData) return;
    if (!selectedMap || !filtersKey || !markers.data || !locations.data || !mapLayouts.isFetched || urlFiltered || filtersFor === filtersKey) return;
    if (scopeLocationId) {
      // Limitado a um local, os padrões do mapa não valem: mostra tudo o que há nele, ou a categoria escolhida.
      if (spawnRules.isPending) return;
      const shown = [...markerList, ...(zoneRules as unknown as MapMarker[])]
        .flatMap((marker) => marker.occupants)
        .filter((occupant) => {
          if (scopeOccupant) return occupant.extId === scopeOccupant;
          if (scopeCategory) return occupant.categories.includes(scopeCategory);
          return layoutFilter?.startsVisible(occupant.extId) ?? true;
        });
      setVisibleTypes([...new Set([...stats.types.map(([type]) => type), SPAWN_TYPE])]);
      setVisibleLocationCategories(allLocationCategoryKeys(stats));
      setVisibleCategories([...new Set(shown.map(occupantCategory))]);
      setVisibleEntities([...new Set(shown.map((occupant) => occupant.extId))]);
      setFiltersFor(filtersKey);
      knownFilters.current = null;
      return;
    }
    const defaults = selectedMap.defaultFilters;
    const hasEntityDefaults = defaults.entities.length > 0 || defaults.categories.length > 0;
    const entities = new Set(defaults.entities);
    stats.categories.forEach(([category, data]) => {
      if (!hasEntityDefaults || defaults.categories.includes(category)) {
        Object.keys(data.entities).forEach((id) => entities.add(id));
      }
    });
    const types = defaults.types.length > 0 ? [...defaults.types] : stats.types.map(([type]) => type);
    // Atalho começa sempre visível: os tipos padrão gravados nos mapas não o conhecem.
    if (!types.includes(SHORTCUT_TYPE)) types.push(SHORTCUT_TYPE);
    setVisibleTypes(types);
    setVisibleLocationCategories(allLocationCategoryKeys(stats, types));
    setVisibleCategories(defaults.categories.length > 0 ? defaults.categories : stats.categories.map(([category]) => category));
    // Com layout, quem diz o que começa ligado são os nós (defaultVisible), não as categorias do mapa.
    setVisibleEntities(
      layoutFilter
        ? stats.categories.flatMap(([, data]) => Object.keys(data.entities)).filter((id) => layoutFilter.startsVisible(id))
        : [...entities],
    );
    setFiltersFor(filtersKey);
    knownFilters.current = null;
  }, [
    selectedMap,
    filtersKey,
    markers.data,
    markers.isPlaceholderData,
    markerList,
    zoneRules,
    spawnRules.isPending,
    locations.data,
    mapLayouts.isFetched,
    urlFiltered,
    filtersFor,
    stats,
    layoutFilter,
    scopeLocationId,
    scopeCategory,
    scopeOccupant,
  ]);

  // O que surge depois dos filtros de partida (entidade, categoria ou tipo de local de um cadastro
  // novo) já entra visível; senão o que acabou de ser salvo fica escondido pelo filtro.
  useEffect(() => {
    if (!filtersKey || filtersFor !== filtersKey) return;
    const current: KnownFilters = {
      types: new Set(stats.types.map(([type]) => type)),
      locationCategories: new Set(allLocationCategoryKeys(stats)),
      categories: new Set(stats.categories.map(([category]) => category)),
      entities: new Set(stats.categories.flatMap(([, data]) => Object.keys(data.entities))),
    };
    const known = knownFilters.current;
    knownFilters.current = current;
    if (!known) return;
    const added = (key: keyof KnownFilters) => [...current[key]].filter((value) => !known[key].has(value));
    const types = added("types");
    const newLocationCategories = added("locationCategories");
    const newCategories = added("categories");
    const entities = added("entities");
    if (types.length) setVisibleTypes((visible) => [...visible, ...types]);
    if (newLocationCategories.length) setVisibleLocationCategories((visible) => [...visible, ...newLocationCategories]);
    if (newCategories.length) setVisibleCategories((visible) => [...visible, ...newCategories]);
    const shown = layoutFilter ? entities.filter((id) => layoutFilter.startsVisible(id)) : entities;
    if (shown.length) setVisibleEntities((visible) => [...visible, ...shown]);
  }, [filtersKey, filtersFor, stats, layoutFilter]);

  const pushNavigation = useCallback((item: NavigationItem) => setNavigationStack((stack) => [...stack, item]), []);

  const pickables = useRef(new Map<string, Pickable>());
  const reorderFrame = useRef(0);
  /**
   * Menores por cima: o clique esquerdo onde há sobreposição acerta o local mais específico. Roda a
   * cada local que entra no mapa (agrupado num frame), porque o MapContainer só monta as camadas
   * depois de o mapa existir.
   */
  const scheduleReorder = useCallback(() => {
    cancelAnimationFrame(reorderFrame.current);
    reorderFrame.current = requestAnimationFrame(() =>
      [...pickables.current.values()]
        .filter((entry) => entry.areas)
        .sort((a, b) => b.size - a.size)
        .forEach((entry) => (entry.layer as Layer & { bringToFront?: () => void }).bringToFront?.()),
    );
  }, []);
  /** Ref que registra a camada enquanto ela está no mapa. */
  const pickable = useCallback(
    (key: string, entry: Omit<Pickable, "layer">) => (layer: Layer | null) => {
      if (!layer) return;
      pickables.current.set(key, { ...entry, layer });
      if (entry.areas) layer.on("add", scheduleReorder);
      // Local que é um ponto tem o card de resumo; a zona não, porque cobre o mapa e ele ficaria sempre aberto.
      if (entry.kind === "location" && !entry.areas) {
        layer.on("add", () => (layer as LeafletCircleMarker).getElement()?.setAttribute("data-preview", key));
      }
      return () => {
        layer.off("add", scheduleReorder);
        if (pickables.current.get(key)?.layer === layer) pickables.current.delete(key);
      };
    },
    [scheduleReorder],
  );

  const toggleCollected = useCallback(
    (id: string, wasCollected: boolean) => {
      const next = { ...collectedPoints };
      if (wasCollected) delete next[id];
      else next[id] = Date.now();
      setCollectedPoints(next);
    },
    [collectedPoints, setCollectedPoints],
  );

  const resetTime = game.data?.dailyResetTime ?? undefined;
  const resetDay = game.data?.weeklyResetDay ?? undefined;

  const markerElements = useMemo(
    () =>
      markerList.map((marker) => {
        const state = collectedState(marker, collectedPoints[marker.extId], now, resetTime, resetDay);
        if (hideCollected && state.collected) return null;
        if (!urlFiltered) {
          if (!visibleTypes.includes(SPAWN_TYPE)) return null;
          const anyVisible = marker.occupants.some(
            (occupant) => visibleEntities.includes(occupant.extId) && (layoutFilter !== null || visibleCategories.includes(occupantCategory(occupant))),
          );
          if (marker.occupants.length > 0 && !anyVisible) return null;
        }

        const shown = marker.occupants.find((occupant) => visibleEntities.includes(occupant.extId)) ?? marker.occupants[0];
        const iconId = marker.iconMediaId ?? shown?.iconMediaId ?? null;
        const style: MarkerStyle = {
          background: "background: white;",
          inner: "white",
          border: 0,
          image: state.collected ? "opacity: 0.4; filter: grayscale(100%);" : "",
        };
        if (state.collected && state.percent !== null) {
          style.background = `background: conic-gradient(#4caf50 ${state.percent}%, #e0e0e0 ${state.percent}%);`;
          style.border = 6;
        }
        let size = MARKER_SIZE;
        if (!iconId) {
          size = 14;
          style.inner = "#2196f3";
          style.image = "display: none;";
          if (style.border === 0) {
            style.background = "background: #ffffff; box-shadow: 0 1px 4px rgba(0,0,0,0.4);";
            style.border = 3;
          }
        }

        const [x, y] = parseWKTPoint(marker.position);
        return (
          <StableMarker
            key={marker.extId}
            position={toLatLng(x, y)}
            size={size}
            className="custom-entity-icon"
            interactive={!activeTool}
            layerRef={pickable(`spawn:${marker.extId}`, {
              label: marker.name ?? (marker.occupants.map((occupant) => occupant.name ?? occupant.extId).join(", ") || marker.extId),
              secondary: typeLabel(SPAWN_TYPE),
              kind: "spawn_point",
              iconMediaId: iconId,
              size: 0,
              radius: size / 2 + 4,
            })}
            iconHtml={withPreview(markerIconHtml(iconId ? mediaUrl(iconId) : null, style, size, "custom-entity-icon"), marker.occupants, "neste ponto", marker.name)}
          >
            <Popup>
              <MapSpawnPopup
                gameId={gameId}
                marker={marker}
                isCollected={state.collected}
                onToggleCollected={() => toggleCollected(marker.extId, state.collected)}
                onExpand={(type, id) => pushNavigation({ type, id })}
                onEdit={canEdit ? () => setEditing({ kind: "spawn", extId: marker.extId }) : undefined}
              />
            </Popup>
          </StableMarker>
        );
      }),
    [
      markerList,
      collectedPoints,
      now,
      resetTime,
      resetDay,
      hideCollected,
      urlFiltered,
      visibleTypes,
      visibleEntities,
      visibleCategories,
      layoutFilter,
      toLatLng,
      activeTool,
      gameId,
      toggleCollected,
      pushNavigation,
      pickable,
    ],
  );

  const primaryCategories = useMemo(
    () => new Set((categories.data?.content ?? []).filter((category) => category.primary).map((category) => category.extId)),
    [categories.data],
  );
  // Grupo de um ocupante nas bolinhas e no popup das zonas: o nó do layout, ou a categoria principal sem layout.
  const groupKeyOf = useCallback(
    (occupant: MapMarker["occupants"][number]) =>
      layoutFilter ? (layoutFilter.nodeOf.get(occupant.extId) ?? null) : primaryCategory(occupant, primaryCategories),
    [layoutFilter, primaryCategories],
  );
  // Com layout, os grupos do popup da zona seguem a ordem da árvore.
  const groupRank = useMemo(() => {
    if (!layoutFilter) return undefined;
    const order = new Map(flattenNodes(layoutFilter.filter.nodes).map((node, index) => [node.id, index]));
    return (key: string) => order.get(key) ?? Number.MAX_SAFE_INTEGER;
  }, [layoutFilter]);
  const groupLabel = useCallback(
    (key: string) => (layoutFilter ? layoutFilter.nodeById.get(key)?.label : categoryNames.get(key)) ?? key,
    [layoutFilter, categoryNames],
  );

  // Clicar numa zona abre no painel da direita o que há nela (pilha nova: a zona é o começo da navegação).
  const openZone = useCallback((extId: string) => setNavigationStack([{ type: "location", id: extId }]), []);
  const renderZone = useCallback(
    (extId: string) => {
      const location = locationList.find((each) => each.extId === extId);
      if (!location) return null;
      return (
        <ZoneContentsPanel
          location={location}
          markers={markerList}
          rules={zoneRules}
          locations={locationList}
          groupKeyOf={groupKeyOf}
          groupLabel={groupLabel}
          groupRank={groupRank}
          onExpand={(kind, id) => pushNavigation({ type: kind, id })}
          onEdit={canEdit ? () => setEditing({ kind: "location", extId }) : undefined}
        />
      );
    },
    [locationList, markerList, zoneRules, groupKeyOf, groupLabel, groupRank, pushNavigation, canEdit],
  );

  // Selecionado: o local do painel aberto (mesmo depois de seguir dele para uma entidade) ou, no mapa que mostra
  // um item ou entidade numa localização, ela.
  const selectedLocationId =
    navigationStack.filter((item) => item.type === "location").at(-1)?.id ?? (embedded?.focus ? embedded.locationId : undefined);
  const locationElements = useMemo(
    () =>
      (urlFiltered ? EMPTY_LOCATIONS : locationList).map((location) => {
        const type = locationTypeOf(location);
        if (!location.area) return null;
        // Tipo com categorias filtra pelas categorias do local; sem categorias, só pelo tipo.
        const visible = stats.locationCategories[type]
          ? locationFilterKeys(location).some((key) => visibleLocationCategories.includes(key))
          : visibleTypes.includes(type);
        if (!visible) return null;
        const name = location.name ?? location.extId;
        const labeled = LABELED_LOCATION_TYPES.has(type);
        const color = locationColor(type, location.extId, theme.palette.primary.main);
        // O selecionado é desenhado por cima, em azul; o daqui fica invisível, mas segue recebendo o clique.
        const selected = location.extId === selectedLocationId;
        // Toda zona abre o popup com o que há nela; só a ferramenta de desenho ativa desliga o clique.
        const interactive = !activeTool;
        const entry = { label: name, secondary: typeLabel(type), kind: "location" as const, iconMediaId: null };
        const content = (
          <>
            {labeled && (
              <Tooltip permanent direction="center" className="location-label" pane="locationLabels">
                {name}
              </Tooltip>
            )}
          </>
        );

        if (location.area.trim().toUpperCase().startsWith("POINT")) {
          const [x, y] = parseWKTPoint(location.area);
          // Ponto de interesse é um lugar com nome: no mapa, o nome é o marcador, e clicar nele abre o painel.
          if (type === "poi") {
            return (
              <CircleMarker
                key={location.extId}
                center={toLatLng(x, y)}
                radius={6}
                pathOptions={{ stroke: false, fillOpacity: 0 }}
                interactive={interactive}
                eventHandlers={interactive ? { click: () => openZone(location.extId) } : undefined}
                ref={interactive ? pickable(`location:${location.extId}`, { ...entry, size: 0, radius: 16 }) : undefined}
              >
                <Tooltip
                  key={selected ? "selected" : "normal"}
                  permanent
                  interactive={interactive}
                  direction="center"
                  className={`location-label place-label${selected ? " place-label-selected" : ""}`}
                  pane="locationLabels"
                >
                  <span {...previewAttributes({ kind: "location", extId: location.extId })}>{name}</span>
                </Tooltip>
              </CircleMarker>
            );
          }
          return (
            <CircleMarker
              key={location.extId}
              center={toLatLng(x, y)}
              radius={6}
              pathOptions={{ color, fillColor: color, opacity: selected ? 0 : 1, fillOpacity: selected ? 0 : 0.6, weight: 2 }}
              interactive={interactive}
              eventHandlers={interactive ? { click: () => openZone(location.extId) } : undefined}
              ref={interactive ? pickable(`location:${location.extId}`, { ...entry, size: 0, radius: 10 }) : undefined}
            >
              {content}
            </CircleMarker>
          );
        }
        const areas = parseWKTAreas(location.area);
        const positions = areas.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => toLatLng(x, y))));
        if (positions.length === 0) return null;
        return (
          <Polygon
            key={location.extId}
            positions={positions}
            pathOptions={{ color, opacity: selected ? 0 : 1, fillOpacity: selected ? 0 : 0.1, weight: 2 }}
            interactive={interactive}
            eventHandlers={interactive ? { click: () => openZone(location.extId) } : undefined}
            ref={interactive ? pickable(`location:${location.extId}`, { ...entry, areas, size: areasSize(areas), radius: 0 }) : undefined}
          >
            {content}
          </Polygon>
        );
      }),
    [
      urlFiltered,
      locationList,
      visibleTypes,
      visibleLocationCategories,
      stats,
      toLatLng,
      activeTool,
      theme,
      canEdit,
      pickable,
      openZone,
      selectedLocationId,
    ],
  );

  const selectedLocation = selectedLocationId ? locationList.find((location) => location.extId === selectedLocationId) : undefined;
  const selectedElement = useMemo(() => {
    if (!selectedLocation?.area) return null;
    // A classe vai direto na forma: em pathOptions ela só chegaria depois de o Leaflet já ter criado o desenho.
    const className = "location-selected";
    const style = { color: SELECTED_COLOR, fillColor: SELECTED_COLOR, weight: 3 };
    if (selectedLocation.area.trim().toUpperCase().startsWith("POINT")) {
      // O ponto de interesse é só o nome: quem pisca é ele.
      if (locationTypeOf(selectedLocation) === "poi") return null;
      const [x, y] = parseWKTPoint(selectedLocation.area);
      return (
        <CircleMarker key={selectedLocation.extId} center={toLatLng(x, y)} radius={8} interactive={false} className={className} pathOptions={{ ...style, fillOpacity: 0.7 }} />
      );
    }
    const positions = parseWKTAreas(selectedLocation.area).map((polygon) => polygon.map((ring) => ring.map(([x, y]) => toLatLng(x, y))));
    if (positions.length === 0) return null;
    return <Polygon key={selectedLocation.extId} positions={positions} interactive={false} className={className} pathOptions={{ ...style, fillOpacity: 0.3 }} />;
  }, [selectedLocation, toLatLng]);

  const categoryIcons = useMemo(
    () => new Map((categories.data?.content ?? []).map((category) => [category.extId, currentMedia(category.media, "icon") ?? null])),
    [categories.data],
  );
  // Nomes de clima, isca e categoria nos chips de condição do popup da zona.
  const zoneReferences = useMemo(
    () =>
      new ReferenceIndex([
        ...(events.data?.content ?? []).map((event) => ({ kind: "event", extId: event.extId, resolvedKind: "event", name: event.name, iconMediaId: null })),
        ...(categories.data?.content ?? []).map((category) => ({ kind: "category", extId: category.extId, resolvedKind: "category", name: category.name, iconMediaId: null })),
      ]),
    [events.data, categories.data],
  );
  // Clima para esmaecer no popup: o ligado no painel; nenhum ligado é tempo aberto ("sunny", se o mapa tem).
  const zoneWeather = useMemo(() => {
    const mapWeathers = selectedMap?.weathers ?? [];
    const active = activeEventIds.find((id) => mapWeathers.includes(id));
    if (active) return active;
    return mapWeathers.includes("sunny") ? "sunny" : null;
  }, [selectedMap, activeEventIds]);
  // O mesmo filtro dos marcadores com posição, ocupante a ocupante: o grupo da zona só junta o que está ligado.
  const zoneOccupantVisible = useMemo(() => {
    if (urlFiltered) return () => true;
    if (!visibleTypes.includes(SPAWN_TYPE)) return () => false;
    const entities = new Set(visibleEntities);
    const categories = new Set(visibleCategories);
    return (occupant: MapMarker["occupants"][number]) =>
      entities.has(occupant.extId) && (layoutFilter !== null || categories.has(occupantCategory(occupant)));
  }, [urlFiltered, visibleTypes, visibleEntities, visibleCategories, layoutFilter]);
  // Climas ligados no painel. Com algum ligado, a regra de zona que pede outro clima sai do mapa (a de
  // ponto fixo já some pelo evento); sem nenhum, nada é escondido por clima, só esmaecido no popup.
  const activeWeathers = useMemo(() => {
    const weatherIds = new Set(
      (events.data?.content ?? [])
        .filter((event) => (selectedMap?.weathers.length ? selectedMap.weathers.includes(event.extId) : event.eventType === "clima"))
        .map((event) => event.extId),
    );
    return activeEventIds.filter((id) => weatherIds.has(id));
  }, [events.data, selectedMap, activeEventIds]);
  // O painel de horário só aparece quando alguma regra de zona depende do período.
  const hasTimeRules = useMemo(
    () => zoneRules.some((spawnRule) => (spawnRule.conditions ?? []).some((condition) => condition.type === "time_of_day")),
    [zoneRules],
  );
  // Clima e horário juntos: a regra fica se casa (ou não se sabe) com alguma combinação dos ligados; painel
  // sem nada ligado não decide aquele tipo.
  const conditionZoneRules = useMemo(() => {
    if (urlFiltered || (activeWeathers.length === 0 && activeTimes.length === 0)) return zoneRules;
    const weathers: (string | null)[] = activeWeathers.length > 0 ? activeWeathers : [null];
    const times: (TimeOfDay | null)[] = activeTimes.length > 0 ? activeTimes : [null];
    return zoneRules.filter((spawnRule) => {
      const conditions = (spawnRule.conditions ?? []).filter((condition) => condition.type === "weather" || condition.type === "time_of_day");
      if (conditions.length === 0) return true;
      return weathers.some((weather) => times.some((timeOfDay) => matchesConditions({ weather, timeOfDay }, conditions) !== "fail"));
    });
  }, [zoneRules, activeWeathers, activeTimes, urlFiltered]);
  const occupiedZones = useMemo(
    () => zoneMarkers(conditionZoneRules, locationList, groupKeyOf, zoneOccupantVisible),
    [conditionZoneRules, locationList, groupKeyOf, zoneOccupantVisible],
  );
  // Um período só ligado já vem escolhido no popup da zona.
  const zoneTimeOfDay = activeTimes.length === 1 ? activeTimes[0] : null;

  const zoneElements = useMemo(
    () =>
      occupiedZones.flatMap((zone) => {
        const zoneName = zone.location.name ?? zone.location.extId;
        const groups = zone.groups;
        const offsets = clusterOffsets(groups.length, ZONE_MARKER_SIZE);
        const [x, y] = zone.anchor;
        const elements: React.ReactNode[] = [];
        // Com ?item=, a camada de locais some: a zona onde o item nasce volta destacada.
        if (urlFiltered) {
          const areas = parseWKTAreas(zone.location.area);
          const positions = areas.map((polygon) => polygon.map((ring) => ring.map(([px, py]) => toLatLng(px, py))));
          if (positions.length > 0) {
            elements.push(
              <Polygon
                key={`zone-area:${zone.location.extId}`}
                positions={positions}
                pathOptions={{ color: theme.palette.secondary.main, fillOpacity: 0.25, weight: 2 }}
                interactive={false}
              />,
            );
          }
        }
        groups.forEach((group, index) => {
          const first = group.occupants[0].occupant;
          const groupNode = group.category && layoutFilter ? layoutFilter.nodeById.get(group.category) : undefined;
          const iconId =
            (group.category ? (layoutFilter ? groupNode?.iconMediaId : categoryIcons.get(group.category)) : null) ?? first.iconMediaId;
          const style: MarkerStyle = { background: "background: white;", inner: "white", border: 0, image: "" };
          let html = markerIconHtml(iconId ? mediaUrl(iconId) : null, style, ZONE_MARKER_SIZE, "custom-entity-icon");
          if (!iconId) {
            html = markerIconHtml(null, { ...style, inner: "#0288d1", image: "display: none;", border: 6 }, ZONE_MARKER_SIZE, "custom-entity-icon");
          }
          if (group.occupants.length > 1) {
            html = `<div style="position: relative;">${html}<span style="position: absolute; right: -6px; top: -6px; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; background: #0288d1; color: white; font: 700 11px/18px sans-serif; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.4);">${group.occupants.length}</span></div>`;
          }
          elements.push(
            <StableMarker
              key={`zone:${zone.location.extId}:${group.key}`}
              position={toLatLng(x, y)}
              offset={offsets[index]}
              size={ZONE_MARKER_SIZE}
              className="custom-entity-icon"
              interactive={!activeTool}
              iconHtml={withPreview(html, group.occupants.map((entry) => entry.occupant), `em ${zoneName}`)}
            >
              <Popup>
                <ZoneOccupantPopup
                  zoneName={zoneName}
                  group={group}
                  categoryName={group.category ? (layoutFilter ? groupNode?.label : categoryNames.get(group.category)) ?? null : null}
                  weather={zoneWeather}
                  timeOfDay={zoneTimeOfDay}
                  references={zoneReferences}
                  onExpand={(type, id) => pushNavigation({ type, id })}
                />
              </Popup>
            </StableMarker>,
          );
        });
        return elements;
      }),
    [
      occupiedZones,
      urlFiltered,
      toLatLng,
      theme,
      categoryIcons,
      activeTool,
      categoryNames,
      zoneWeather,
      zoneTimeOfDay,
      zoneReferences,
      pushNavigation,
      layoutFilter,
    ],
  );

  const mapName = useCallback((mapId: string) => mapList?.find((map) => map.extId === mapId)?.name ?? mapId, [mapList]);

  /** Segue o atalho até a ponta pedida: troca de mapa quando ela é de outro, e o mapa chega perto dela. */
  const followShortcut = useCallback(
    (shortcut: ShortcutDocument, end: ShortcutEndName) => {
      const target = shortcut[end];
      const [x, y] = parseWKTPoint(target.position);
      setFocus({ mapId: target.map, x, y, at: Date.now() });
      if (target.map !== selectedMapId) navigate(`/game/${gameId}/map/${encodeURIComponent(target.map)}/map`);
    },
    [selectedMapId, gameId, navigate],
  );

  // O destaque do ponto de chegada some depois de um tempo.
  useEffect(() => {
    if (!focus) return;
    const timeout = setTimeout(() => setFocus(null), 5000);
    return () => clearTimeout(timeout);
  }, [focus]);

  /**
   * As pontas dos atalhos que estão neste mapa. A origem (e qualquer ponta de um atalho de ida e volta) é por
   * onde se entra; o destino de um atalho só de ida é só chegada. Com as duas pontas aqui, uma linha as liga.
   */
  const shortcutElements = useMemo(() => {
    if (urlFiltered || !selectedMapId || !visibleTypes.includes(SHORTCUT_TYPE)) return null;
    return shortcutList.map((shortcut) => {
      const name = shortcutName(shortcut.name, mapName(shortcut.destination.map));
      const iconId = currentMedia(shortcut.media, "icon");
      const ends = (["origin", "destination"] as const).filter((end) => shortcut[end].map === selectedMapId);
      const positions = ends.map((end) => {
        const [x, y] = parseWKTPoint(shortcut[end].position);
        return toLatLng(x, y);
      });
      return (
        <React.Fragment key={shortcut.extId}>
          {ends.length === 2 && (
            <Polyline
              positions={positions}
              interactive={false}
              pathOptions={{ color: SHORTCUT_COLOR, weight: 2, opacity: 0.8, dashArray: "6, 6" }}
            />
          )}
          {ends.map((end, index) => {
            const arrival = end === "destination" && !shortcut.bidirectional;
            const path = shortcut.bidirectional ? SHORTCUT_PATHS.both : arrival ? SHORTCUT_PATHS.arrival : SHORTCUT_PATHS.departure;
            return (
              <StableMarker
                key={end}
                position={positions[index]}
                size={SHORTCUT_SIZE}
                className="shortcut-icon"
                interactive={!activeTool}
                layerRef={pickable(`shortcut:${shortcut.extId}:${end}`, {
                  label: name,
                  secondary: arrival ? "Chegada de atalho" : "Atalho",
                  kind: "shortcut",
                  iconMediaId: iconId,
                  size: 0,
                  radius: SHORTCUT_SIZE / 2 + 4,
                })}
                iconHtml={shortcutIconHtml(path, arrival ? ARRIVAL_COLOR : SHORTCUT_COLOR, iconId ? mediaUrl(iconId) : null)}
              >
                <Popup>
                  <ShortcutPopup
                    shortcut={shortcut}
                    end={end}
                    references={shortcutReferences}
                    mapName={mapName}
                    onGo={(target) => followShortcut(shortcut, target)}
                    onEdit={canEdit ? () => setShortcutForm({ editId: shortcut.extId }) : undefined}
                  />
                </Popup>
              </StableMarker>
            );
          })}
        </React.Fragment>
      );
    });
  }, [
    urlFiltered,
    selectedMapId,
    visibleTypes,
    shortcutList,
    shortcutReferences,
    mapName,
    toLatLng,
    activeTool,
    pickable,
    followShortcut,
    canEdit,
  ]);

  if (maps.isPending) return <Loading text="Carregando mapa..." />;
  if (maps.isError) {
    return (
      <Stack sx={{ p: 4 }}>
        <Typography color="error">{maps.error.message}</Typography>
      </Stack>
    );
  }
  if (maps.data.content.length === 0) {
    return (
      <Stack sx={{ p: 4 }}>
        <Typography>Nenhum mapa cadastrado para este jogo.</Typography>
      </Stack>
    );
  }
  if (!urlMapId) return <Loading text="Abrindo mapa..." />;
  if (!selectedMap) {
    return (
      <Stack sx={{ p: 4 }}>
        <Typography>Mapa não encontrado.</Typography>
      </Stack>
    );
  }

  const mapPath = (mapId: string, view: string) => `/game/${gameId}/map/${encodeURIComponent(mapId)}/${view}`;
  const setViewMode = (mode: string) => navigate(mapPath(selectedMap.extId, mode));
  const selectMap = (mapId: string) => navigate(mapPath(mapId, viewMode));

  // Onde o mapa abre: na posição do link; sem ela e sem filtro, onde estava da última vez; senão, no meio.
  const urlPosition = embedded ? null : readPosition(searchParams);
  const startPosition = urlPosition ?? (embedded || urlFiltered || filterLocationId ? null : lastPosition(gameId, selectedMap.extId));
  const center: [number, number] = startPosition
    ? toLatLng(startPosition.x, startPosition.y)
    : [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2];
  const imageBounds = (previewBounds ?? bounds) as LatLngBoundsExpression;
  const singleImageUrl = mapImageUrl(selectedMap);
  const displayCoords: [number, number] = rotate ? rotateLatLng(cursorCoords, bounds, -rotate) : cursorCoords;

  const weathers = (events.data?.content ?? []).filter((event) =>
    selectedMap.weathers.length > 0 ? selectedMap.weathers.includes(event.extId) : event.eventType === "clima",
  );
  const activeWeatherIds = activeEventIds.filter((id) => weathers.some((weather) => weather.extId === id));

  /** Posição desenhada de volta para coordenadas de jogo (x, y). */
  const toGame = (latlng: [number, number]): [number, number] => {
    const [y, x] = rotate ? rotateLatLng(latlng, bounds, -rotate) : latlng;
    return [x, y];
  };
  const cursorGame = toGame(cursorCoords);
  const cursorZone = zones.find((zone) => areasContain(zone.areas, cursorGame));

  const finishDrawing = (geometry: DrawnGeometry) => {
    setDrawn(geometry);
    // Redesenho: volta para a edição do registro, agora com a geometria nova.
    if (redrawFor) {
      setEditing(redrawFor);
      setRedrawFor(null);
    }
    setActiveTool(null);
    setCurrentPoints([]);
  };

  /** Fecha o polígono do que já foi clicado; precisa de três vértices. */
  const finishPolygon = () => {
    if (currentPoints.length < 3) return;
    finishDrawing({ wkt: formatWKTPolygon(currentPoints.map(toGame)), isPoint: false, vertices: currentPoints.length });
  };

  const handleMapClick = (latlng: [number, number]) => {
    if (activeTool === "polygon") setCurrentPoints((previous) => [...previous, latlng]);
    else if (activeTool === "point" && shortcutPick) {
      // Ponta de atalho: o ponto volta para o formulário, que reaparece.
      shortcutPick.apply(formatWKTPoint(toGame(latlng)));
      cancelShortcutPick();
    } else if (activeTool === "point") finishDrawing({ wkt: formatWKTPoint(toGame(latlng)), isPoint: true, vertices: 1 });
  };

  function cancelShortcutPick() {
    setShortcutPick(null);
    setActiveTool(null);
    setCurrentPoints([]);
  }

  /** Esconde o formulário do atalho e espera o clique no mapa da ponta, abrindo esse mapa quando é outro. */
  const pickShortcutPoint = (end: ShortcutEndName, mapId: string, apply: (wkt: string) => void) => {
    setShortcutPick({ apply });
    setActiveTool("point");
    setCurrentPoints([]);
    if (mapId !== selectedMap.extId || viewMode !== "map") navigate(mapPath(mapId, "map"));
    setSnackbar(`Clique no mapa para marcar ${end === "origin" ? "a origem" : "o destino"} do atalho. Esc desiste.`);
  };

  const copyCoordinates = async (latlng: [number, number]) => {
    const text = toGame(latlng).map((value) => value.toFixed(1)).join(", ");
    try {
      await navigator.clipboard.writeText(text);
      setSnackbar(`Coordenada copiada: ${text}`);
    } catch {
      setSnackbar("Não foi possível copiar a coordenada.");
    }
  };

  const clearUrlFilter = (...params: string[]) => {
    const next = new URLSearchParams(searchParams);
    params.forEach((param) => next.delete(param));
    setSearchParams(next);
  };

  return (
    <Box sx={{ width: "100%", height: "100%", backgroundColor: "#0b0b0b", position: "relative", overflow: "hidden" }}>
      <Box
        sx={{
          flexGrow: 1,
          position: "relative",
          height: "100%",
          "& .leaflet-top": { top: "39px", transition: "top 0.3s ease-in-out" },
          // Desenhando, marcadores e áreas não recebem clique: ele vai para o mapa e vira vértice ou ponto.
          // O `interactive` das camadas só vale quando elas são criadas, por isso é CSS.
          ...(activeTool && { "& .leaflet-container .leaflet-interactive": { pointerEvents: "none !important" } }),
        }}
      >
        {viewMode === "map" ? (
          <>
            {!embedded && availableViews.length > 1 && (
              <Box
                sx={{
                  position: "absolute",
                  top: 12,
                  left: "50%",
                  transform: "translateX(-50%)",
                  zIndex: 1100,
                  bgcolor: "designTokens.colors.glassBg",
                  backdropFilter: "blur(12px)",
                  borderRadius: 2,
                  p: 0.5,
                  border: 1,
                  borderColor: "divider",
                }}
              >
                <ToggleButtonGroup value={viewMode} exclusive onChange={(_, value) => value && setViewMode(value)} size="small">
                  {availableViews.includes("map") && (
                    <ToggleButton value="map" sx={{ px: 2 }}>
                      <MapIcon sx={{ mr: 1, fontSize: 18 }} /> MAPA
                    </ToggleButton>
                  )}
                  {availableViews.includes("dashboard") && (
                    <ToggleButton value="dashboard" sx={{ px: 2 }}>
                      <DashboardIcon sx={{ mr: 1, fontSize: 18 }} /> DASHBOARD
                    </ToggleButton>
                  )}
                </ToggleButtonGroup>
              </Box>
            )}
            <MapContainer
              key={`${gameId}-${selectedMap.extId}`}
              crs={crs}
              bounds={bounds as LatLngBoundsExpression}
              center={center}
              zoom={startPosition?.zoom ?? selectedMap.minZoom ?? 0}
              maxZoom={selectedMap.maxZoom ?? undefined}
              // Desenhando, o duplo clique fecha a zona em vez de dar zoom.
              doubleClickZoom={activeTool === null}
              style={{ height: "100%", width: "100%", cursor: activeTool ? "crosshair" : "grab" }}
            >
              <Pane name="locationLabels" style={{ zIndex: 500 }} />
              <CursorTracker onMouseMove={setCursorCoords} onZoom={setZoom} />
              {scopeLocationId && !urlPosition && <FitTo key={scopeLocationId} latlngs={fitLatLngs} />}
              {!embedded && <PositionInUrl toLatLng={toLatLng} toGame={toGame} />}
              <MapEventsHandler
                onClick={handleMapClick}
                onDoubleClick={finishPolygon}
                onContextMenu={(event, map) => {
                  if (activeTool) return;
                  const latlng: [number, number] = [event.latlng.lat, event.latlng.lng];
                  const game = toGame(latlng);
                  const picks = [...pickables.current.values()]
                    .filter((entry) =>
                      entry.areas
                        ? areasContain(entry.areas, game)
                        : map.latLngToContainerPoint((entry.layer as LeafletMarker).getLatLng()).distanceTo(event.containerPoint) <=
                          entry.radius,
                    )
                    .sort((a, b) => a.size - b.size);
                  setContextMenu({ latlng, screen: { left: event.originalEvent.clientX, top: event.originalEvent.clientY }, picks });
                }}
              />
              {shortcutPick && <DrawKeyboard onFinish={() => undefined} onCancel={cancelShortcutPick} />}
              {activeTool === "polygon" && (
                <DrawKeyboard
                  onFinish={finishPolygon}
                  onCancel={() => {
                    setActiveTool(null);
                    setCurrentPoints([]);
                  }}
                />
              )}
              {activeTool && (
                <CircleMarker
                  center={cursorCoords}
                  radius={activeTool === "point" ? 6 : 4}
                  pathOptions={{
                    color: "white",
                    fillColor: activeTool === "point" ? theme.palette.success.main : theme.palette.primary.main,
                    fillOpacity: 1,
                    weight: 2,
                  }}
                  interactive={false}
                />
              )}
              {activeTool === "polygon" && currentPoints.length > 0 && (
                <>
                  <Polygon
                    positions={currentPoints}
                    pathOptions={{
                      color: theme.palette.primary.main,
                      fillColor: theme.palette.primary.main,
                      fillOpacity: 0.1,
                      weight: 2,
                      dashArray: "5, 5",
                    }}
                  />
                  <Polyline
                    positions={[currentPoints[currentPoints.length - 1], cursorCoords]}
                    pathOptions={{ color: theme.palette.primary.main, weight: 2, dashArray: "5, 5", opacity: 0.8 }}
                    interactive={false}
                  />
                </>
              )}

              {selectedMap.mapType === "layered" &&
                selectedMap.urlPattern &&
                Array.from({ length: selectedMap.layers ?? 1 }, (_, layer) => layer).map((layer) => (
                  <ImageOverlay
                    key={layer}
                    zIndex={layer}
                    url={getPublicUrl(selectedMap.urlPattern!.replace("{layer}", String(layer)))}
                    bounds={imageBounds}
                  />
                ))}
              {selectedMap.mapType === "single" && singleImageUrl && <ImageOverlay url={singleImageUrl} bounds={imageBounds} />}
              {/* Mundo procedural não tem imagem: o fundo é o mar, e os biomas são a terra por cima. */}
              {selectedMap.mapType === "procedural" && (
                <Rectangle
                  bounds={imageBounds}
                  interactive={false}
                  pathOptions={{ color: OCEAN, fillColor: OCEAN, fillOpacity: 1, weight: 0 }}
                />
              )}
              {selectedMap.mapType === "tile" && (selectedMap.urlPattern ?? selectedMap.imageUrl) && (
                <TileLayer
                  url={getPublicUrl(selectedMap.urlPattern ?? selectedMap.imageUrl)}
                  minZoom={selectedMap.minZoom ?? undefined}
                  maxZoom={selectedMap.maxZoom ?? undefined}
                  minNativeZoom={selectedMap.tiles?.minZoom ?? 4}
                  maxNativeZoom={selectedMap.tiles?.maxZoom ?? 4}
                  noWrap={true}
                />
              )}

              {locationElements}
              {selectedElement}
              <PlaceLabelFit labels={locationElements} />
              {markerElements}
              {zoneElements}
              {shortcutElements}
              {focus && focus.mapId === selectedMap.extId && (
                <>
                  <FocusOn latlng={toLatLng(focus.x, focus.y)} at={focus.at} />
                  <CircleMarker
                    center={toLatLng(focus.x, focus.y)}
                    radius={20}
                    interactive={false}
                    pathOptions={{ color: theme.palette.warning.main, weight: 3, fillOpacity: 0.15 }}
                  />
                </>
              )}
            </MapContainer>
            <MapFilterDrawer
              stats={stats}
              categoryNames={categoryNames}
              visibleTypes={visibleTypes}
              setVisibleTypes={setVisibleTypes}
              visibleLocationCategories={visibleLocationCategories}
              setVisibleLocationCategories={setVisibleLocationCategories}
              visibleCategories={visibleCategories}
              setVisibleCategories={setVisibleCategories}
              visibleEntities={visibleEntities}
              setVisibleEntities={setVisibleEntities}
              hideCollected={hideCollected}
              setHideCollected={setHideCollected}
              layoutTree={
                layoutFilter && !urlFiltered ? (
                  <MapLayoutTree
                    layout={layoutFilter.filter}
                    visibleEntities={visibleEntities}
                    setVisibleEntities={(entities) => {
                      setVisibleEntities(entities);
                      // Ocupante ligado com os pontos desligados não apareceria.
                      if (entities.length > visibleEntities.length && !visibleTypes.includes(SPAWN_TYPE)) setVisibleTypes([...visibleTypes, SPAWN_TYPE]);
                    }}
                  />
                ) : undefined
              }
            />
          </>
        ) : (
          <MapDashboard
            gameId={gameId}
            map={selectedMap}
            markers={markerList}
            rules={zoneRules}
            locations={locationList}
            loadingLocations={locations.isPending}
            loadingOccupants={markers.isPending || spawnRules.isPending}
            error={locations.error ?? markers.error ?? spawnRules.error}
            truncated={Boolean(markers.data?.truncated || spawnRules.data?.truncated)}
            locationId={searchParams.get("location")}
            categoryNames={categoryNames}
            availableViews={availableViews}
            onSwitchToMap={() => setViewMode("map")}
            focus={
              filterEntityId
                ? {
                    param: "entity",
                    value: filterEntityId,
                    name: filterEntity.data?.name ?? null,
                    to: contentRoute(gameId, "entity", filterEntityId)!,
                    onClear: () => clearUrlFilter("entity"),
                  }
                : filterItemId
                  ? {
                      param: "item",
                      value: filterItemId,
                      name: filterItem.data?.name ?? null,
                      to: contentRoute(gameId, "item", filterItemId)!,
                      onClear: () => clearUrlFilter("item"),
                    }
                  : undefined
            }
          />
        )}

        {viewMode === "map" && (
          <Stack
            spacing={1}
            sx={{ position: "absolute", bottom: isMobile ? 6 : 12, left: isMobile ? 6 : 12, right: isMobile ? 6 : undefined, zIndex: 1000 }}
          >
            {filterItemId && (
              <FilterBanner
                label="VISUALIZANDO ITEM"
                document={filterItem.data}
                to={contentRoute(gameId, "item", filterItemId)!}
                onClear={() => clearUrlFilter("item")}
              />
            )}
            {filterEntityId && (
              <FilterBanner
                label="VISUALIZANDO ENTIDADE"
                document={filterEntity.data}
                to={contentRoute(gameId, "entity", filterEntityId)!}
                onClear={() => clearUrlFilter("entity")}
              />
            )}
            {filterLocationId && (
              <FilterBanner
                label="VISUALIZANDO LOCAL"
                document={locationList.find((location) => location.extId === filterLocationId)}
                to={contentRoute(gameId, "location", filterLocationId)!}
                onClear={() => clearUrlFilter("location", "category", "occupant")}
              />
            )}
            {markers.data?.truncated && (
              <Alert severity="warning" variant="filled" sx={{ py: 0 }}>
                Mostrando {markers.data.content.length} de {markers.data.total} pontos.
              </Alert>
            )}
            {!embedded && (
              <MapInfoOverlay
                gameName={game.data?.name ?? ""}
                coords={displayCoords}
                zoom={zoom}
                region={cursorZone?.name}
                maps={maps.data.content}
                selectedMapId={selectedMap.extId}
                onSelectMap={selectMap}
              />
            )}
          </Stack>
        )}
      </Box>

      {navigationStack.length > 0 && (
        <InfoDrawer
          stack={navigationStack}
          onSelectMap={selectMap}
          onPush={pushNavigation}
          onPop={() => setNavigationStack((stack) => stack.slice(0, -1))}
          onClose={() => setNavigationStack([])}
          renderLocation={renderZone}
        />
      )}

      {viewMode === "map" && (
        <Box sx={{ position: "absolute", top: 12, right: 12, zIndex: 1100, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 1 }}>
          <MapWeatherPanel
            availableWeathers={weathers}
            activeWeatherIds={activeWeatherIds}
            onToggleWeather={toggleEvent}
            onClearWeathers={() => activeWeatherIds.forEach((id) => toggleEvent(id))}
          />
          {hasTimeRules && (
            <MapTimeOfDayPanel
              activeTimes={activeTimes}
              onToggleTime={(time) =>
                setActiveTimes((times) => (times.includes(time) ? times.filter((each) => each !== time) : [...times, time]))
              }
              onClearTimes={() => setActiveTimes([])}
            />
          )}

          <Box sx={{ position: "relative" }}>
            {isBoundBoxEditorOpen && (
              <BoundBoxEditorPanel
                selectedMap={selectedMap}
                open={isBoundBoxEditorOpen}
                onClose={() => setIsBoundBoxEditorOpen(false)}
                onApply={(applied) => setPreviewBounds(applied)}
                appliedBounds={previewBounds}
              />
            )}
            <MapToolbox
              activeTool={activeTool}
              hasPoints={currentPoints.length > 0}
              canDraw={canEdit}
              onSelectTool={(tool) => {
                // Outra ferramenta no meio da marcação de um atalho desiste dela.
                if (shortcutPick && tool !== "point") setShortcutPick(null);
                setActiveTool(tool);
              }}
              onConfirm={finishPolygon}
              onClear={() => setCurrentPoints([])}
              onCancel={cancelShortcutPick}
              isBoundBoxEditorOpen={isBoundBoxEditorOpen}
              onToggleBoundBoxEditor={() => setIsBoundBoxEditorOpen((open) => !open)}
              onEditMap={isAdmin ? () => setIsEditingMap(true) : undefined}
            />
          </Box>
        </Box>
      )}

      <Menu
        open={contextMenu !== null}
        onClose={() => setContextMenu(null)}
        anchorReference="anchorPosition"
        anchorPosition={contextMenu?.screen}
        onContextMenu={(event) => {
          event.preventDefault();
          setContextMenu(null);
        }}
      >
        {contextMenu?.picks.map((entry, index) => (
          <MenuItem
            key={index}
            onClick={() => {
              entry.layer.openPopup(entry.areas ? contextMenu.latlng : undefined);
              setContextMenu(null);
            }}
          >
            <ListItemIcon>
              <ContentIcon mediaId={entry.iconMediaId} kind={entry.kind} size={24} />
            </ListItemIcon>
            <ListItemText primary={entry.label} secondary={entry.secondary} />
          </MenuItem>
        ))}
        {contextMenu && contextMenu.picks.length > 0 && <Divider />}
        <MenuItem
          onClick={() => {
            if (contextMenu) copyCoordinates(contextMenu.latlng);
            setContextMenu(null);
          }}
        >
          <ListItemIcon>
            <ContentCopyIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary="Copiar coordenada"
            secondary={contextMenu ? toGame(contextMenu.latlng).map((value) => value.toFixed(1)).join(", ") : undefined}
          />
        </MenuItem>
        {canEdit && (
          <MenuItem
            onClick={() => {
              if (contextMenu) {
                setEditing(null);
                setDrawn({ wkt: formatWKTPoint(toGame(contextMenu.latlng)), isPoint: true, vertices: 1 });
              }
              setContextMenu(null);
            }}
          >
            <ListItemIcon>
              <AddLocationAltIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="Adicionar waypoint" />
          </MenuItem>
        )}
        {canEdit && (
          <MenuItem
            onClick={() => {
              setEditing(null);
              setDrawn(null);
              setNewRule(true);
              setContextMenu(null);
            }}
          >
            <ListItemIcon>
              <RuleIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="Nova regra de surgimento" secondary="Sem posição: vale por local ou condições" />
          </MenuItem>
        )}
        {canEdit && (
          <MenuItem
            onClick={() => {
              if (contextMenu) {
                setShortcutForm({
                  initial: {
                    origin: { map: selectedMap.extId, position: formatWKTPoint(toGame(contextMenu.latlng)) },
                    destination: { map: selectedMap.extId, position: null },
                  },
                });
              }
              setContextMenu(null);
            }}
          >
            <ListItemIcon>
              <ShortcutIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="Adicionar atalho" secondary="Leva daqui a outro lugar" />
          </MenuItem>
        )}
      </Menu>

      {isEditingMap && selectedMap && (
        <MapFormDialog
          gameId={gameId}
          map={selectedMap}
          layoutOccupants={previewOccupants}
          onClose={() => setIsEditingMap(false)}
          onDeleted={() => navigate(`/game/${gameId}/map`)}
        />
      )}

      {(drawn || editing || newRule) && selectedMap && (
        <MapContentDialog
          gameId={gameId}
          mapId={selectedMap.extId}
          geometry={drawn}
          edit={editing ?? undefined}
          canDelete={isAdmin}
          onRedraw={(target, isPoint) => {
            // Fecha a janela, liga a ferramenta e espera o desenho novo.
            setEditing(null);
            setDrawn(null);
            setNewRule(false);
            setRedrawFor(target);
            setActiveTool(isPoint ? "point" : "polygon");
            setSnackbar(isPoint ? "Clique no mapa para a nova posição." : "Desenhe a área e feche com dois cliques ou Enter.");
          }}
          onClose={() => {
            setDrawn(null);
            setEditing(null);
            setNewRule(false);
          }}
          onSaved={(kind) => {
            const wasEditing = editing !== null;
            setDrawn(null);
            setEditing(null);
            setNewRule(false);
            setSnackbar(
              wasEditing
                ? "Alteração salva no mapa!"
                : kind === "spawn"
                  ? "Ponto de spawn salvo no mapa!"
                  : "Local salvo no mapa!",
            );
          }}
        />
      )}

      {shortcutForm && (
        <ShortcutDialog
          gameId={gameId}
          maps={maps.data.content}
          initial={shortcutForm.initial}
          editId={shortcutForm.editId}
          hidden={shortcutPick !== null}
          onPickPoint={pickShortcutPoint}
          canDelete={isAdmin}
          onClose={() => {
            setShortcutForm(null);
            if (shortcutPick) cancelShortcutPick();
          }}
          onSaved={() => {
            setSnackbar(shortcutForm.editId ? "Atalho salvo!" : "Atalho salvo no mapa!");
            setShortcutForm(null);
          }}
        />
      )}

      <Snackbar open={snackbar !== null} autoHideDuration={3000} onClose={() => setSnackbar(null)} anchorOrigin={{ vertical: "top", horizontal: "center" }}>
        <Alert severity="info" variant="filled" sx={{ width: "100%", borderRadius: 2 }}>
          {snackbar}
        </Alert>
      </Snackbar>
    </Box>
  );
};
