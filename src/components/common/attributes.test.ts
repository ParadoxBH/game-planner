import { describe, expect, it } from "vitest";
import type { AttributeDefinition } from "../../api/content";
import { attributeText, formatAttributeValue } from "./attributes";

const CLASS: AttributeDefinition = {
  key: "item_class",
  label: "Classe",
  dataType: "text",
  unit: null,
  group: "Item",
  ordinal: 0,
  levelIncrementOf: null,
  valueLabels: { Mage: "Mago" },
};

describe("valor de atributo", () => {
  it("texto sai no idioma da página, e sem tradução sai como foi gravado", () => {
    expect(formatAttributeValue("Mage", CLASS)).toBe("Mago");
    expect(formatAttributeValue("Priest", CLASS)).toBe("Priest");
    expect(formatAttributeValue("Mage", { ...CLASS, valueLabels: undefined })).toBe("Mage");
    expect(attributeText("item_class", "Mage", CLASS)).toBe("Classe: Mago");
  });

  it("número e sim/não não passam pela tradução", () => {
    expect(formatAttributeValue(1.5, { ...CLASS, unit: "kg" })).toBe("1,5 kg");
    expect(formatAttributeValue(true)).toBe("sim");
  });
});
