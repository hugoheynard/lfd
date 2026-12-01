import { EXTERNAL_ORDER_NUMBER_MAX_LENGTH } from "@lfd/contracts";

import { MARGIN_Y, MM, render } from "../../../../../platform/pdf/paper-pdf-kit.js";
import { oneLineSize } from "../../../../../platform/pdf/paper-one-line.js";
import { renderOrderSheetPdf } from "../order-sheet-pdf.js";
import {
  externalOrderNumberLine,
  HEAD_LINE_WIDTH,
  paperHeader,
  type PaperHead,
} from "../order-sheet-pdf-header.js";
import { ART, LOGO, sheet } from "./client-sheet.fixture.js";
import { pdfText } from "./pdf-text.js";

/**
 * La référence de commande donnée par le client, sur le bon de commande
 * (plan `plan-numero-de-commande-externe.md`, X6) : une ligne sous notre
 * numéro, jamais coupée ni hors de la marge ; absente, l'en-tête d'avant.
 */

/** La plus large qu'un client puisse donner : 50 « W », la lettre la plus large. */
const WIDEST = "W".repeat(EXTERNAL_ORDER_NUMBER_MAX_LENGTH);
/** Une référence réaliste de 50 caractères. */
const LONGEST = "PO-2026-GROUPE-DES-CHALETS-TIGNES-VAL-0000000778-A";

/** L'ordonnée que l'en-tête rend, dans un vrai document. */
async function headerBottom(head: PaperHead, color: string | null): Promise<number> {
  let bottom = 0;
  await render(new Date(0), "en-tête", (doc) => {
    bottom = paperHeader(doc, head, LOGO, color);
  });
  return bottom;
}

const HEAD: PaperHead = {
  title: "CONFIRMATION DE COMMANDE",
  reference: "ORD-4812",
  dateLine: "Passée le 2 septembre 2026",
  subLine: null,
  externalLine: null,
};

describe("le bon de commande — la référence du client", () => {
  it("s'imprime sous notre numéro, dans les mots du client", async () => {
    const text = pdfText(
      await renderOrderSheetPdf(sheet({ externalOrderNumber: "PO-2026-0778" }), ART),
    );

    expect(text).toContain("Votre référence de commande : PO-2026-0778");
    expect(text.indexOf("Votre référence de commande")).toBeGreaterThan(text.indexOf("ORD-"));
  });

  it("une référence de 50 caractères s'imprime entière, sur une ligne", async () => {
    expect(LONGEST).toHaveLength(EXTERNAL_ORDER_NUMBER_MAX_LENGTH);
    const text = pdfText(await renderOrderSheetPdf(sheet({ externalOrderNumber: LONGEST }), ART));

    expect(text).toContain(`Votre référence de commande : ${LONGEST}`);
  });

  it("même la plus large tient dans la largeur de l'en-tête, encore lisible", async () => {
    let size = 0;
    let width = Number.POSITIVE_INFINITY;
    await render(new Date(0), "mesure", (doc) => {
      const line = externalOrderNumberLine(WIDEST) ?? "";
      size = oneLineSize(doc, line, { size: 10, width: HEAD_LINE_WIDTH });
      width = doc.fontSize(size).widthOfString(line);
    });

    expect(width).toBeLessThanOrEqual(HEAD_LINE_WIDTH);
    expect(size).toBeGreaterThanOrEqual(6);
  });

  it("sans référence, l'en-tête garde sa hauteur d'avant, avec ou sans trait de couleur", async () => {
    const before = MARGIN_Y + 20 * MM + 2;

    expect(await headerBottom(HEAD, null)).toBeCloseTo(before, 6);
    expect(await headerBottom(HEAD, "#c0392b")).toBeCloseTo(before, 6);
  });

  it("sous un trait de couleur, l'en-tête descend pour laisser passer la ligne", async () => {
    const withLine = { ...HEAD, externalLine: externalOrderNumberLine("PO-2026-0778") };

    expect(await headerBottom(withLine, "#c0392b")).toBeGreaterThan(MARGIN_Y + 20 * MM + 2);
  });

  it("sans référence, aucune ligne — et le rendu reste déterministe", async () => {
    const first = await renderOrderSheetPdf(sheet({ externalOrderNumber: null }), ART);

    expect(pdfText(first)).not.toContain("référence de commande");
    expect(first.equals(await renderOrderSheetPdf(sheet({ externalOrderNumber: null }), ART))).toBe(
      true,
    );
  });
});
