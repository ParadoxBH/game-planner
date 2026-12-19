import { Box, useTheme } from "@mui/material";
import type { SxProps, Theme } from "@mui/material";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { LINK_OVERLAY_CONTAINER_SX, LinkOverlay } from "./LinkOverlay";

interface DataCardProps {
  children: ReactNode;
  onClick?: () => void;
  /** Rota que o card abre: vira um link de verdade. Para navegar, use isto em vez de onClick. */
  to?: string | null;
  flex?: number | string;
  sx?: SxProps<Theme>;
  hoverable?: boolean;
}

/**
 * Standardized card for containing data elements.
 * Unifies the look of boxed information across the project.
 */
export const DataCard = ({ children, onClick, to, flex, sx = {}, hoverable }: DataCardProps) => {
  const theme = useTheme();
  const navigate = useNavigate();
  const { spacing: dtSpacing, borderRadius: dtRadius } = theme.designTokens;
  // O clique num trecho acima do link, mas sem link próprio, chega aqui e abre o card do mesmo jeito.
  const action = onClick ?? (to ? () => navigate(to) : undefined);
  const isClickable = Boolean(action) || hoverable;

  return (
    <Box
      onClick={action}
      sx={{
        flex,
        bgcolor: "rgba(255,255,255,0.03)",
        p: dtSpacing.cardPadding,
        borderRadius: dtRadius,
        border: 1,
        borderColor: "divider",
        transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
        cursor: isClickable ? "pointer" : "default",
        position: "relative",
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        ...(isClickable && {
          "&:hover": {
            bgcolor: "rgba(255, 68, 0, 0.08)",
            borderColor: "rgba(255, 68, 0, 0.4)",
            transform: action ? "translateX(4px)" : "none",
          },
        }),
        ...(to && LINK_OVERLAY_CONTAINER_SX),
        ...sx,
      }}
    >
      {children}
      {to && <LinkOverlay to={to} />}
    </Box>
  );
};
