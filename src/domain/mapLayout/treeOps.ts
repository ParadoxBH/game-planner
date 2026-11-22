import type { LayoutNode } from "./layout";

/**
 * Edição da árvore do layout, imutável: cada operação devolve uma árvore nova. O editor só usa estas, então
 * mover, recuar e apagar ficam testados aqui e não no componente.
 */

type Nodes = LayoutNode[];

/** Aplica `change` ao nó do id. */
export function updateNode(nodes: Nodes, id: string, change: (node: LayoutNode) => LayoutNode): Nodes {
  return nodes.map((node) =>
    node.id === id ? change(node) : { ...node, children: updateNode(node.children, id, change) },
  );
}

/** Tira o nó (com os filhos). */
export function removeNode(nodes: Nodes, id: string): Nodes {
  return nodes.filter((node) => node.id !== id).map((node) => ({ ...node, children: removeNode(node.children, id) }));
}

/** Põe `child` no fim dos filhos de `parentId`; sem pai, no fim da raiz. */
export function appendNode(nodes: Nodes, parentId: string | null, child: LayoutNode): Nodes {
  if (parentId === null) return [...nodes, child];
  return updateNode(nodes, parentId, (node) => ({ ...node, children: [...node.children, child] }));
}

/** Os irmãos do nó e a posição dele entre eles, ou null. */
function siblingsOf(nodes: Nodes, id: string): { siblings: Nodes; index: number; parentId: string | null } | null {
  const index = nodes.findIndex((node) => node.id === id);
  if (index >= 0) return { siblings: nodes, index, parentId: null };
  for (const node of nodes) {
    const found = siblingsOf(node.children, id);
    if (found) return found.parentId === null ? { ...found, parentId: node.id } : found;
  }
  return null;
}

/** Troca os irmãos do pai (ou a raiz) pela lista nova. */
function replaceSiblings(nodes: Nodes, parentId: string | null, siblings: Nodes): Nodes {
  if (parentId === null) return siblings;
  return updateNode(nodes, parentId, (node) => ({ ...node, children: siblings }));
}

/** Sobe (-1) ou desce (+1) entre os irmãos. */
export function moveNode(nodes: Nodes, id: string, direction: -1 | 1): Nodes {
  const found = siblingsOf(nodes, id);
  if (!found) return nodes;
  const target = found.index + direction;
  if (target < 0 || target >= found.siblings.length) return nodes;
  const siblings = [...found.siblings];
  [siblings[found.index], siblings[target]] = [siblings[target], siblings[found.index]];
  return replaceSiblings(nodes, found.parentId, siblings);
}

/** Vira o último filho do irmão de cima. */
export function indentNode(nodes: Nodes, id: string): Nodes {
  const found = siblingsOf(nodes, id);
  if (!found || found.index === 0) return nodes;
  const node = found.siblings[found.index];
  const previous = found.siblings[found.index - 1];
  const siblings = found.siblings
    .filter((each) => each.id !== id)
    .map((each) => (each.id === previous.id ? { ...each, children: [...each.children, node] } : each));
  return replaceSiblings(nodes, found.parentId, siblings);
}

/** Sai do pai e fica logo depois dele. */
export function outdentNode(nodes: Nodes, id: string): Nodes {
  const found = siblingsOf(nodes, id);
  if (!found || found.parentId === null) return nodes;
  const node = found.siblings[found.index];
  const parent = siblingsOf(nodes, found.parentId)!;
  const withoutNode = replaceSiblings(
    nodes,
    found.parentId,
    found.siblings.filter((each) => each.id !== id),
  );
  const parentSiblings = siblingsOf(withoutNode, found.parentId)!.siblings;
  const position = parentSiblings.findIndex((each) => each.id === found.parentId);
  const next = [...parentSiblings.slice(0, position + 1), node, ...parentSiblings.slice(position + 1)];
  return replaceSiblings(withoutNode, parent.parentId, next);
}

/** Acha o nó pelo id. */
export function findNode(nodes: Nodes, id: string | null): LayoutNode | null {
  if (id === null) return null;
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNode(node.children, id);
    if (found) return found;
  }
  return null;
}

/** Cópia com ids novos (copiar o layout do jogo para um mapa sem dividir ids não é preciso, mas evita surpresa). */
export function cloneNodes(nodes: Nodes): Nodes {
  return JSON.parse(JSON.stringify(nodes)) as Nodes;
}

/** Onde soltar um nó arrastado: antes ou depois do alvo (irmão dele) ou dentro (último filho). */
export type DropPosition = "before" | "after" | "inside";

/** O nó `id` contém `other` (ou é ele)? Não dá para soltar um nó dentro dele mesmo. */
export function containsNode(nodes: Nodes, id: string, other: string): boolean {
  const node = findNode(nodes, id);
  return node !== null && findNode([node], other) !== null;
}

/** Arrasta `id` para perto de `targetId`; alvo nulo é o fim da raiz. Soltar em si ou num descendente não muda nada. */
export function moveNodeTo(nodes: Nodes, id: string, targetId: string | null, position: DropPosition): Nodes {
  const node = findNode(nodes, id);
  if (!node || (targetId !== null && containsNode(nodes, id, targetId))) return nodes;
  const without = removeNode(nodes, id);
  if (targetId === null) return [...without, node];
  if (position === "inside") return appendNode(without, targetId, node);
  const found = siblingsOf(without, targetId);
  if (!found) return nodes;
  const at = found.index + (position === "after" ? 1 : 0);
  return replaceSiblings(without, found.parentId, [...found.siblings.slice(0, at), node, ...found.siblings.slice(at)]);
}
