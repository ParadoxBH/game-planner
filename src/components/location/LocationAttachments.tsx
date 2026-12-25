import { useState } from "react";
import { Box, Button, ButtonBase, Chip, Grid, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import { AddPhotoAlternate, DeleteOutline, Edit, Undo } from "@mui/icons-material";
import type { MediaLink } from "../../api/content";
import { mediaUrl } from "../../api/references";
import { FilePreview } from "../common/FilePreview";
import { attachmentRows, imageUsageLabel, type AttachmentChanges, type LocationImageDraft } from "./locationLabels";
import { LocationImagesDialog } from "./LocationImagesDialog";

interface LocationAttachmentsProps {
  media: MediaLink[];
  changes: AttachmentChanges;
  onChange: (changes: AttachmentChanges) => void;
}

/** Aba Anexos do formulário: ícone, banner e as demais imagens juntos. Nada é enviado aqui, só ao salvar. */
export function LocationAttachments({ media, changes, onChange }: LocationAttachmentsProps) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<LocationImageDraft | null>(null);
  const rows = attachmentRows(media, changes);

  const applyEdit = (image: LocationImageDraft) => {
    onChange(
      image.file
        ? { ...changes, added: changes.added.map((other) => (other.id === image.id ? image : other)) }
        : { ...changes, edited: { ...changes.edited, [image.id]: image } },
    );
    setEditing(null);
  };
  const toggleRemoved = (image: LocationImageDraft, removed: boolean) => {
    if (image.file) onChange({ ...changes, added: changes.added.filter(({ id }) => id !== image.id) });
    else onChange({ ...changes, removed: removed ? changes.removed.filter((id) => id !== image.id) : [...changes.removed, image.id] });
  };

  return (
    <Stack spacing={2}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
        <Typography variant="body2" color="text.secondary">
          O que você mudar aqui é gravado ao salvar o local.
        </Typography>
        <Button variant="outlined" size="small" startIcon={<AddPhotoAlternate />} onClick={() => setAdding(true)} sx={{ textTransform: "none", flexShrink: 0 }}>
          Adicionar imagens
        </Button>
      </Stack>

      {rows.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", py: 5 }}>
          Este local ainda não tem anexos.
        </Typography>
      )}

      <Grid container spacing={1.5}>
        {rows.map(({ image, removed, replaced, changed }) => {
          const label = imageUsageLabel(image.usage);
          // Fora do fluxo, para uma imagem alta não esticar o cartão.
          const thumbSx = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: image.usage === "icon" ? "contain" : "cover", display: "block" } as const;
          return (
            <Grid size={{ xs: 12, sm: 6, md: 4 }} key={image.id}>
              <Paper variant="outlined" sx={{ height: "100%", overflow: "hidden", display: "flex", flexDirection: "column" }}>
                <ButtonBase
                  onClick={() => setEditing(image)}
                  disabled={removed}
                  aria-label={`Editar ${label}`}
                  sx={{ position: "relative", width: "100%", aspectRatio: "16 / 9", bgcolor: "action.hover", opacity: removed ? 0.3 : 1 }}
                >
                  {image.file ? (
                    <FilePreview file={image.file} sx={thumbSx} />
                  ) : (
                    <Box component="img" src={mediaUrl(image.mediaId!, "thumb")} alt={label} loading="lazy" sx={thumbSx} />
                  )}
                </ButtonBase>
                <Stack direction="row" alignItems="center" spacing={0.5} sx={{ pl: 1.5, pr: 0.5, pt: 0.5 }}>
                  <Typography variant="subtitle2" noWrap sx={{ flex: 1, textDecoration: removed ? "line-through" : undefined }}>
                    {label}
                  </Typography>
                  {removed ? (
                    <Chip size="small" color="error" variant="outlined" label="Será removida" />
                  ) : image.file ? (
                    <Chip size="small" color="primary" variant="outlined" label="Nova" />
                  ) : changed ? (
                    <Chip size="small" color="primary" variant="outlined" label="Alterada" />
                  ) : (
                    replaced && (
                      <Tooltip title={`Há um ${label.toLowerCase()} mais recente, que é o exibido.`}>
                        <Chip size="small" variant="outlined" label="Substituído" />
                      </Tooltip>
                    )
                  )}
                  {!removed && (
                    <Tooltip title="Editar tipo e descrição">
                      <IconButton size="small" aria-label={`Editar tipo e descrição de ${label}`} onClick={() => setEditing(image)}>
                        <Edit fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                  <Tooltip title={removed ? "Manter" : "Remover"}>
                    <IconButton
                      size="small"
                      color={removed ? "default" : "error"}
                      aria-label={`${removed ? "Manter" : "Remover"} ${label}`}
                      onClick={() => toggleRemoved(image, removed)}
                    >
                      {removed ? <Undo fontSize="small" /> : <DeleteOutline fontSize="small" />}
                    </IconButton>
                  </Tooltip>
                </Stack>
                <Typography
                  variant="caption"
                  color={image.description ? "text.secondary" : "text.disabled"}
                  sx={{ px: 1.5, pb: 1.25, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}
                >
                  {image.description || "Sem descrição"}
                </Typography>
              </Paper>
            </Grid>
          );
        })}
      </Grid>

      {adding && (
        <LocationImagesDialog
          title="Adicionar imagens"
          submitLabel="Adicionar"
          onClose={() => setAdding(false)}
          onSubmit={(images) => {
            onChange({ ...changes, added: [...changes.added, ...images] });
            setAdding(false);
          }}
        />
      )}
      {editing && (
        <LocationImagesDialog
          title="Editar imagem"
          submitLabel="Aplicar"
          editing={editing}
          onClose={() => setEditing(null)}
          onSubmit={([image]) => applyEdit(image)}
        />
      )}
    </Stack>
  );
}
