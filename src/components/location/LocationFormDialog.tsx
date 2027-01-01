import { useState } from "react";
import { Alert, Autocomplete, Button, CircularProgress, Grid, Stack, Tab, Tabs, TextField } from "@mui/material";
import type { LocationDocument } from "../../api/content";
import { useContentSave } from "../common/contentForm";
import { TabLabel } from "../common/formLayout";
import { EditOriginal } from "../common/EditOriginal";
import { StyledDialog } from "../common/StyledDialog";
import { LocationAttachments } from "./LocationAttachments";
import { attachmentRows, attachmentUploads, LOCATION_TYPE_LABELS, LOCATION_TYPES, NO_ATTACHMENT_CHANGES } from "./locationLabels";

interface LocationFormDialogProps {
  gameId: string;
  location: LocationDocument;
  onClose: () => void;
}

/**
 * Edita a apresentação de um local: nome, tipo e textos numa aba, anexos na outra. Mapa, área, categorias, eventos e o local que o
 * contém são do editor do mapa e voltam como estavam, porque o PUT substitui o documento inteiro.
 */
export function LocationFormDialog(props: LocationFormDialogProps) {
  return (
    <EditOriginal gameId={props.gameId} resource="locations" document={props.location} onClose={props.onClose}>
      {(location) => <LocationFormFields {...props} location={location ?? props.location} />}
    </EditOriginal>
  );
}

function LocationFormFields({ gameId, location, onClose }: LocationFormDialogProps) {
  const [name, setName] = useState(location.name ?? "");
  const [locationType, setLocationType] = useState(location.locationType ?? "region");
  const [summary, setSummary] = useState(location.summary ?? "");
  const [description, setDescription] = useState(location.description ?? "");
  const [attachments, setAttachments] = useState(NO_ATTACHMENT_CHANGES);
  const [tab, setTab] = useState<"data" | "attachments">("data");
  const { save, saving, error } = useContentSave(gameId, "locations", false);

  const valid = name.trim() !== "" && locationType.trim() !== "";

  const attachmentCount = attachmentRows(location.media, attachments).filter(({ removed }) => !removed).length;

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
      attachmentUploads(location.media, attachments),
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
      subHeader={
        <Tabs value={tab} onChange={(_, value: typeof tab) => setTab(value)}>
          <Tab value="data" label={<TabLabel label="Dados" invalid={!valid} />} sx={{ textTransform: "none" }} />
          <Tab value="attachments" label={<TabLabel label="Anexos" count={attachmentCount} invalid={false} />} sx={{ textTransform: "none" }} />
        </Tabs>
      }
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
      {/* Altura mínima para o diálogo não pular ao trocar de aba. */}
      <Stack spacing={2.5} sx={{ minHeight: 360 }}>
        {tab === "attachments" && <LocationAttachments media={location.media} changes={attachments} onChange={setAttachments} />}
        {tab === "data" && (
          <>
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
          </>
        )}

        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </StyledDialog>
  );
}
