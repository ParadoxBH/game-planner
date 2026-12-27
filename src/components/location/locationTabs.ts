import type { ReactElement, ReactNode } from "react";
import type { SpawnPointDocument } from "../../api/content";
import type { ReferenceIndex } from "../../api/references";
import { locationSections, type LocationContentEntry, type LocationContentSection } from "./occurrences";

/** O que o local larga e o que ele contém. */
export type ContentTab = "drops" | "occupants";

const CONTENT_TABS: ContentTab[] = ["drops", "occupants"];

/** Aba que não é de conteúdo: locais, imagens, mapa. */
export interface LocationTab {
  value: string;
  label: string;
  icon: ReactElement;
  count?: number;
  /** Não abre sozinha enquanto outra aba tiver algo. */
  secondary?: boolean;
  content: ReactNode;
}

/** As abas do local já com a busca aplicada, e o que a aberta mostra. */
export interface LocationTabsState {
  /** Valor da aba aberta; nulo num local sem nada. */
  value: string | null;
  contentTabs: { value: ContentTab; count: number; disabled: boolean }[];
  extraTabs: LocationTab[];
  /** Preenchida quando a aberta é de conteúdo. */
  active: ContentTab | null;
  /** Preenchida quando a aberta é uma das outras. */
  extra: LocationTab | null;
  sections: LocationContentSection[];
}

/** Sem acentos nem maiúsculas: "bau" acha "Baú". */
export const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** O conteúdo do local em seções, com o que ele larga do mais provável ao mais raro. */
export function sortedSections(points: SpawnPointDocument[]): LocationContentSection[] {
  return locationSections(points).map((section) => ({
    ...section,
    drops: [...section.drops].sort((a, b) => (b.chance ?? 1) - (a.chance ?? 1)),
  }));
}

const countOf = (sections: LocationContentSection[], tab: ContentTab) => sections.reduce((sum, section) => sum + section[tab].length, 0);

/** `tab` é a escolhida; sem escolha, ou se ela deixou de existir, abre a primeira que tem algo. */
export function locationTabs(
  sections: LocationContentSection[],
  extraTabs: LocationTab[],
  tab: string | null,
  search: string,
  references: ReferenceIndex,
): LocationTabsState {
  const term = plain(search.trim());
  const matches = (entry: LocationContentEntry) =>
    !term || plain(references.name(entry.target)).includes(term) || plain(entry.target.extId).includes(term);
  const matching = sections.map((section) => ({
    ...section,
    occupants: section.occupants.filter(matches),
    drops: section.drops.filter(matches),
  }));

  const contentTabs = CONTENT_TABS.filter((value) => countOf(sections, value) > 0).map((value) => {
    const count = countOf(matching, value);
    return { value, count, disabled: count === 0 };
  });
  const extra =
    extraTabs.find(({ value }) => value === tab) ??
    (contentTabs.length === 0 ? (extraTabs.find(({ count, secondary }) => count !== 0 && !secondary) ?? extraTabs.find(({ count }) => count !== 0) ?? extraTabs[0]) : undefined) ??
    null;
  // Se a pesquisa só acha na outra aba, é ela que aparece; a escolhida volta ao limpar.
  const chosen = contentTabs.find(({ value }) => value === tab) ?? contentTabs[0];
  const active = extra || !chosen ? null : (chosen.count > 0 ? chosen : (contentTabs.find(({ count }) => count > 0) ?? chosen)).value;
  return {
    value: extra?.value ?? active,
    contentTabs,
    extraTabs,
    active,
    extra,
    sections: active ? matching.filter((section) => section[active].length > 0) : [],
  };
}
