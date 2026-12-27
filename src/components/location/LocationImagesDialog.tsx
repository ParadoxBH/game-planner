import { useState } from "react";
import { Alert, Box, Button, CircularProgress, IconButton, MenuItem, Paper, Stack, TextField, Tooltip, Typography } from "@mui/material";
import { CloudUpload, DeleteOutline } from "@mui/icons-material";
import type { MediaUsage } from "../../api/content";
import { mediaUrl } from "../../api/references";
import { FilePreview } from "../common/FilePreview";
import { StyledDialog } from "../common/StyledDialog";
import { LOCATION_IMAGE_USAGES, MAX_IMAGE_DESCRIPTION, type LocationImageDraft } from "./locationLabels";

const PREVIEW_SX = { width: "100%", height: "100%", objectFit: "contain", display: "block" } as const;

interface LocationImagesDialogProps {
  title: string;
  submitLabel: string;
  /** Imagem a editar: sem escolher arquivo, só tipo e descrição. Ausente, o diálogo adiciona imagens. */
  editing?: LocationImageDraft;
  saving?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (images: LocationImageDraft[]) => void;
}

/**
 * Anexa imagens a um local: escolhe ou arrasta os arquivos e dá a cada um o tipo e a descrição. Só devolve o que foi
 * preenchido; quem abre decide se envia na hora ou junto com o formulário. Montado só enquanto aberto.
 */
export function LocationImagesDialog({ title, submitLabel, editing, saving = false, error, onClose, onSubmit }: LocationImagesDialogProps) {
  const [images, setImages] = useState<LocationImageDraft[]>(editing ? [editing] : []);
  const [dragging, setDragging] = useState(false);

  const addFiles = (files: File[]) =>
    setImages((current) => [
      ...current,
      ...files
        .filter((file) => file.type.startsWith("image/"))
        .map((file): LocationImageDraft => ({ id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, file, mediaId: null, usage: "screenshot", description: "" })),
    ]);
  const change = (id: string, values: Partial<LocationImageDraft>) =>
    setImages((current) => current.map((image) => (image.id === id ? { ...image, ...values } : image)));

  return (
    <StyledDialog
      open
      modal
      maxWidth="md"
      onClose={saving ? () => undefined : onClose}
      title={title}
      actions={
        <>
          <Button onClick={onClose} disabled={saving} sx={{ textTransform: "none" }}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={saving || images.length === 0}
            onClick={() => onSubmit(images.map((image) => ({ ...image, description: image.description.trim() })))}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}
            sx={{ textTransform: "none" }}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <Stack spacing={2}>
        {!editing && (
          <Button
            component="label"
            variant="outlined"
            disabled={saving}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (!saving) addFiles(Array.from(event.dataTransfer.files));
            }}
            sx={{
              textTransform: "none",
              borderStyle: "dashed",
              flexDirection: "column",
              gap: 0.5,
              py: images.length > 0 ? 1.5 : 5,
              bgcolor: dragging ? "action.hover" : undefined,
            }}
          >
            <CloudUpload />
            {images.length > 0 ? "Escolher mais imagens" : "Escolher imagens ou arrastar para cá"}
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(event) => {
                addFiles(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
          </Button>
        )}

        {images.map((image) => (
          <Paper key={image.id} variant="outlined" sx={{ p: 1.5 }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Box sx={{ width: { xs: "100%", sm: 220 }, height: 150, flexShrink: 0, borderRadius: 1, overflow: "hidden", bgcolor: "action.hover" }}>
                {image.file ? (
                  <FilePreview file={image.file} sx={PREVIEW_SX} />
                ) : (
                  image.mediaId && <Box component="img" src={mediaUrl(image.mediaId, "thumb")} alt="Imagem do local" sx={PREVIEW_SX} />
                )}
              </Box>
              <Stack spacing={1.5} sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={1} alignItems="flex-start">
                  <TextField
                    select
                    size="small"
                    label="Tipo da imagem"
                    value={image.usage}
                    disabled={saving}
                    onChange={(event) => change(image.id, { usage: event.target.value as MediaUsage })}
                    helperText={LOCATION_IMAGE_USAGES.find(({ usage }) => usage === image.usage)?.hint}
                    fullWidth
                  >
                    {LOCATION_IMAGE_USAGES.map(({ usage, label }) => (
                      <MenuItem key={usage} value={usage}>
                        {label}
                      </MenuItem>
                    ))}
                  </TextField>
                  {!editing && (
                    <Tooltip title="Tirar da lista">
                      <span>
                        <IconButton
                          aria-label={`Tirar ${image.file?.name ?? "imagem"} da lista`}
                          color="error"
                          disabled={saving}
                          onClick={() => setImages((current) => current.filter(({ id }) => id !== image.id))}
                        >
                          <DeleteOutline />
                        </IconButton>
                      </span>
                    </Tooltip>
                  )}
                </Stack>
                <TextField
                  size="small"
                  label="Descrição"
                  placeholder="O que a imagem mostra, dicas..."
                  value={image.description}
                  disabled={saving}
                  onChange={(event) => change(image.id, { description: event.target.value })}
                  slotProps={{ htmlInput: { maxLength: MAX_IMAGE_DESCRIPTION } }}
                  multiline
                  minRows={2}
                  maxRows={6}
                  fullWidth
                />
                {image.file && (
                  <Typography variant="caption" color="text.secondary" noWrap>
                    {image.file.name}
                  </Typography>
                )}
              </Stack>
            </Stack>
          </Paper>
        ))}

        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </StyledDialog>
  );
}
