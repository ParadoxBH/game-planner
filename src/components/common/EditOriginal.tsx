import type { ReactNode } from "react";
import { Alert, CircularProgress, Stack } from "@mui/material";
import { describeError } from "./contentForm";
import type { ContentResource } from "../../api/content";
import { useOriginalDocument } from "../../api/useContent";
import { StyledDialog } from "./StyledDialog";

interface EditOriginalProps<T> {
  gameId: string;
  resource: ContentResource;
  /** O documento como está na tela, talvez traduzido; null, criando. */
  document: T | null;
  onClose: () => void;
  children: (original: T | null) => ReactNode;
}

/**
 * Abre um formulário com o documento no texto original. O da tela vem no idioma dela, e salvar troca o documento
 * inteiro: editar a partir dele gravaria a tradução por cima do original.
 */
export function EditOriginal<T extends { extId: string }>({ gameId, resource, document, onClose, children }: EditOriginalProps<T>) {
  const original = useOriginalDocument<T>(gameId, resource, document?.extId);
  if (!document) return <>{children(null)}</>;
  if (original.data) return <>{children(original.data)}</>;
  return (
    <StyledDialog open modal onClose={onClose} title="Abrindo..." maxWidth="sm">
      <Stack alignItems="center" sx={{ py: 6 }}>
        {original.isError ? <Alert severity="error">{describeError(original.error)}</Alert> : <CircularProgress color="primary" />}
      </Stack>
    </StyledDialog>
  );
}
