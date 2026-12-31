import type { MapMarker } from "../../api/content";
import { formatChance } from "../../utils/format";
import { previewAttributes } from "../preview/previewTarget";
import markerTemplate from "./marker-icon.html?raw";

const TRANSPARENT_PIXEL = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1' height='1'></svg>";

const escapeHtml = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** O marcador com o card de resumo do primeiro ocupante; os demais entram como contagem. O clique segue abrindo o popup. */
export function withPreview(html: string, occupants: MapMarker["occupants"], place: string, name?: string | null): string {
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

export interface MarkerStyle {
  background: string;
  inner: string;
  border: number;
  image: string;
}

export function markerIconHtml(iconUrl: string | null, style: MarkerStyle, size: number, className: string): string {
  return markerTemplate
    .replaceAll("{{ICON_URL}}", iconUrl ?? TRANSPARENT_PIXEL)
    .replaceAll("{{CLASS_NAME}}", className)
    .replaceAll("{{BACKGROUND_STYLE}}", style.background)
    .replaceAll("{{INNER_COLOR}}", style.inner)
    .replaceAll("{{BORDER_WIDTH}}", String(style.border))
    .replaceAll("{{SIZE}}", String(size))
    .replaceAll("{{IMAGE_STYLE}}", style.image);
}
