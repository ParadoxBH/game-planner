import { useState } from "react";
import { Button, Chip, Stack, TextField, Typography } from "@mui/material";
import { levelRangeError, levelRangeGroups } from "../../domain/mapLayout/layout";
import { StyledDialog } from "../common/StyledDialog";
import type { MacroDialogProps } from "./layoutMacros";


/** Macro "faixas de nível": do menor ao maior nível, um grupo a cada N níveis. */
export function LevelRangeMacroDialog({ targetName, onClose, onApply }: MacroDialogProps) {
  const [min, setMin] = useState("1");
  const [max, setMax] = useState("10");
  const [perGroup, setPerGroup] = useState("2");
  const macro = { min: Number(min), max: Number(max), perGroup: Number(perGroup) };
  const filled = min.trim() !== "" && max.trim() !== "" && perGroup.trim() !== "";
  const error = filled ? levelRangeError(macro) : "Preencha os três números.";
  const preview = error ? [] : levelRangeGroups(macro);

  return (
    <StyledDialog
      open
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      title="Macro: faixas de nível"
      actions={
        <>
          <Button onClick={onClose} sx={{ textTransform: "none" }}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={Boolean(error)}
            onClick={() => onApply(preview)}
            sx={{ textTransform: "none" }}
          >
            Criar {preview.length} grupo(s)
          </Button>
        </>
      }
    >
      <Stack spacing={2}>
        <Typography variant="body2" color="text.secondary">
          Um grupo a cada N níveis, em ordem crescente, cada um com a regra de faixa de nível, dentro de{" "}
          <strong>{targetName}</strong>.
        </Typography>
        <Stack direction="row" spacing={1}>
          <TextField size="small" type="number" label="Menor nível" value={min} onChange={(event) => setMin(event.target.value)} />
          <TextField size="small" type="number" label="Maior nível" value={max} onChange={(event) => setMax(event.target.value)} />
          <TextField
            size="small"
            type="number"
            label="Níveis por grupo"
            value={perGroup}
            onChange={(event) => setPerGroup(event.target.value)}
          />
        </Stack>
        {error ? (
          <Typography variant="caption" color="error">
            {error}
          </Typography>
        ) : (
          <Stack direction="row" flexWrap="wrap" gap={0.5}>
            {preview.map((group) => (
              <Chip key={group.id} size="small" label={group.label} />
            ))}
          </Stack>
        )}
      </Stack>
    </StyledDialog>
  );
}
