import { Grid, Stack } from "@mui/material";
import type { ReactNode } from "react";
import React from "react";
import { usePlatform } from "../../hooks/usePlatform";
import { THIN_SCROLLBAR } from "../../theme/thinScrollbar";

interface DetainContainerProps {
  children?: ReactNode;
  /** Largura do painel da esquerda no computador. */
  sideWidth?: number;
  /** A altura da coluna da direita vira medida (100cqh) para o cartão dentro dela rolar o próprio conteúdo. */
  fitItems?: boolean;
}

export function DetainContainer({ children, sideWidth = 300, fitItems = false }: DetainContainerProps) {
  const childrenArray = React.Children.toArray(children);
  const detain = childrenArray[0];
  const others = childrenArray.slice(1);
  const { isMobile } = usePlatform();

  return (
    <Stack 
      direction={isMobile ? "column" : "row"} 
      spacing={isMobile ? 1 : 2} 
      flex={1} 
      sx={{ 
        overflowX: "hidden", 
        overflowY: isMobile ? "visible" : "hidden",
        minHeight: 0
      }}
    >
      <Stack
        spacing={2}
        sx={isMobile ? undefined : {
          overflowY: "auto",
          overflowX: "hidden",
          ...THIN_SCROLLBAR,
          maxWidth: sideWidth,
          minWidth: sideWidth,
        }}
      >
        {detain}
      </Stack>
      <Stack 
        spacing={2} 
        overflow={isMobile ? "visible" : "auto"} 
        flex={1}
        sx={{ minWidth: 0, ...THIN_SCROLLBAR, containerType: fitItems && !isMobile ? "size" : undefined }}
      >
        <Grid container spacing={1}>
          {others}
        </Grid>
      </Stack>
    </Stack>
  );
}
