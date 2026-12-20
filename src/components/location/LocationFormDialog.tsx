import { useEffect, useState } from "react";
import { Alert, Autocomplete, Box, Button, CircularProgress, Grid, Stack, TextField } from "@mui/material";
import { AddPhotoAlternate, DeleteOutline, Undo } from "@mui/icons-material";
import type { LocationDocument } from "../../api/content";
import { currentMedia, mediaUrl } from "../../api/references";
import { type ImageUpload, useContentSave } from "../common/contentForm";
import { FormSection } from "../common/formLayout";
import { IconUploadField } from "../common/IconUploadField";
import { StyledDialog } from "../common/StyledDialog";
import { LOCATION_TYPE_LABELS, LOCATION_TYPES } from "./locationLabels";

const THUMB_SX = { width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block", borderRadius: 1 } as const;

/** Prévia de um arquivo ainda não enviado; data URL pelo mesmo motivo do IconUploadField. */
function FilePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const reader = new FileReader();
    reader.onload = () => setUrl(String(reader.result));
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);
  return url ? <Box component="img" src={url} alt={file.name} sx={THUMB_SX} /> : <Box sx={{ ...THUMB_SX, bgcolor: "action.hover" }} />;
}

/** Ícone ou banner no formulário: o arquivo novo e se a imagem atual sai ao salvar. */
interface SingleImage {
  file: File | null;
  removed: boolean;
}

const UNCHANGED: SingleImage = { file: null, removed: false };

interface LocationFormDialogProps {
  gameId: string;
  location: LocationDocument;
  onClose: () => void;
}

/**
 * Edita a apresentação de um local: imagens, nome, tipo e textos. Mapa, área, categorias, eventos e o local que o
 * contém são do editor do mapa e voltam como estavam, porque o PUT substitui o documento inteiro.
 */
export function LocationFormDialog({ gameId, location, onClose }: LocationFormDialogProps) {
  const [name, setName] = useState(location.name ?? "");
  const [locationType, setLocationType] = useState(location.locationType ?? "region");
  const [summary, setSummary] = useState(location.summary ?? "");
  const [description, setDescription] = useState(location.description ?? "");
  const [icon, setIcon] = useState<SingleImage>(UNCHANGED);
  const [banner, setBanner] = useState<SingleImage>(UNCHANGED);
  const [added, setAdded] = useState<{ id: number; file: File }[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const { save, saving, error } = useContentSave(gameId, "locations", false);

  const gallery = location.media.filter((link) => link.usage === "screenshot");
  const valid = name.trim() !== "" && locationType.trim() !== "";

  const single = (usage: "icon" | "banner", image: SingleImage): ImageUpload => ({
    file: image.file,
    usage,
    remove: image.removed ? location.media.filter((link) => link.usage === usage) : undefined,
  });
  const currentOf = (usage: "icon" | "banner", image: SingleImage) => (image.removed ? null : currentMedia(location.media, usage));

  const addFiles = (files: File[]) =>
    setAdded((current) => {
      const next = (current.at(-1)?.id ?? 0) + 1;
      return [...current, ...files.map((file, index) => ({ id: next + index, file }))];
    });

  const submit = async () => {
    const saved = await save(
      location.extId,
      {
        extId: location.extId,
        name: name.trim(),
        summary: summary.trim() || null,
        description: description.trim() || null,
        locationType: locationType.trim(),
        parent: location.parent,
        map: location.map,
        area: location.area,
        categories: location.categories,
        events: location.events,
      },
      [
        single("icon", icon),
        single("banner", banner),
        { file: null, usage: "screenshot", remove: gallery.filter((link) => removedIds.includes(link.mediaId)) },
        ...added.map(({ file }): ImageUpload => ({ file, usage: "screenshot" })),
      ],
    );
    if (saved) onClose();
  };

  return (
    <StyledDialog
      open
      modal
      onClose={saving ? () => undefined : onClose}
      title={`Editar ${location.name ?? location.extId}`}
      maxWidth="md"
      actions={
        <>
          <Button onClick={onClose} disabled={saving} sx={{ textTransform: "none" }}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={submit}
            disabled={!valid || saving}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}
            sx={{ textTransform: "none" }}
          >
            Salvar
          </Button>
        </>
      }
    >
      <Stack spacing={2.5}>
        <FormSection
          title="Imagens do local"
          action={
            <Button component="label" size="small" startIcon={<AddPhotoAlternate />} sx={{ textTransform: "none" }}>
              Adicionar imagens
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
          }
        />
        {(gallery.length > 0 || added.length > 0) && (
          <Grid container spacing={1}>
            {gallery.map(({ mediaId }) => {
              const removed = removedIds.includes(mediaId);
              return (
                <Grid size={{ xs: 6, sm: 4 }} key={mediaId}>
                  <Box component="img" src={mediaUrl(mediaId, "thumb")} alt="Imagem do local" sx={{ ...THUMB_SX, opacity: removed ? 0.3 : 1 }} />
                  <Button
                    size="small"
                    color={removed ? "inherit" : "error"}
                    startIcon={removed ? <Undo /> : <DeleteOutline />}
                    onClick={() =>
                      setRemovedIds((current) => (removed ? current.filter((id) => id !== mediaId) : [...current, mediaId]))
                    }
                    sx={{ textTransform: "none" }}
                  >
                    {removed ? "Manter" : "Remover"}
                  </Button>
                </Grid>
              );
            })}
            {added.map(({ id, file }) => (
              <Grid size={{ xs: 6, sm: 4 }} key={id}>
                <FilePreview file={file} />
                <Button
                  size="small"
                  color="error"
                  startIcon={<DeleteOutline />}
                  onClick={() => setAdded((current) => current.filter((image) => image.id !== id))}
                  sx={{ textTransform: "none" }}
                >
                  Remover
                </Button>
              </Grid>
            ))}
          </Grid>
        )}

        <FormSection title="Ícone e banner" />
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 5 }}>
            <IconUploadField
              currentMediaId={currentOf("icon", icon)}
              kind="location"
              file={icon.file}
              onChange={(file) => setIcon({ file, removed: false })}
              onRemove={() => setIcon((current) => ({ file: null, removed: !current.file }))}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 7 }}>
            <IconUploadField
              wide
              noun="banner"
              currentMediaId={currentOf("banner", banner)}
              kind="location"
              file={banner.file}
              onChange={(file) => setBanner({ file, removed: false })}
              onRemove={() => setBanner((current) => ({ file: null, removed: !current.file }))}
            />
          </Grid>
        </Grid>

        <FormSection title="Dados" />
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField label="Nome" value={name} onChange={(event) => setName(event.target.value)} required fullWidth />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Autocomplete
              freeSolo
              options={LOCATION_TYPES}
              getOptionLabel={(option) => LOCATION_TYPE_LABELS[option] ?? option}
              value={locationType}
              onChange={(_, value) => setLocationType(value ?? "")}
              onInputChange={(_, value, reason) => {
                if (reason === "input") setLocationType(value);
              }}
              renderInput={(params) => <TextField {...params} label="Tipo do local" required />}
            />
          </Grid>
        </Grid>
        <TextField
          label="Resumo"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          helperText="Frase curta que aparece no card do local."
          fullWidth
        />
        <TextField
          label="Descrição"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          helperText="Dicas para os jogadores: como encontrar, o que levar, perigos..."
          multiline
          minRows={4}
          fullWidth
        />

        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </StyledDialog>
  );
}
