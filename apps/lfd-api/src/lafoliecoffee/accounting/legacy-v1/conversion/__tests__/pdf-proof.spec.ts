import { Buffer } from "node:buffer";
import { deflateSync } from "node:zlib";

import { provePdf, sha256Of } from "../pdf-proof.js";

/**
 * La preuve à deux niveaux (`plan-bloc-invoicing.md`, § 5.3) sur des PDF
 * minimaux de la forme qu'écrit `pdfkit` : des objets à flux FlateDecode.
 */
function stream(object: number, dictionary: string, content: string, level = 6): string {
  const compressed = deflateSync(Buffer.from(content, "latin1"), { level });
  return `${String(object)} 0 obj\n<< ${dictionary} /Filter /FlateDecode /Length ${String(compressed.length)} >>\nstream\n${compressed.toString("latin1")}\nendstream\nendobj\n`;
}

const PAGE = "BT /F1 9 Tf 50 700 Td (Facture FA-1) Tj ET";
const XML = '<?xml version="1.0"?><rsm:CrossIndustryInvoice>42.00</rsm:CrossIndustryInvoice>';
const IMAGE =
  "/Type /XObject /Subtype /Image /Width 120 /Height 40 /ColorSpace /DeviceRGB /BitsPerComponent 8";

function pdf(
  options: {
    page?: string;
    level?: number;
    image?: string;
    imageDictionary?: string;
    title?: string;
  } = {},
): Buffer {
  const parts = [
    "%PDF-1.7\n",
    stream(1, "", options.page ?? PAGE, options.level),
    stream(2, "/Type /EmbeddedFile", XML, options.level),
    options.image === undefined
      ? ""
      : stream(3, options.imageDictionary ?? IMAGE, options.image, options.level),
    `4 0 obj\n<< /Title (${options.title ?? "Facture FA-1"}) >>\nendobj\n`,
    "trailer\n%%EOF\n",
  ];
  return Buffer.from(parts.join(""), "latin1");
}

describe("provePdf", () => {
  it("la même empreinte : prouvée au niveau sha", () => {
    const archived = pdf();
    expect(provePdf(archived, sha256Of(archived), pdf())).toEqual({
      proven: true,
      level: "sha",
      differingImages: 0,
    });
  });

  it("une autre compression, le même contenu : prouvée par le contenu", () => {
    const archived = pdf({ level: 9 });
    const proof = provePdf(archived, sha256Of(archived), pdf({ level: 1 }));
    expect(proof).toEqual({ proven: true, level: "contenu", differingImages: 0 });
  });

  it("un logo de même forme remplacé : prouvée par le contenu, une image différente", () => {
    const archived = pdf({ image: "ancien logo" });
    const proof = provePdf(archived, sha256Of(archived), pdf({ image: "nouveau logo" }));
    expect(proof).toEqual({ proven: true, level: "contenu", differingImages: 1 });
  });

  it("un caractère de la page diffère : non prouvée, la différence nommée", () => {
    const archived = pdf();
    const proof = provePdf(
      archived,
      sha256Of(archived),
      pdf({ page: PAGE.replace("FA-1", "FA-2") }),
    );
    expect(proof).toMatchObject({ proven: false, logoChanged: false });
    expect(proof.proven ? "" : proof.firstDifference).toContain("FA-1");
  });

  it("un logo d'autres dimensions : non prouvée, « logo changé »", () => {
    const archived = pdf({ image: "logo" });
    const proof = provePdf(
      archived,
      sha256Of(archived),
      pdf({ image: "logo large", imageDictionary: IMAGE.replace("/Width 120", "/Width 300") }),
    );
    expect(proof).toMatchObject({ proven: false, logoChanged: true });
  });

  it("un logo ajouté depuis l'émission : non prouvée, « logo changé »", () => {
    const archived = pdf();
    expect(provePdf(archived, sha256Of(archived), pdf({ image: "logo" }))).toMatchObject({
      proven: false,
      logoChanged: true,
    });
  });

  it("les flux identiques, une information du document différente : non prouvée", () => {
    const archived = pdf();
    const proof = provePdf(archived, sha256Of(archived), pdf({ title: "Facture FA-2", level: 1 }));
    expect(proof).toMatchObject({ proven: false, logoChanged: false });
    expect(proof.proven ? "" : proof.firstDifference).toContain("hors des flux");
  });
});
