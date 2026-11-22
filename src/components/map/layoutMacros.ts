import type { LayoutNode } from "../../domain/mapLayout/layout";
import { LevelRangeMacroDialog } from "./LevelRangeMacroDialog";

/** A macro roda dentro do nó selecionado na árvore: o que ela cria vira filho dele. */
export interface MacroDialogProps {
  /** Nome do nó onde os grupos vão entrar. */
  targetName: string;
  onClose: () => void;
  onApply: (nodes: LayoutNode[]) => void;
}

/**
 * Macro: cria de uma vez um conjunto de grupos dentro do nó selecionado, para edições rápidas da árvore. Cada uma
 * tem o próprio diálogo; para uma nova, basta acrescentar aqui.
 */
export interface LayoutMacro {
  id: string;
  label: string;
  description: string;
  Dialog: (props: MacroDialogProps) => React.ReactElement;
}

export const LAYOUT_MACROS: LayoutMacro[] = [
  {
    id: "level-ranges",
    label: "Faixas de nível",
    description: "Vários grupos de N em N níveis",
    Dialog: LevelRangeMacroDialog,
  },
];
