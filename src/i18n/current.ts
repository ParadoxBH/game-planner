import { DEFAULT_LOCALE, localeOfCode, localePath, splitLocale, type Locale } from "./locales";

const STORAGE_KEY = "locale";
const BASE = import.meta.env.BASE_URL;

function saved(): Locale | undefined {
  try {
    return localeOfCode(localStorage.getItem(STORAGE_KEY));
  } catch {
    return undefined;
  }
}

/**
 * Lê o idioma do endereço e, quando falta, o acrescenta, sem entrada nova no histórico. Não olha o idioma do
 * navegador de propósito: o robô do Google navega em inglês, e todo endereço sem idioma viraria /en/ para ele.
 */
function start(): Locale {
  if (typeof document === "undefined") return DEFAULT_LOCALE;
  const { pathname, search, hash } = window.location;
  // Links antigos do HashRouter (/#/game/x) viram o caminho de verdade (/game/x).
  const legacy = hash.startsWith("#/");
  const { locale: inPath, rest } = splitLocale(pathname, BASE);
  const locale = inPath ?? saved() ?? DEFAULT_LOCALE;
  const address = localePath(locale, legacy ? hash.slice(1) : rest + search + hash, BASE);
  if (address !== pathname + search + hash) window.history.replaceState(null, "", address);

  document.documentElement.lang = locale.code;
  if (locale !== DEFAULT_LOCALE) {
    // A interface ainda só existe em português: a página mista não deve ir para os buscadores.
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.append(robots);
  }
  return locale;
}

/** O idioma desta página. Não muda enquanto ela está aberta: trocar recarrega, e o cache da API é de um idioma só. */
export const LOCALE = start();

/** Base dos endereços do app, com o idioma: "/pt-br/" em produção. Arquivo público continua em BASE_URL. */
export const APP_BASE = localePath(LOCALE, "/", BASE);

/** Guarda a escolha e reabre a tela atual no outro idioma. */
export function switchLocale(locale: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale.code);
  } catch {
    // Sem armazenamento, vale só o endereço.
  }
  const { pathname, search, hash } = window.location;
  window.location.assign(localePath(locale, splitLocale(pathname, BASE).rest + search + hash, BASE));
}
