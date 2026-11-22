import type { ReactNode } from "react";
import { Box, Divider, Stack } from "@mui/material";

/**
 * Conteúdo de uma aba das configurações do jogo: o meio rola e a barra de baixo (avisos e Salvar) fica sempre
 * à vista. As abas ficam fixas em cima, fora daqui.
 */
export function SettingsTabFrame({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  return (
    <Stack sx={{ flex: 1, minHeight: 0 }}>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", pr: 0.5, py: 2 }}>{children}</Box>
      <Divider />
      <Stack spacing={1} sx={{ pt: 1.5 }}>
        {footer}
      </Stack>
    </Stack>
  );
}
