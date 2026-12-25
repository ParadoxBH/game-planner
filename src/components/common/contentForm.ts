import { useState } from "react";
import { ApiError } from "../../api/ApiError";
import type { ContentResource, MediaLink, MediaUsage } from "../../api/content";
import { useContentWrites } from "../../api/useContent";
import { useUploadMedia } from "../../api/useMedia";

/** Código sugerido a partir do nome: minúsculo, sem acento, com "_" no lugar de espaço e pontuação. */
export function slugOf(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Texto do campo numérico: vazio é null; o que não é número, undefined (inválido). Aceita vírgula. */
export function numberOf(value: string): number | null | undefined {
  const trimmed = value.trim().replace(",", ".");
  if (trimmed === "") return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : undefined;
}

/** Imagem escolhida no formulário, enviada ao salvar. Sem arquivo, nada é enviado. */
export interface ImageUpload {
  file: File | null;
  /** Imagem que já existe (escolhida de outro conteúdo): é ligada sem envio. O arquivo, se houver, vence. */
  mediaId?: string | null;
  usage: MediaUsage;
  /** Texto da imagem; ausente mantém o que ela já tem, vazio apaga. */
  description?: string;
  /** Gera a variante `large` (imagem de mapa). */
  large?: boolean;
  /** Imagens a desligar do código antes do envio, ex.: ao remover a imagem do uso. */
  remove?: MediaLink[];
}

export function describeError(error: unknown): string {
  return error instanceof ApiError ? error.message : "Erro inesperado.";
}

interface UploadedImage {
  usage: MediaUsage;
  mediaId: string;
  description?: string;
}

/** Envia os arquivos escolhidos e devolve as ligações a fazer; imagem que já existe só passa adiante. */
async function uploadImages(
  images: ImageUpload[],
  upload: (request: { file: File; large?: boolean }) => Promise<{ media: { id: string } }>,
): Promise<UploadedImage[]> {
  const uploaded: UploadedImage[] = [];
  for (const { file, mediaId, usage, description, large } of images) {
    const id = file ? (await upload({ file, large })).media.id : mediaId;
    if (id) uploaded.push({ usage, mediaId: id, description });
  }
  return uploaded;
}

/**
 * Anexa imagens a um conteúdo que já existe, sem gravar o documento. Se falhar no meio, tentar de novo é seguro: o
 * mesmo arquivo dá a mesma mídia, e a que já foi ligada não se repete.
 */
export function useAddImages(gameId: string, resource: ContentResource) {
  const { addMedia } = useContentWrites(gameId, resource);
  const upload = useUploadMedia();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** true quando anexou todas. */
  const add = async (extId: string, images: ImageUpload[]): Promise<boolean> => {
    setSaving(true);
    setError(null);
    try {
      for (const link of await uploadImages(images, upload.mutateAsync)) {
        await addMedia.mutateAsync({ extId, ...link });
      }
      return true;
    } catch (cause) {
      setError(`As imagens não foram anexadas: ${describeError(cause)}`);
      return false;
    } finally {
      setSaving(false);
    }
  };

  return { add, saving, error, clearError: () => setError(null) };
}

/**
 * Salvar de um formulário de conteúdo: envia as imagens escolhidas, cria ou substitui o documento e
 * liga cada imagem ao código no uso dela (ícone, miniatura, fundo de mapa...). O envio vem antes da
 * gravação: se falha, nada foi criado e tentar de novo é limpo. Se a ligação falha depois de criar,
 * o registro já existe: `created` passa a valer, e tentar de novo substitui em vez de criar outra vez.
 */
export function useContentSave(gameId: string, resource: ContentResource, isNew: boolean) {
  const writes = useContentWrites(gameId, resource);
  const upload = useUploadMedia();
  const [created, setCreated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const creating = isNew && !created;

  /** true quando salvou tudo. */
  const save = async (extId: string, document: object, images: ImageUpload[] = []): Promise<boolean> => {
    setSaving(true);
    setError(null);
    const fail = (message: string) => {
      setError(message);
      setSaving(false);
      return false;
    };

    let uploaded: UploadedImage[];
    try {
      uploaded = await uploadImages(images, upload.mutateAsync);
    } catch (cause) {
      return fail(`A imagem não foi enviada: ${describeError(cause)}`);
    }

    try {
      if (creating) {
        await writes.create.mutateAsync(document);
        setCreated(true);
      } else {
        await writes.put.mutateAsync({ extId, document });
      }
    } catch (cause) {
      return fail(describeError(cause));
    }

    try {
      for (const link of images.flatMap((image) => image.remove ?? [])) {
        await writes.removeMedia.mutateAsync({ extId, usage: link.usage, mediaId: link.mediaId });
      }
    } catch (cause) {
      return fail(`Salvo, mas a imagem não foi removida: ${describeError(cause)}`);
    }
    try {
      for (const link of uploaded) {
        await writes.addMedia.mutateAsync({ extId, ...link });
      }
    } catch (cause) {
      return fail(`Salvo, mas a imagem não foi ligada ao registro: ${describeError(cause)}`);
    }
    setSaving(false);
    return true;
  };

  return { save, saving, error, creating };
}
