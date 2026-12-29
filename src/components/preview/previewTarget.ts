import type { ContentResource, Reference, ResolvedReference } from "../../api/content";

/** Tipos de conteúdo que têm card de resumo ao passar o mouse, e de onde vem o detalhe de cada um. */
export const PREVIEW_RESOURCES = {
  item: "items",
  entity: "entities",
  location: "locations",
  recipe: "recipes",
  category: "categories",
  event: "events",
  shop: "shops",
  collection: "collections",
} as const satisfies Record<string, ContentResource>;

export type PreviewKind = keyof typeof PREVIEW_RESOURCES;

export interface PreviewTarget {
  gameId: string;
  kind: PreviewKind;
  extId: string;
}

/** O alvo e o que só o lugar em que ele aparece sabe: quantidade, chance, preço na loja... */
export interface PreviewRequest extends PreviewTarget {
  note: string | null;
}

export function isPreviewKind(kind: string | null | undefined): kind is PreviewKind {
  return Boolean(kind) && Object.hasOwn(PREVIEW_RESOURCES, kind!);
}

/** As telas de detalhe, o caminho inverso de contentRoute. */
const ROUTE = /^\/game\/([^/]+)\/(items\/view|entity\/view|recipes\/view|categories\/view|events\/view|locations\/view|shops\/list|conjuntos)\/([^/]+)\/?$/;

const ROUTE_KINDS: Record<string, PreviewKind> = {
  "items/view": "item",
  "entity/view": "entity",
  "recipes/view": "recipe",
  "categories/view": "category",
  "events/view": "event",
  "locations/view": "location",
  "shops/list": "shop",
  conjuntos: "collection",
};

function decode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/** Caminho sem a base do site ("/game-planner/" no dev local, "/" em produção). */
export function pathInApp(pathname: string, base: string): string {
  const prefix = base.replace(/\/$/, "");
  return prefix && pathname.startsWith(`${prefix}/`) ? pathname.slice(prefix.length) : pathname;
}

/** O conteúdo que um caminho do site abre; nulo quando não é uma tela de detalhe. */
export function targetOfPath(path: string): PreviewTarget | null {
  const match = ROUTE.exec(path);
  if (!match) return null;
  const gameId = decode(match[1]);
  const extId = decode(match[3]);
  return gameId && extId ? { gameId, kind: ROUTE_KINDS[match[2]], extId } : null;
}

/** O alvo com o tipo em que está cadastrado; nulo sem cadastro, quando não há o que resumir. */
export function registeredTarget(target: Reference, resolved: ResolvedReference | undefined): Reference | null {
  return resolved?.resolvedKind ? { kind: resolved.resolvedKind, extId: target.extId } : null;
}

/** Atributos para um elemento que não é link mostrar o card do conteúdo; vazio quando o tipo não tem card. */
export function previewAttributes(target: Reference, note?: string | null): Record<string, string> {
  if (!isPreviewKind(target.kind)) return {};
  return { "data-preview": `${target.kind}:${target.extId}`, ...(note ? { "data-preview-note": note } : {}) };
}

/** O inverso de previewAttributes. */
export function targetOfAttribute(value: string, gameId: string): PreviewTarget | null {
  const split = value.indexOf(":");
  const kind = value.slice(0, split);
  const extId = value.slice(split + 1);
  return split > 0 && extId && isPreviewKind(kind) ? { gameId, kind, extId } : null;
}

const SELECTOR = "[data-preview], [data-preview-off], a[href]";

/**
 * O conteúdo sob o elemento: o marcado com data-preview ou o do link que leva à tela dele. Links do cabeçalho, para
 * outro site e para a própria tela aberta não têm card.
 */
export function previewOf(element: Element, location: Pick<Location, "origin" | "pathname">, base: string): (PreviewRequest & { anchor: Element }) | null {
  const anchor = element.closest(SELECTOR);
  if (!anchor || anchor.hasAttribute("data-preview-off") || anchor.closest("header")) return null;
  const here = pathInApp(location.pathname, base);
  const marked = anchor.getAttribute("data-preview");
  let target: PreviewTarget | null = null;
  if (marked !== null) {
    const gameId = /^\/game\/([^/]+)/.exec(here)?.[1];
    target = gameId ? targetOfAttribute(marked, gameId) : null;
  } else {
    const url = new URL((anchor as HTMLAnchorElement).href, location.origin);
    target = url.origin === location.origin ? targetOfPath(pathInApp(url.pathname, base)) : null;
  }
  if (!target) return null;
  // Link para a própria tela (abas, por exemplo) não tem o que resumir; já o conteúdo citado nela, como o resultado
  // da receita na tela do item, tem.
  const open = marked === null ? targetOfPath(here) : null;
  if (open && open.kind === target.kind && open.extId === target.extId) return null;
  return { ...target, note: anchor.getAttribute("data-preview-note"), anchor };
}

const GAP = 16;
const MARGIN = 8;

/** Canto do card perto do cursor: à direita e abaixo; sem espaço, do outro lado, e sempre dentro da janela. */
export function cardPosition(cursor: { x: number; y: number }, card: { width: number; height: number }, view: { width: number; height: number }) {
  const place = (at: number, size: number, limit: number) => {
    const after = at + GAP;
    if (after + size + MARGIN <= limit) return after;
    const before = at - GAP - size;
    return before >= MARGIN ? before : Math.max(MARGIN, limit - size - MARGIN);
  };
  return { left: place(cursor.x, card.width, view.width), top: place(cursor.y, card.height, view.height) };
}
