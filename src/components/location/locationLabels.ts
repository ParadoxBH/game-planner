import type { LocationDocument, MediaLink, MediaUsage } from "../../api/content";
import { currentMedia } from "../../api/references";
import type { ImageUpload } from "../common/contentForm";

export const LOCATION_TYPES = ["poi", "location", "biome", "region", "zone", "structure", "dungeon", "cave", "spawner"];

export const LOCATION_TYPE_LABELS: Record<string, string> = {
  poi: "Ponto de interesse",
  location: "Localização",
  biome: "Bioma",
  region: "Região",
  zone: "Zona",
  structure: "Estrutura",
  dungeon: "Masmorra",
  cave: "Caverna",
  spawner: "Gerador",
};

/** Nome do tipo de um local, no singular; tipo fora da lista aparece pelo próprio código. */
export function locationTypeLabel(type: string | null | undefined): string {
  const code = type ?? "region";
  return LOCATION_TYPE_LABELS[code] ?? code.replace(/_/g, " ");
}

/** Tipos de imagem de um local, na ordem do seletor. */
export const LOCATION_IMAGE_USAGES: { usage: MediaUsage; label: string; hint: string }[] = [
  { usage: "banner", label: "Banner", hint: "Faixa larga no topo do local; a mais nova é a exibida." },
  { usage: "icon", label: "Ícone", hint: "Símbolo nas listas e no mapa; o mais novo é o exibido." },
  { usage: "screenshot", label: "Screenshot", hint: "Uma visão qualquer do local." },
  { usage: "minimap", label: "Minimapa", hint: "Captura do minimapa, para reconhecer o local por ele." },
  { usage: "poi", label: "Ponto de interesse", hint: "Um lugar da estrutura que vale a visita." },
  { usage: "secret", label: "Segredo", hint: "Passagem, baú ou sala escondida." },
  { usage: "entrance", label: "Entrada", hint: "Por onde se entra e como reconhecer." },
  { usage: "interior", label: "Interior", hint: "O local por dentro." },
  { usage: "layout", label: "Planta", hint: "Mapa ou planta das salas e andares." },
  { usage: "route", label: "Como chegar", hint: "O caminho ou a posição no mapa." },
  { usage: "artwork", label: "Arte", hint: "Arte oficial ou ilustração." },
];

/** O mesmo limite da API. */
export const MAX_IMAGE_DESCRIPTION = 500;

export function imageUsageLabel(usage: MediaUsage): string {
  return LOCATION_IMAGE_USAGES.find((option) => option.usage === usage)?.label ?? usage;
}

/** Usos em que só a imagem mais nova aparece. */
const isSingle = (usage: MediaUsage) => usage === "icon" || usage === "banner";

/** Uma imagem com tipo e descrição ainda não gravados: arquivo novo ou, com mediaId, uma já anexada. */
export interface LocationImageDraft {
  id: string;
  file: File | null;
  mediaId: string | null;
  usage: MediaUsage;
  description: string;
}

/** O que mudou nos anexos desde que o formulário abriu. `edited` e `removed` usam o id de linkId. */
export interface AttachmentChanges {
  added: LocationImageDraft[];
  edited: Record<string, LocationImageDraft>;
  removed: string[];
}

export const NO_ATTACHMENT_CHANGES: AttachmentChanges = { added: [], edited: {}, removed: [] };

const linkId = (link: Pick<MediaLink, "usage" | "mediaId">) => `${link.usage}:${link.mediaId}`;

const isChanged = (link: MediaLink, draft: LocationImageDraft | undefined) =>
  draft !== undefined && (draft.usage !== link.usage || draft.description !== (link.description ?? ""));

export interface AttachmentRow {
  image: LocationImageDraft;
  removed: boolean;
  /** Tipo ou descrição diferentes do gravado. */
  changed: boolean;
  /** Ícone ou banner que não é o exibido, porque há outro mais novo. */
  replaced: boolean;
}

/** Os anexos como vão ficar ao salvar, com ícone e banner na frente. */
export function attachmentRows(media: MediaLink[], changes: AttachmentChanges): AttachmentRow[] {
  const saved = media.map((link) => {
    const id = linkId(link);
    const draft = changes.edited[id];
    const image = draft ?? { id, file: null, mediaId: link.mediaId, usage: link.usage, description: link.description ?? "" };
    // Trocar o tipo liga de novo, então a imagem passa a ser mais nova que as gravadas.
    return { image, removed: changes.removed.includes(id), changed: isChanged(link, draft), age: image.usage === link.usage ? (link.addedAt ?? "") : "~" };
  });
  const rows = [...saved, ...changes.added.map((image) => ({ image, removed: false, changed: false, age: "~~" }))];
  const shown = (usage: MediaUsage) =>
    rows
      .filter((row) => !row.removed && row.image.usage === usage)
      .reduce<(typeof rows)[number] | null>((latest, row) => (latest && (row.age < latest.age || (row.age === latest.age && !row.age.startsWith("~"))) ? latest : row), null);
  const current = { banner: shown("banner"), icon: shown("icon") };
  const rank = ({ usage }: LocationImageDraft) => (usage === "banner" ? 0 : usage === "icon" ? 1 : 2);
  return rows
    .map((row) => ({
      image: row.image,
      removed: row.removed,
      changed: row.changed,
      replaced: !row.removed && isSingle(row.image.usage) && current[row.image.usage as "banner" | "icon"] !== row,
    }))
    .sort((a, b) => rank(a.image) - rank(b.image));
}

/** As mudanças dos anexos no formato do salvar: remoções, edições e, por último, as novas. */
export function attachmentUploads(media: MediaLink[], changes: AttachmentChanges): ImageUpload[] {
  const uploads: ImageUpload[] = [];
  media.forEach((link) => {
    const draft = changes.edited[linkId(link)];
    if (changes.removed.includes(linkId(link))) {
      uploads.push({ file: null, usage: link.usage, remove: [link] });
    } else if (isChanged(link, draft)) {
      const { usage, description } = draft;
      uploads.push({ file: null, mediaId: link.mediaId, usage, description, remove: usage === link.usage ? undefined : [link] });
    }
  });
  return [...uploads, ...draftUploads(changes.added)];
}

/** Imagens novas no formato do envio. */
export function draftUploads(images: LocationImageDraft[]): ImageUpload[] {
  return images.map(({ file, usage, description }) => ({ file, usage, description: description || undefined }));
}

/** Uma imagem do local na tela dele. */
export interface LocationImage {
  mediaId: string;
  usage: MediaUsage;
  label: string;
  description: string | null;
}

/** Todas as imagens do local para ver: o banner e o ícone atuais e depois as demais, sem repetir arquivo. */
export function locationImages(location: Pick<LocationDocument, "media">): LocationImage[] {
  const banner = currentMedia(location.media, "banner");
  const icon = currentMedia(location.media, "icon");
  const links = [
    ...location.media.filter((link) => link.usage === "banner" && link.mediaId === banner),
    ...location.media.filter((link) => link.usage === "icon" && link.mediaId === icon),
    ...location.media.filter((link) => !isSingle(link.usage)),
  ];
  return links
    .filter((link, index) => links.findIndex(({ mediaId }) => mediaId === link.mediaId) === index)
    .map(({ mediaId, usage }) => ({
      mediaId,
      usage,
      label: imageUsageLabel(usage),
      description: links.find((link) => link.mediaId === mediaId && link.description)?.description ?? null,
    }));
}

/** O local tem alguma imagem além do ícone e do banner. */
export function hasGalleryImages(location: Pick<LocationDocument, "media">): boolean {
  return location.media.some((link) => !isSingle(link.usage));
}

/** Usos que servem de capa do local, do preferido ao último. */
const COVER_USAGES: MediaUsage[] = ["banner", "screenshot", "artwork", "entrance", "interior"];

/** A imagem que representa o local: o banner ou, na falta, a mais nova da galeria que sirva de capa. */
export function locationImage(location: Pick<LocationDocument, "media"> | undefined): string | null {
  return COVER_USAGES.reduce<string | null>((found, usage) => found ?? currentMedia(location?.media, usage), null);
}
