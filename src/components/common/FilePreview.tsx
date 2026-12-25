import { useEffect, useState } from "react";
import { Box, type SxProps } from "@mui/material";

/** Prévia de uma imagem ainda não enviada; data URL pelo mesmo motivo do IconUploadField. */
export function FilePreview({ file, sx }: { file: File; sx: SxProps }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const reader = new FileReader();
    reader.onload = () => setUrl(String(reader.result));
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);
  return url ? <Box component="img" src={url} alt={file.name} sx={sx} /> : <Box sx={[{ bgcolor: "action.hover" }, sx as object]} />;
}
