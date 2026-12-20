import type { Drop, Occupant, Reference, SpawnCondition, SpawnPointDocument } from "../../api/content";

/** Item ou entidade da tela aberta: o que se destaca em cada ocorrência. */
export interface OccurrenceFocus {
  param: "item" | "entity";
  value: string;
}

/** Pontos iguais contados como um só, ex.: o mesmo baú em 6 lugares. */
export interface Occurrence {
  point: SpawnPointDocument;
  count: number;
}

export function isFocusTarget(target: Reference, focus: OccurrenceFocus | undefined): boolean {
  return Boolean(focus) && target.extId === focus!.value && (target.kind ?? focus!.param) === focus!.param;
}

/** Como o alvo da tela está no ponto: aparecendo nele ou no drop dele. */
export function focusEntry(point: SpawnPointDocument, focus: OccurrenceFocus | undefined): Occupant | Drop | undefined {
  return (
    point.occupants.find((entry) => isFocusTarget(entry.target, focus)) ?? point.drops.find((entry) => isFocusTarget(entry.target, focus))
  );
}

/** Junta os pontos que mostrariam exatamente a mesma coisa. */
export function groupOccurrences(points: SpawnPointDocument[], focus: OccurrenceFocus | undefined): Occurrence[] {
  const bySignature = new Map<string, Occurrence>();
  points.forEach((point) => {
    const shown = focusEntry(point, focus);
    const signature = JSON.stringify([
      point.name,
      shown?.amount ?? null,
      shown?.maxAmount ?? null,
      shown?.chance ?? null,
      point.respawnMode,
      point.respawnDelayMinutes,
      [...point.events].sort(),
      point.summary,
      point.location,
      point.conditions,
      point.occupants.filter((entry) => !isFocusTarget(entry.target, focus)),
    ]);
    const existing = bySignature.get(signature);
    if (existing) existing.count += 1;
    else bySignature.set(signature, { point, count: 1 });
  });
  return [...bySignature.values()];
}

/** Um conteúdo do local, com quantos pontos iguais o têm. */
export interface LocationContentEntry {
  key: string;
  target: Reference;
  amount: number | null;
  maxAmount: number | null;
  chance: number | null;
  level: number | null;
  count: number;
}

/** Pontos do local com o mesmo nome e as mesmas regras, com os conteúdos somados. */
export interface LocationContentSection {
  key: string;
  /** Um dos pontos da seção: dá o nome, o resumo, o reaparecimento e os eventos. */
  point: SpawnPointDocument;
  /** Sem "em local da categoria": a tela já é a do local. */
  conditions: SpawnCondition[];
  occupants: LocationContentEntry[];
  drops: LocationContentEntry[];
}

function addEntry(entries: Map<string, LocationContentEntry>, entry: Occupant | Drop): void {
  const level = "level" in entry ? entry.level : null;
  const key = [entry.target.kind ?? "", entry.target.extId, entry.amount, entry.maxAmount, entry.chance, level].join(":");
  const existing = entries.get(key);
  if (existing) existing.count += 1;
  else {
    entries.set(key, {
      key,
      target: entry.target,
      amount: entry.amount,
      maxAmount: entry.maxAmount,
      chance: entry.chance,
      level,
      count: 1,
    });
  }
}

/** O conteúdo de um local em seções: 200 minérios iguais viram uma linha "200 pontos". */
export function locationSections(points: SpawnPointDocument[]): LocationContentSection[] {
  const sections = new Map<
    string,
    { point: SpawnPointDocument; conditions: SpawnCondition[]; occupants: Map<string, LocationContentEntry>; drops: Map<string, LocationContentEntry> }
  >();
  points.forEach((point) => {
    const conditions = point.conditions.filter((condition) => condition.type !== "location_category" || condition.negated);
    const key = JSON.stringify([
      point.name,
      point.summary,
      point.respawnMode,
      point.respawnDelayMinutes,
      [...point.events].sort(),
      conditions,
    ]);
    const section = sections.get(key) ?? { point, conditions, occupants: new Map(), drops: new Map() };
    sections.set(key, section);
    point.occupants.forEach((entry) => addEntry(section.occupants, entry));
    point.drops.forEach((entry) => addEntry(section.drops, entry));
  });
  return [...sections].map(([key, { point, conditions, occupants, drops }]) => ({
    key,
    point,
    conditions,
    occupants: [...occupants.values()],
    drops: [...drops.values()],
  }));
}
