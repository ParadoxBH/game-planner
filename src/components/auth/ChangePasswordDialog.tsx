import { useState, type FormEvent } from "react";
import { Alert, Button, Stack, TextField } from "@mui/material";
import { Key } from "@mui/icons-material";
import { StyledDialog } from "../common/StyledDialog";
import { useChangePassword } from "../../api/useAuth";

const MIN_LENGTH = 10;

/**
 * Trocar a senha da conta ativa. O backend encerra as sessões de todos os outros aparelhos;
 * este continua logado com os tokens novos.
 */
export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const changePassword = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  const close = () => {
    setCurrent("");
    setNext("");
    setConfirm("");
    changePassword.reset();
    onClose();
  };

  const tooShort = next.length > 0 && next.length < MIN_LENGTH;
  const mismatch = confirm.length > 0 && confirm !== next;
  const canSubmit = current && next.length >= MIN_LENGTH && confirm === next && !changePassword.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    changePassword.mutate({ currentPassword: current, newPassword: next });
  };

  return (
    <StyledDialog
      open={open}
      onClose={close}
      modal
      maxWidth="xs"
      title="Trocar senha"
      startIcon={<Key />}
      actions={
        changePassword.isSuccess ? (
          <Button variant="contained" onClick={close}>
            Fechar
          </Button>
        ) : (
          <>
            <Button onClick={close}>Cancelar</Button>
            <Button variant="contained" type="submit" form="change-password" disabled={!canSubmit}>
              Trocar senha
            </Button>
          </>
        )
      }
    >
      {changePassword.isSuccess ? (
        <Alert severity="success">
          Senha trocada. Este navegador continua logado; os outros aparelhos precisam entrar de novo com a senha nova.
        </Alert>
      ) : (
        <Stack component="form" id="change-password" onSubmit={submit} spacing={2} sx={{ pt: 1 }}>
          {changePassword.error && <Alert severity="error">{changePassword.error.message}</Alert>}
          <TextField
            label="Senha atual"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            autoFocus
            fullWidth
          />
          <TextField
            label="Nova senha"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(event) => setNext(event.target.value)}
            error={tooShort}
            helperText={`Mínimo de ${MIN_LENGTH} caracteres`}
            fullWidth
          />
          <TextField
            label="Repita a nova senha"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            error={mismatch}
            helperText={mismatch ? "As senhas não são iguais" : " "}
            fullWidth
          />
          <Alert severity="info" variant="outlined">
            Ao trocar, todos os outros aparelhos e abas logados nesta conta saem.
          </Alert>
        </Stack>
      )}
    </StyledDialog>
  );
}
