import { Tooltip, type TooltipProps } from "@mui/material";
import { cloneElement, type ReactElement } from "react";
import type { Reference } from "../../api/content";
import { CAN_HOVER } from "./canHover";
import { isPreviewKind, previewAttributes } from "./previewTarget";

interface PreviewTooltipProps extends Omit<TooltipProps, "children"> {
  /** O conteúdo do elemento; nulo quando não está cadastrado, e aí fica só a dica de texto. */
  target: Reference | null | undefined;
  /** O que o card não tem como saber: a quantidade, a chance, o preço nesta loja. */
  note?: string | null;
  children: ReactElement;
}

/**
 * Dica de um conteúdo: com mouse, o card de resumo (HoverPreview); no toque ou sem cadastro, a dica de texto. Quem já
 * é um link para o conteúdo e não tem dica de texto não precisa disto: o card aparece sozinho.
 */
export function PreviewTooltip({ target, note, title, children, ...tooltip }: PreviewTooltipProps) {
  if (!CAN_HOVER || !target || !isPreviewKind(target.kind)) {
    return (
      <Tooltip title={title} {...tooltip}>
        {children}
      </Tooltip>
    );
  }
  return cloneElement(children as ReactElement<Record<string, unknown>>, {
    ...previewAttributes(target, note),
    ...(typeof title === "string" ? { "aria-label": title } : {}),
  });
}
