import { describe, expect, it } from "vitest";
import type { LayoutNode } from "./layout";
import { appendNode, findNode, indentNode, moveNode, moveNodeTo, outdentNode, removeNode, updateNode } from "./treeOps";

const node = (id: string, children: LayoutNode[] = []): LayoutNode => ({ id, label: id, children });
const shape = (nodes: LayoutNode[]): unknown => nodes.map((n) => (n.children.length ? { [n.id]: shape(n.children) } : n.id));

const tree = [node("a", [node("a1"), node("a2")]), node("b"), node("c")];

describe("treeOps", () => {
  it("atualiza, acha, acrescenta e apaga", () => {
    const renamed = updateNode(tree, "a2", (n) => ({ ...n, label: "Dois" }));
    expect(findNode(renamed, "a2")?.label).toBe("Dois");
    expect(shape(appendNode(tree, "b", node("b1")))).toEqual([{ a: ["a1", "a2"] }, { b: ["b1"] }, "c"]);
    expect(shape(appendNode(tree, null, node("d")))).toEqual([{ a: ["a1", "a2"] }, "b", "c", "d"]);
    expect(shape(removeNode(tree, "a1"))).toEqual([{ a: ["a2"] }, "b", "c"]);
    expect(shape(removeNode(tree, "a"))).toEqual(["b", "c"]);
  });

  it("move entre irmãos e para na ponta", () => {
    expect(shape(moveNode(tree, "c", -1))).toEqual([{ a: ["a1", "a2"] }, "c", "b"]);
    expect(shape(moveNode(tree, "a2", -1))).toEqual([{ a: ["a2", "a1"] }, "b", "c"]);
    expect(moveNode(tree, "a", -1)).toBe(tree);
  });

  it("recua e avança", () => {
    expect(shape(indentNode(tree, "b"))).toEqual([{ a: ["a1", "a2", "b"] }, "c"]);
    expect(indentNode(tree, "a")).toBe(tree);
    expect(shape(outdentNode(tree, "a1"))).toEqual([{ a: ["a2"] }, "a1", "b", "c"]);
    const deep = [node("x", [node("y", [node("z")])])];
    expect(shape(outdentNode(deep, "z"))).toEqual([{ x: ["y", "z"] }]);
    expect(outdentNode(tree, "b")).toBe(tree);
  });

  it("arrasta antes, depois, para dentro e para o fim", () => {
    expect(shape(moveNodeTo(tree, "c", "a", "before"))).toEqual(["c", { a: ["a1", "a2"] }, "b"]);
    expect(shape(moveNodeTo(tree, "a1", "b", "after"))).toEqual([{ a: ["a2"] }, "b", "a1", "c"]);
    expect(shape(moveNodeTo(tree, "c", "a1", "inside"))).toEqual([{ a: [{ a1: ["c"] }, "a2"] }, "b"]);
    expect(shape(moveNodeTo(tree, "a2", null, "after"))).toEqual([{ a: ["a1"] }, "b", "c", "a2"]);
    // Dentro de si ou de um descendente: nada muda.
    expect(moveNodeTo(tree, "a", "a1", "inside")).toBe(tree);
    expect(moveNodeTo(tree, "a", "a", "before")).toBe(tree);
  });
});
