import { describe, expect, it } from "vitest";
import type { MediaLink } from "../../api/content";
import { attachmentRows, attachmentUploads, locationImages, NO_ATTACHMENT_CHANGES, type LocationImageDraft } from "./locationLabels";

const link = (usage: MediaLink["usage"], mediaId: string, addedAt: string, description?: string): MediaLink => ({ usage, mediaId, addedAt, description });
const media = [
  link("icon", "i1", "2026-01-01"),
  link("icon", "i2", "2026-02-01"),
  link("banner", "b1", "2026-01-01"),
  link("entrance", "e1", "2026-01-01", "Atrás da cachoeira"),
];
const added = (usage: MediaLink["usage"]): LocationImageDraft => ({ id: "novo", file: new File([], "x.png"), mediaId: null, usage, description: "" });
const replacedIds = (rows: ReturnType<typeof attachmentRows>) => rows.filter((row) => row.replaced).map((row) => row.image.id);

describe("locationImages", () => {
  it("mostra banner e ícone atuais antes das demais, com a descrição", () => {
    expect(locationImages({ media }).map(({ mediaId, label }) => [mediaId, label])).toEqual([["b1", "Banner"], ["i2", "Ícone"], ["e1", "Entrada"]]);
    expect(locationImages({ media })[2].description).toBe("Atrás da cachoeira");
  });

  it("não repete o mesmo arquivo em dois usos nem perde a descrição", () => {
    const images = locationImages({ media: [link("banner", "a", "1"), link("route", "a", "1", "Pelo norte")] });
    expect(images).toEqual([{ mediaId: "a", usage: "banner", label: "Banner", description: "Pelo norte" }]);
  });
});

describe("anexos do formulário", () => {
  it("sem mudança, nada é enviado e só o ícone antigo está substituído", () => {
    expect(attachmentUploads(media, NO_ATTACHMENT_CHANGES)).toEqual([]);
    expect(replacedIds(attachmentRows(media, NO_ATTACHMENT_CHANGES))).toEqual(["icon:i1"]);
  });

  it("ícone novo substitui o atual; remover o atual devolve o anterior", () => {
    expect(replacedIds(attachmentRows(media, { ...NO_ATTACHMENT_CHANGES, added: [added("icon")] }))).toEqual(["icon:i1", "icon:i2"]);
    expect(replacedIds(attachmentRows(media, { ...NO_ATTACHMENT_CHANGES, removed: ["icon:i2"] }))).toEqual([]);
  });

  it("descrição apagada vai vazia, e trocar o tipo desliga do antigo", () => {
    const draft = { id: "entrance:e1", file: null, mediaId: "e1", description: "" };
    const edit = (usage: MediaLink["usage"]) => attachmentUploads(media, { ...NO_ATTACHMENT_CHANGES, edited: { "entrance:e1": { ...draft, usage } } });
    expect(edit("entrance")).toEqual([{ file: null, mediaId: "e1", usage: "entrance", description: "", remove: undefined }]);
    expect(edit("banner")).toEqual([{ file: null, mediaId: "e1", usage: "banner", description: "", remove: [media[3]] }]);
  });

  it("imagem editada e depois removida só sai", () => {
    const edited = { "banner:b1": { id: "banner:b1", file: null, mediaId: "b1", usage: "artwork" as const, description: "x" } };
    expect(attachmentUploads(media, { added: [], edited, removed: ["banner:b1"] })).toEqual([{ file: null, usage: "banner", remove: [media[2]] }]);
  });
});
