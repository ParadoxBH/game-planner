import { useMemo, useState } from "react";
import { Alert, Button, CircularProgress, MenuItem, Stack, TextField } from "@mui/material";
import { Save } from "@mui/icons-material";
import { MAX_PAGE_SIZE, type MapDocument, type MapMarker } from "../../api/content";
import { and } from "../../api/query";
import { useContentList, useMapMarkers, useSpawnRules } from "../../api/useContent";
import { DEFAULT_SCOPE, layoutAttributeKeys } from "../../domain/mapLayout/layout";
import { MapLayoutPanel } from "../map/MapLayoutPanel";
import { useMapLayoutDraft, type PreviewOccupant } from "../map/useMapLayoutDraft";
import { SettingsTabFrame } from "./SettingsTabFrame";

const NO_FILTER = and();

/**
 * Aba "Layout do mapa" das configurações do jogo: o layout padrão do filtro, que vale para todo mapa sem layout
 * próprio. A pré-visualização usa os ocupantes de um mapa escolhido aqui.
 */
export function GameLayoutTab({ gameId }: { gameId: string }) {
  const draft = useMapLayoutDraft(gameId, DEFAULT_SCOPE);
  const maps = useContentList<MapDocument>(gameId, "maps", { size: MAX_PAGE_SIZE, sort: "name" });
  const [chosenMap, setChosenMap] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const mapList = maps.data?.content ?? [];
  const previewMap = mapList.find((map) => map.extId === chosenMap) ?? mapList[0];

  const keys = useMemo(() => layoutAttributeKeys(draft.saved?.nodes), [draft.saved]);
  const markers = useMapMarkers(gameId, previewMap?.extId, NO_FILTER, keys);
  const rules = useSpawnRules(gameId, previewMap?.extId, keys, true);
  const occupants = useMemo(() => {
    const unique = new Map<string, PreviewOccupant>();
    [...(markers.data?.content ?? []), ...((rules.data?.content ?? []) as unknown as MapMarker[])].forEach((marker) =>
      (marker.occupants ?? []).forEach((occupant) => {
        if (!unique.has(occupant.extId)) unique.set(occupant.extId, occupant);
      }),
    );
    return [...unique.values()];
  }, [markers.data, rules.data]);

  const save = async () => {
    setSavedOk(false);
    if (await draft.save()) setSavedOk(true);
  };

  const footer = (
    <>
      {savedOk && !draft.dirty && <Alert severity="success">Layout do jogo salvo.</Alert>}
      <Stack direction="row" justifyContent="flex-end">
        <Button
          variant="contained"
          startIcon={draft.saving ? <CircularProgress size={16} color="inherit" /> : <Save />}
          onClick={save}
          disabled={!draft.dirty || draft.saving}
          sx={{ textTransform: "none" }}
        >
          Salvar layout
        </Button>
      </Stack>
    </>
  );

  return (
    <SettingsTabFrame footer={footer}>
      <MapLayoutPanel
        gameId={gameId}
        draft={draft}
        occupants={occupants}
        previewName={previewMap?.name ?? "nenhum mapa"}
        previewControl={
          mapList.length > 1 && (
            <TextField
              select
              size="small"
              label="Pré-visualizar com o mapa"
              value={previewMap?.extId ?? ""}
              onChange={(event) => setChosenMap(event.target.value)}
              sx={{ maxWidth: 320 }}
            >
              {mapList.map((map) => (
                <MenuItem key={map.extId} value={map.extId}>
                  {map.name}
                </MenuItem>
              ))}
            </TextField>
          )
        }
      />
    </SettingsTabFrame>
  );
}
