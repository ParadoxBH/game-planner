import { useState } from "react";
import { Box, ButtonBase, Grid, IconButton, Stack, Typography } from "@mui/material";
import { ChevronLeft, ChevronRight } from "@mui/icons-material";
import { mediaUrl } from "../../api/references";
import { StyledDialog } from "../common/StyledDialog";

interface LocationGalleryProps {
  name: string;
  mediaIds: string[];
}

/** Imagens do local em miniaturas; clicar abre a imagem grande, com ir e voltar (também pelas setas). */
export function LocationGallery({ name, mediaIds }: LocationGalleryProps) {
  const [open, setOpen] = useState<number | null>(null);
  const move = (step: number) =>
    setOpen((current) => (current === null ? null : (current + step + mediaIds.length) % mediaIds.length));
  const several = mediaIds.length > 1;

  return (
    <>
      <Grid container spacing={1}>
        {mediaIds.map((mediaId, index) => (
          <Grid size={{ xs: 6, sm: 4, lg: 3 }} key={mediaId}>
            <ButtonBase
              onClick={() => setOpen(index)}
              aria-label={`Abrir imagem ${index + 1} de ${name}`}
              sx={{ width: "100%", borderRadius: 1, overflow: "hidden", border: 1, borderColor: "divider" }}
            >
              <Box
                component="img"
                src={mediaUrl(mediaId, "thumb")}
                alt={`${name}, imagem ${index + 1}`}
                loading="lazy"
                sx={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block" }}
              />
            </ButtonBase>
          </Grid>
        ))}
      </Grid>

      {open !== null && mediaIds[open] && (
        <StyledDialog
          open
          onClose={() => setOpen(null)}
          title={name}
          maxWidth="lg"
          subTitle={
            several ? (
              <Typography variant="caption" color="text.secondary">
                {open + 1} de {mediaIds.length}
              </Typography>
            ) : undefined
          }
          onKeyDown={(event) => {
            if (!several) return;
            if (event.key === "ArrowLeft") move(-1);
            if (event.key === "ArrowRight") move(1);
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="center">
            {several && (
              <IconButton aria-label="Imagem anterior" onClick={() => move(-1)}>
                <ChevronLeft />
              </IconButton>
            )}
            <Box
              component="img"
              src={mediaUrl(mediaIds[open], "full")}
              alt={`${name}, imagem ${open + 1}`}
              sx={{ flex: "0 1 auto", minWidth: 0, maxWidth: "100%", maxHeight: "70vh", objectFit: "contain" }}
            />
            {several && (
              <IconButton aria-label="Próxima imagem" onClick={() => move(1)}>
                <ChevronRight />
              </IconButton>
            )}
          </Stack>
        </StyledDialog>
      )}
    </>
  );
}
