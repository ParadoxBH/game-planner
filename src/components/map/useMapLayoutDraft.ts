import { useState } from "react";
import { useMapLayouts, useMapLayoutWrites } from "../../api/useContent";
import { DEFAULT_SCOPE, type LayoutNode, type LayoutOccupant } from "../../domain/mapLayout/layout";
import { cloneNodes } from "../../domain/mapLayout/treeOps";

/** Ocupante do mapa na pré-visualização do layout: o que a colocação usa, mais nome e ícone. */
export type PreviewOccupant = LayoutOccupant & { name: string | null; iconMediaId: string | null };

/**
 * Rascunho do layout de um escopo: `default` (o do jogo, nas configurações do jogo) ou o ext id de um mapa
 * (aba do "Editar mapa"). Mapa sem layout próprio usa o do jogo até alguém pedir um layout só dele.
 */
export function useMapLayoutDraft(gameId: string, scope: string) {
  const layouts = useMapLayouts(gameId, { original: true });
  const writes = useMapLayoutWrites(gameId);
  const [nodes, setNodes] = useState<LayoutNode[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDefault = scope === DEFAULT_SCOPE;
  const saved = layouts.data?.find((layout) => layout.scope === scope) ?? null;
  const defaultLayout = layouts.data?.find((layout) => layout.scope === DEFAULT_SCOPE) ?? null;
  /** O do jogo sempre se edita; o do mapa, só se existe ou se acabou de ser criado aqui. */
  const editing = isDefault || Boolean(saved) || started;

  // Ao abrir e depois de gravar ou apagar, o rascunho volta a ser o gravado.
  const sourceKey = layouts.data ? `${saved?.updatedAt ?? ""}|${layouts.dataUpdatedAt}` : null;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  if (sourceKey !== null && sourceKey !== loadedKey) {
    setLoadedKey(sourceKey);
    setNodes(cloneNodes(saved?.nodes ?? []));
    setSelectedId(null);
    setDirty(false);
    setStarted(false);
  }

  const change = (next: LayoutNode[]) => {
    setNodes(next);
    setDirty(true);
  };

  /** Começa um layout só deste mapa, a partir de uma cópia do layout do jogo. Vai para o servidor ao salvar. */
  const start = () => {
    setStarted(true);
    change(cloneNodes(defaultLayout?.nodes ?? []));
  };

  /** Grava; true quando não havia o que gravar. false (com o erro na tela) se o servidor recusou. */
  const save = async (): Promise<boolean> => {
    if (!dirty || !editing) return true;
    setError(null);
    try {
      await writes.save.mutateAsync({ scope, nodes });
      setDirty(false);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return false;
    }
  };

  /** Apaga o layout do escopo: o mapa volta a usar o do jogo; o jogo volta ao filtro automático. */
  const remove = async () => {
    setError(null);
    if (!saved) {
      setStarted(false);
      setNodes([]);
      setDirty(false);
      return;
    }
    try {
      await writes.remove.mutateAsync(scope);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return {
    scope,
    isDefault,
    loading: layouts.isPending,
    nodes,
    change,
    selectedId,
    setSelectedId,
    dirty,
    editing,
    error,
    saved,
    defaultLayout,
    saving: writes.save.isPending,
    removing: writes.remove.isPending,
    start,
    save,
    remove,
  };
}

export type MapLayoutDraft = ReturnType<typeof useMapLayoutDraft>;
