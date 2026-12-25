import { useState } from "react";
import { Box, ButtonBase, Grid, IconButton, Stack, Typography } from "@mui/material";
import { ChevronLeft, ChevronRight } from "@mui/icons-material";
import { mediaUrl } from "../../api/references";
import { StyledDialog } from "../common/StyledDialog";
import type { LocationImage } from "./locationLabels";

interface LocationGalleryProps {
  name: string;
  images: LocationImage[];
}

/** Imagens do local em miniaturas; clicar abre a imagem grande, com ir e voltar (também pelas setas). */
export function LocationGallery({ name, images }: LocationGalleryProps) {
  const [open, setOpen] = useState<number | null>(null);
  const move = (step: number) =>
    setOpen((index) => (index === null ? null : (index + step + images.length) % images.length));
  const several = images.length > 1;
  const current = open === null ? undefined : images[open];
  const describe = (image: LocationImage, index: number) => `${image.label} de ${name}, imagem ${index + 1}`;

  return (
    <>
      <Grid container spacing={1}>
        {images.map((image, index) => (
          <Grid size={{ xs: 6, sm: 4, lg: 3 }} key={image.mediaId}>
            <ButtonBase
              onClick={() => setOpen(index)}
              aria-label={`Abrir ${describe(image, index)}`}
              sx={{ position: "relative", width: "100%", borderRadius: 1, overflow: "hidden", border: 1, borderColor: "divider" }}
            >
              <Box
                component="img"
                src={mediaUrl(image.mediaId, "thumb")}
                alt={describe(image, index)}
                loading="lazy"
                sx={{
                  width: "100%",
                  aspectRatio: "16 / 9",
                  // O ícone é quadrado: cortado em 16:9, perderia o topo e a base.
                  objectFit: image.usage === "icon" ? "contain" : "cover",
                  display: "block",
                }}
              />
              <Typography
                variant="caption"
                sx={{ position: "absolute", left: 6, bottom: 6, px: 0.75, borderRadius: 0.5, color: "common.white", bgcolor: "rgba(0, 0, 0, 0.7)" }}
              >
                {image.label}
              </Typography>
            </ButtonBase>
            {image.description && (
              <Typography variant="caption" color="text.secondary" noWrap title={image.description} sx={{ display: "block", mt: 0.5 }}>
                {image.description}
              </Typography>
            )}
          </Grid>
        ))}
      </Grid>

      {open !== null && current && (
        <StyledDialog
          open
          onClose={() => setOpen(null)}
          title={name}
          maxWidth="lg"
          subTitle={
            <Typography variant="caption" color="text.secondary">
              {[current.label, several && `${open + 1} de ${images.length}`].filter(Boolean).join(" · ")}
            </Typography>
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
              src={mediaUrl(current.mediaId, "full")}
              alt={describe(current, open)}
              // Ícones costumam ser pequenos: abertos, ganham um tamanho mínimo para de fato ampliar.
              sx={{ flex: "0 1 auto", minWidth: current.usage === "icon" ? "min(384px, 70%)" : 0, maxWidth: "100%", maxHeight: "70vh", objectFit: "contain" }}
            />
            {several && (
              <IconButton aria-label="Próxima imagem" onClick={() => move(1)}>
                <ChevronRight />
              </IconButton>
            )}
          </Stack>
          {current.description && (
            <Typography variant="body2" sx={{ mt: 2, textAlign: "center", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
              {current.description}
            </Typography>
          )}
        </StyledDialog>
      )}
    </>
  );
}
