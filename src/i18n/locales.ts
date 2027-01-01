/** Idiomas dos nomes do jogo. `code` é o da API (?lang=) e do atributo lang; `path`, o primeiro trecho do endereço. */
export const LOCALES = [
  { code: "pt-BR", path: "pt-br", label: "Português (Brasil)" },
  { code: "en", path: "en", label: "English" },
  { code: "es", path: "es", label: "Español" },
  { code: "fr", path: "fr", label: "Français" },
  { code: "de", path: "de", label: "Deutsch" },
  { code: "pl", path: "pl", label: "Polski" },
  { code: "ru", path: "ru", label: "Русский" },
  { code: "ja", path: "ja", label: "日本語" },
  { code: "ko", path: "ko", label: "한국어" },
  { code: "zh", path: "zh", label: "中文" },
] as const;

export type Locale = (typeof LOCALES)[number];

/** O idioma da interface, e o de quem chega por um endereço sem idioma e nunca escolheu outro. */
export const DEFAULT_LOCALE: Locale = LOCALES[0];

export function localeOfCode(code: string | null | undefined): Locale | undefined {
  return LOCALES.find((locale) => locale.code === code);
}

/** Separa o idioma do resto do endereço; `base` é a do Vite. `rest` começa sempre com "/". */
export function splitLocale(pathname: string, base: string): { locale: Locale | undefined; rest: string } {
  const prefix = base.replace(/\/$/, "");
  const path = prefix && (pathname === prefix || pathname.startsWith(`${prefix}/`)) ? pathname.slice(prefix.length) : pathname;
  const [, first = "", ...others] = path.split("/");
  const locale = LOCALES.find((known) => known.path === first.toLowerCase());
  return { locale, rest: locale ? `/${others.join("/")}` : path || "/" };
}

/** O endereço de uma tela num idioma. */
export function localePath(locale: Locale, rest: string, base: string): string {
  return `${base.replace(/\/$/, "")}/${locale.path}${rest}`;
}

/** Leituras de conteúdo de um jogo, que aceitam ?lang=: GET e os POST que só levam a consulta no corpo. */
export function isLocalizedRead(method: string, path: string): boolean {
  const [route] = path.split("?");
  if (!/^\/games\/[^/]+\/./.test(route)) return false;
  return method === "GET" || (method === "POST" && /\/(query|rules|gathering-plan)$/.test(route));
}

export function withLang(path: string, code: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}lang=${code}`;
}
