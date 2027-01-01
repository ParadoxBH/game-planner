import { describe, expect, it } from "vitest";
import { isLocalizedRead, localeOfCode, localePath, splitLocale, withLang } from "./locales";

describe("idioma no endereço", () => {
  it("separa o idioma do resto, com e sem base", () => {
    expect(splitLocale("/pt-br/game/farever", "/")).toMatchObject({ locale: { code: "pt-BR" }, rest: "/game/farever" });
    expect(splitLocale("/game-planner/ja/game/x", "/game-planner/")).toMatchObject({ locale: { code: "ja" }, rest: "/game/x" });
    expect(splitLocale("/PT-BR", "/")).toMatchObject({ locale: { code: "pt-BR" }, rest: "/" });
  });

  it("endereço sem idioma fica inteiro, e /br não é idioma", () => {
    expect(splitLocale("/game/farever", "/")).toEqual({ locale: undefined, rest: "/game/farever" });
    expect(splitLocale("/game-planner", "/game-planner/")).toEqual({ locale: undefined, rest: "/" });
    expect(splitLocale("/", "/")).toEqual({ locale: undefined, rest: "/" });
    expect(splitLocale("/br/game/x", "/")).toEqual({ locale: undefined, rest: "/br/game/x" });
  });

  it("monta o endereço no idioma", () => {
    const english = localeOfCode("en")!;
    expect(localePath(english, "/game/x?a=1", "/")).toBe("/en/game/x?a=1");
    expect(localePath(english, "/", "/game-planner/")).toBe("/game-planner/en/");
  });
});

describe("idioma na API", () => {
  it("vai só nas leituras do conteúdo de um jogo", () => {
    expect(isLocalizedRead("GET", "/games/farever/items/gold")).toBe(true);
    expect(isLocalizedRead("POST", "/games/farever/items/query?page=1")).toBe(true);
    expect(isLocalizedRead("POST", "/games/farever/maps/m/spawn-points/rules")).toBe(true);
    expect(isLocalizedRead("POST", "/games/farever/items")).toBe(false);
    expect(isLocalizedRead("PUT", "/games/farever/items/gold")).toBe(false);
    expect(isLocalizedRead("GET", "/games")).toBe(false);
    expect(isLocalizedRead("GET", "/auth/me")).toBe(false);
  });

  it("soma o parâmetro aos que já existem", () => {
    expect(withLang("/games/f/search?q=ouro", "pt-BR")).toBe("/games/f/search?q=ouro&lang=pt-BR");
    expect(withLang("/games/f/items/x", "ja")).toBe("/games/f/items/x?lang=ja");
  });
});
