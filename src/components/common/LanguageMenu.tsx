import { useState } from "react";
import { IconButton, ListItemText, Menu, MenuItem, Tooltip } from "@mui/material";
import { Translate } from "@mui/icons-material";
import { useTranslatedLocales } from "../../api/useContent";
import { LOCALE, switchLocale } from "../../i18n/current";
import { DEFAULT_LOCALE, LOCALES } from "../../i18n/locales";

/** Troca o idioma dos nomes do jogo. Só mostra os que ele tem; sem nenhum, aparece apenas para voltar ao português. */
export function LanguageMenu({ gameId }: { gameId: string | null }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const translated = useTranslatedLocales(gameId ?? undefined).data ?? [];
  const options = LOCALES.filter(
    (locale) => locale === DEFAULT_LOCALE || locale === LOCALE || translated.some(({ locale: code }) => code === locale.code),
  );
  if (options.length < 2) return null;

  return (
    <>
      <Tooltip title={`Idioma dos nomes: ${LOCALE.label}`}>
        <IconButton color="inherit" aria-label="Idioma dos nomes" onClick={(event) => setAnchor(event.currentTarget)}>
          <Translate />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {options.map((locale) => (
          <MenuItem key={locale.code} lang={locale.code} selected={locale === LOCALE} onClick={() => switchLocale(locale)}>
            <ListItemText primary={locale.label} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
