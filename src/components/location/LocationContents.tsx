import { useState, type ReactNode } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import { Box, Button, Grid, Paper, Stack, Tab, Tabs, Typography } from "@mui/material";
import { Inventory2, Redeem } from "@mui/icons-material";
import { contentRoute, type ReferenceIndex } from "../../api/references";
import { usePlatform } from "../../hooks/usePlatform";
import { THIN_SCROLLBAR } from "../../theme/thinScrollbar";
import { formatChance, formatRange } from "../../utils/format";
import { ContentIcon } from "../common/ContentIcon";
import { ContentLabel } from "../common/ContentLabel";
import { DataChip } from "../common/DataChip";
import { LevelBadge } from "../common/LevelBadge";
import { PLAIN_LINK_SX } from "../common/LinkOverlay";
import { ListingDataView } from "../common/ListingDataView";
import type { ViewMode } from "../common/ViewModeSelector";
import { respawnLabel } from "../map/MapSpawnPopup";
import { SpawnConditionList } from "../map/SpawnConditions";
import type { ContentTab, LocationTabsState } from "./locationTabs";
import type { LocationContentEntry } from "./occurrences";
import { PreviewTooltip } from "../preview/PreviewTooltip";

/** No celular a página toda rola: quantos conteúdos de cada seção aparecem antes do "Mostrar todos". */
const INITIAL_ENTRIES = 24;

const CONTENT_TABS: Record<ContentTab, { label: string; icon: React.ReactElement }> = {
  drops: { label: "Larga", icon: <Redeem /> },
  occupants: { label: "Contém", icon: <Inventory2 /> },
};

/** Ícone do modo Ícones, sem moldura própria: a caixa já é a da grade, e ela toda é o link. */
function EntryIcon({ entry, references }: { entry: LocationContentEntry; references: ReferenceIndex }) {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const resolved = references.find(entry.target);
  const name = references.name(entry.target);
  const kind = resolved?.resolvedKind ?? entry.target.kind;
  const route = resolved?.resolvedKind ? contentRoute(gameId, kind, entry.target.extId) : null;
  const amount = amountText(entry);
  const details = [entryCaption(entry), entry.count > 1 && `${entry.count} pontos`, !resolved?.resolvedKind && "não cadastrado"].filter(Boolean);
  return (
    <PreviewTooltip
      target={resolved?.resolvedKind ? { kind, extId: entry.target.extId } : null}
      note={details.join(" · ")}
      title={details.length > 0 ? `${name} (${details.join(" · ")})` : name}
    >
      <Box
        {...(route ? { component: RouterLink, to: route } : {})}
        sx={{
          ...PLAIN_LINK_SX,
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          p: 1,
          cursor: route ? "pointer" : "default",
        }}
      >
        <ContentIcon mediaId={resolved?.iconMediaId} kind={kind} alt={name} size={56} />
        <LevelBadge level={entry.level} />
        {amount && (
          <Typography
            sx={{ position: "absolute", bottom: 4, right: 6, fontSize: "0.75rem", fontWeight: 800, lineHeight: 1, textShadow: "0 0 3px #000, 0 0 3px #000, 0 0 3px #000" }}
          >
            {amount}
          </Typography>
        )}
      </Box>
    </PreviewTooltip>
  );
}

interface EntriesProps {
  entries: LocationContentEntry[];
  references: ReferenceIndex;
  viewMode: ViewMode;
}

const amountText = (entry: LocationContentEntry) => (entry.amount !== null ? formatRange(entry.amount, entry.maxAmount) : null);
const chanceText = (entry: LocationContentEntry) => (entry.chance !== null ? formatChance(entry.chance) : null);

/** "Quantidade 2-288 · Chance 97%", embaixo do nome onde não há colunas. */
function entryCaption(entry: LocationContentEntry): string | undefined {
  const amount = amountText(entry);
  const chance = chanceText(entry);
  return [amount && `Quantidade ${amount}`, chance && `Chance ${chance}`].filter(Boolean).join(" · ") || undefined;
}

function Entries({ entries, references, viewMode }: EntriesProps) {
  const { isMobile } = usePlatform();
  const [showAll, setShowAll] = useState(false);
  // No computador a lista rola dentro do cartão e, em ícones, dezenas cabem na tela: não há o que esconder.
  const limited = isMobile && viewMode !== "icons" && entries.length > INITIAL_ENTRIES;
  return (
    <>
      <ListingDataView
        data={limited && !showAll ? entries.slice(0, INITIAL_ENTRIES) : entries}
        viewMode={viewMode}
        cardMinWidth={240}
        listHeader={[
          { label: "Conteúdo" },
          { label: "Quantidade", align: "right", hidden: isMobile || entries.every((entry) => entry.amount === null) },
          { label: "Chance", align: "right", hidden: isMobile || entries.every((entry) => entry.chance === null) },
          { label: "Pontos", align: "right", hidden: entries.every((entry) => entry.count === 1) },
        ]}
        renderCard={(entry) => (
          <ContentLabel
            variant="contained"
            size="medium"
            fullWidth
            target={entry.target}
            resolved={references.find(entry.target)}
            level={entry.level}
            chance={entry.chance}
            caption={entryCaption(entry)}
            endAdornment={entry.count > 1 ? <DataChip label={`${entry.count} pontos`} /> : undefined}
          />
        )}
        renderListItem={(entry) => [
          <ContentLabel
            target={entry.target}
            resolved={references.find(entry.target)}
            level={entry.level}
            caption={isMobile ? entryCaption(entry) : undefined}
            // Nome longo quebra a linha em vez de alargar a tabela além da tela.
            sx={{ "& .content-label-name": { whiteSpace: "normal" } }}
          />,
          amountText(entry) ?? "—",
          chanceText(entry) ?? "—",
          entry.count,
        ]}
        renderIconItem={(entry) => <EntryIcon entry={entry} references={references} />}
      />
      {limited && (
        <Button size="small" onClick={() => setShowAll(!showAll)} sx={{ textTransform: "none", alignSelf: "center" }}>
          {showAll ? "Mostrar menos" : `Mostrar todos (${entries.length})`}
        </Button>
      )}
    </>
  );
}

/** As abas do local: no cabeçalho da tela no computador, em cima do conteúdo no celular. */
export function LocationTabs({ tabs, onChange }: { tabs: LocationTabsState; onChange: (tab: string) => void }) {
  if (!tabs.value) return null;
  const sx = { textTransform: "none", minHeight: 40 };
  return (
    <Tabs
      value={tabs.value}
      onChange={(_, value: string) => onChange(value)}
      variant="scrollable"
      scrollButtons="auto"
      allowScrollButtonsMobile
      sx={{ minHeight: 40, minWidth: 0, maxWidth: "100%" }}
    >
      {tabs.contentTabs.map(({ value, count, disabled }) => (
        <Tab
          key={value}
          value={value}
          icon={CONTENT_TABS[value].icon}
          iconPosition="start"
          label={`${CONTENT_TABS[value].label} (${count})`}
          disabled={disabled}
          sx={sx}
        />
      ))}
      {tabs.extraTabs.map(({ value, label, icon, count }) => (
        <Tab key={value} value={value} icon={icon} iconPosition="start" label={count ? `${label} (${count})` : label} sx={sx} />
      ))}
    </Tabs>
  );
}

interface LocationContentsProps {
  tabs: LocationTabsState;
  references: ReferenceIndex;
  /** Nome da tela aberta: o ponto "Conteúdo: Camp" não repete o título no local "Camp". */
  locationName: string;
  viewMode: ViewMode;
  /** Em cima do conteúdo, ex.: as abas no celular. */
  header?: ReactNode;
  /** Aviso embaixo da lista, ex.: quantos pontos foram lidos. */
  footer?: ReactNode;
}

/** O que a aba aberta mostra. No computador, o cartão não passa da altura da tela: só o conteúdo rola. */
export function LocationContents({ tabs, references, locationName, viewMode, header, footer }: LocationContentsProps) {
  const { isMobile } = usePlatform();
  const { active, extra, sections } = tabs;
  return (
    <Grid size={12}>
      <Paper
        elevation={0}
        sx={{ p: isMobile ? 1 : 2, ...(!isMobile && { display: "flex", flexDirection: "column", maxHeight: "max(100cqh, 320px)" }) }}
      >
        {header}
        <Stack
          // Outra aba ou outro modo começa do topo.
          key={`${tabs.value}:${viewMode}`}
          spacing={2}
          sx={{
            textAlign: "left",
            ...(!isMobile && { overflowY: "auto", minHeight: 0, "& > *": { flexShrink: 0 }, ...THIN_SCROLLBAR }),
            // Sem rolagem própria na tabela, o cabeçalho dela gruda no topo desta área.
            "& .MuiTableContainer-root": { overflow: "visible" },
          }}
        >
          {extra?.content}
          {!extra && sections.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              {active ? "Nada encontrado com esse nome." : "Nenhum conteúdo cadastrado neste local."}
            </Typography>
          )}
          {sections.map(({ key, point, conditions, ...section }) => {
            const respawn = respawnLabel(point.respawnMode, point.respawnDelayMinutes);
            return (
              <Stack key={key} spacing={1}>
                {point.name && !point.name.endsWith(locationName) && (
                  <Typography variant="body1" fontWeight={800}>
                    {point.name}
                  </Typography>
                )}
                {point.summary && <Typography variant="body2">{point.summary}</Typography>}
                {(respawn || point.events.length > 0) && (
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    {respawn && <DataChip label={`Reaparece: ${respawn}`} />}
                    {point.events.map((event) => (
                      <DataChip key={event} color="info" variant="outlined" label={references.name({ kind: "event", extId: event })} />
                    ))}
                  </Stack>
                )}
                {conditions.length > 0 && <SpawnConditionList conditions={conditions} references={references} />}
                <Entries entries={active ? section[active] : []} references={references} viewMode={viewMode} />
              </Stack>
            );
          })}
          {!extra && footer}
        </Stack>
      </Paper>
    </Grid>
  );
}
