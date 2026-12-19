import { Box } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";

/** Estilo de um bloco que é, ele mesmo, um link: sem a cor e o sublinhado de link. O && vence o a:hover do index.css. */
export const PLAIN_LINK_SX = {
  textDecoration: "none",
  "&&": { color: "inherit" },
} as const;

/**
 * Para o bloco que leva um LinkOverlay: o que tem ação própria dentro dele (links, botões, interruptores e o que
 * marca data-above-link) fica acima do link.
 */
export const LINK_OVERLAY_CONTAINER_SX = {
  position: "relative",
  "& a:not([data-link-overlay]), & button, & label, & [data-above-link]": { position: "relative", zIndex: 2 },
} as const;

/**
 * Link invisível por cima de um card inteiro: "abrir em nova guia", Ctrl+clique e botão do meio funcionam em
 * qualquer ponto. Serve ao card que tem links ou botões dentro, onde o card não pode ser o próprio link (link
 * dentro de link não é HTML válido). O card usa LINK_OVERLAY_CONTAINER_SX.
 */
export function LinkOverlay({ to, label }: { to: string; label?: string }) {
  return (
    <Box
      component={RouterLink}
      to={to}
      data-link-overlay=""
      aria-label={label ?? "Abrir"}
      // O card em volta pode ter o próprio onClick.
      onClick={(event: React.MouseEvent) => event.stopPropagation()}
      sx={{ position: "absolute", inset: 0, zIndex: 1, borderRadius: "inherit" }}
    />
  );
}
