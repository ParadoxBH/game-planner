import { Box, Skeleton, Stack, Typography } from "@mui/material";
import { alpha, lighten } from "@mui/material/styles";
import { useMemo } from "react";
import { useAttributeDefinitions, useContentDetails, useRarities } from "../../api/useContent";
import { mediaUrl } from "../../api/references";
import { ContentIcon } from "../common/ContentIcon";
import { previewModel, type PreviewModel, type PreviewSection } from "./previewModel";
import { PREVIEW_RESOURCES, type PreviewRequest } from "./previewTarget";

const WIDTH = 320;
const STAT_COLOR = "#5fd068";
const PRICE_COLOR = "#f2c14e";
const ICON_SIZE = 48;

function Frame({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <Box
      sx={{
        width: WIDTH,
        maxWidth: "calc(100vw - 16px)",
        borderRadius: 2,
        overflow: "hidden",
        border: `1px solid ${alpha(color, 0.55)}`,
        bgcolor: "#17120f",
        color: "#e9e2da",
        boxShadow: "0 12px 32px rgba(0,0,0,0.7)",
        textAlign: "left",
      }}
    >
      {children}
    </Box>
  );
}

function headerBackground({ color, bannerMediaId }: Pick<PreviewModel, "color" | "bannerMediaId">): string {
  const tint = `linear-gradient(100deg, ${alpha(color, 0.75)} 0%, ${alpha(color, 0.25)} 100%)`;
  if (!bannerMediaId) return tint;
  return `linear-gradient(90deg, rgba(0,0,0,0.75), rgba(0,0,0,0.35)), url("${mediaUrl(bannerMediaId, "thumb")}") center / cover`;
}

function Section({ section }: { section: PreviewSection }) {
  return (
    <Stack spacing={0.5}>
      <Typography sx={{ fontSize: "0.68rem", fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", opacity: 0.6 }}>{section.title}</Typography>
      {section.entries.map((entry, index) => (
        <Stack key={index} direction="row" spacing={1} alignItems="center">
          <Box sx={{ width: 22, height: 22, flexShrink: 0, display: "grid", placeItems: "center" }}>
            <ContentIcon mediaId={entry.resolved?.iconMediaId} kind={entry.resolved?.resolvedKind ?? entry.target.kind} alt="" size={22} />
          </Box>
          <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: "0.82rem" }}>
            {entry.name}
          </Typography>
          {entry.note && (
            <Typography noWrap sx={{ flexShrink: 0, maxWidth: "55%", fontSize: "0.78rem", fontWeight: 700, color: STAT_COLOR }}>
              {entry.note}
            </Typography>
          )}
        </Stack>
      ))}
      {section.more > 0 && <Typography sx={{ fontSize: "0.75rem", opacity: 0.6 }}>e mais {section.more}</Typography>}
    </Stack>
  );
}

function LoadingCard() {
  return (
    <Frame color="#8d99ae">
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ p: 1.5, bgcolor: "rgba(255,255,255,0.06)" }}>
        <Skeleton variant="rounded" width={ICON_SIZE} height={ICON_SIZE} />
        <Box sx={{ flex: 1 }}>
          <Skeleton width="80%" height={24} />
          <Skeleton width="50%" />
        </Box>
      </Stack>
      <Box sx={{ p: 1.5 }}>
        <Skeleton width="60%" />
        <Skeleton width="45%" />
      </Box>
    </Frame>
  );
}

/** O resumo do conteúdo sob o cursor: a consulta é feita quando o card abre e fica guardada para a próxima vez. */
export function PreviewCard({ gameId, kind, extId, note }: PreviewRequest) {
  const details = useContentDetails<unknown, unknown>(gameId, PREVIEW_RESOURCES[kind], extId);
  const rarities = useRarities(gameId);
  const attributes = useAttributeDefinitions(gameId);
  const waiting = details.isPending || rarities.isPending || attributes.isPending;
  const model = useMemo(
    () => (details.data && !waiting ? previewModel(kind, details.data, { rarities: rarities.data ?? [], attributes: attributes.data ?? [] }) : null),
    [details.data, waiting, kind, rarities.data, attributes.data],
  );

  if (waiting && !details.isError) return <LoadingCard />;
  // Não cadastrado ou sem resposta: melhor nada do que um card de erro seguindo o cursor.
  if (!model) return null;

  const accent = lighten(model.color, 0.3);
  const { stats, highlights, sections, price } = model;
  // O texto só entra quando os números não contam a história.
  const text = stats.length + highlights.length < 4 ? model.text : null;
  const hasBody = Boolean(model.rarity || stats.length || highlights.length || text || sections.length || price || note);

  return (
    <Frame color={model.color}>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ p: 1.5, background: headerBackground(model) }}>
        <Box sx={{ width: ICON_SIZE, height: ICON_SIZE, flexShrink: 0, display: "grid", placeItems: "center" }}>
          <ContentIcon mediaId={model.iconMediaId} kind={model.iconKind} alt="" size={ICON_SIZE} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ color: "#fff", fontSize: "1.05rem", fontWeight: 800, lineHeight: 1.2, overflowWrap: "anywhere", textShadow: "0 1px 2px rgba(0,0,0,0.6)" }}>
            {model.name}
          </Typography>
          {model.subtitle && (
            <Typography sx={{ color: lighten(model.color, 0.55), fontSize: "0.82rem", fontStyle: "italic", lineHeight: 1.35, textShadow: "0 1px 2px rgba(0,0,0,0.6)" }}>
              {model.subtitle}
            </Typography>
          )}
        </Box>
      </Stack>
      {hasBody && (
        <Stack spacing={1} sx={{ p: 1.5 }}>
          {model.rarity && (
            <Typography sx={{ color: accent, fontSize: "0.72rem", fontWeight: 800, letterSpacing: 1, textTransform: "uppercase" }}>{model.rarity}</Typography>
          )}
          {stats.length > 0 && (
            <Box>
              {stats.map((stat) => (
                <Typography key={`${stat.label}:${stat.value}`} sx={{ fontSize: "0.88rem", lineHeight: 1.5 }}>
                  {stat.labelFirst && `${stat.label} `}
                  <Box component="span" sx={{ color: STAT_COLOR, fontWeight: 800 }}>
                    {stat.value}
                  </Box>
                  {!stat.labelFirst && ` ${stat.label}`}
                </Typography>
              ))}
              {model.moreStats > 0 && <Typography sx={{ fontSize: "0.75rem", opacity: 0.6 }}>e mais {model.moreStats}</Typography>}
            </Box>
          )}
          {highlights.map((highlight) => (
            <Typography key={highlight} sx={{ color: STAT_COLOR, fontSize: "0.88rem", fontWeight: 800 }}>
              {highlight}
            </Typography>
          ))}
          {text && (
            <Typography sx={{ fontSize: "0.82rem", lineHeight: 1.4, opacity: 0.8, display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
              {text}
            </Typography>
          )}
          {sections.map((section) => (
            <Section key={section.title} section={section} />
          ))}
          {(price || note) && (
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
              <Typography sx={{ fontSize: "0.78rem", opacity: 0.75, minWidth: 0 }}>{note}</Typography>
              {price && (
                <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0 }}>
                  {price.label && <Typography sx={{ fontSize: "0.75rem", opacity: 0.6 }}>{price.label}</Typography>}
                  <Typography sx={{ color: PRICE_COLOR, fontSize: "0.92rem", fontWeight: 800 }}>{price.amount.toLocaleString("pt-BR")}</Typography>
                  {price.currency && <ContentIcon mediaId={price.currency.iconMediaId} kind={price.currency.resolvedKind} alt={price.currency.name ?? ""} size={18} />}
                </Stack>
              )}
            </Stack>
          )}
        </Stack>
      )}
    </Frame>
  );
}
