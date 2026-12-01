import { pdfText } from "../../../../orders/domain/services/__tests__/pdf-text.js";
import { ART } from "../../../../orders/domain/services/__tests__/client-sheet.fixture.js";
import { renderCarrierNotePdf, renderClientNotePdf } from "../delivery-note-pdf.js";
import { carrierNoteOf, clientNoteOf } from "../delivery-note-sheet.js";
import { handedOverNote, HEAD, PRO_BILLING } from "./delivery-note-sheet.fixture.js";

/**
 * La référence de commande donnée par le client, sur le bon de livraison
 * (plan `plan-numero-de-commande-externe.md`, X6) : lue sur la commande,
 * imprimée sous le numéro du BL ; absente du bon composé quand il n'y en a
 * pas, pour que ses versions figées restent celles d'avant.
 */
const DELIVERY_ART = { logo: ART.logo };
const WITH_REFERENCE = { ...HEAD, externalOrderNumber: "PO-2026-0778" };
const LONGEST = "PO-2026-GROUPE-DES-CHALETS-TIGNES-VAL-0000000778-A";

describe("le BL — la référence de commande du client", () => {
  it("le BL chiffré la porte sous son numéro, dans les mots du client", async () => {
    const text = pdfText(
      await renderClientNotePdf(
        clientNoteOf(handedOverNote(), WITH_REFERENCE, PRO_BILLING),
        DELIVERY_ART,
      ),
    );

    expect(text).toContain("Votre référence de commande : PO-2026-0778");
    expect(text.indexOf("Votre référence de commande")).toBeGreaterThan(text.indexOf("BL-1042-1"));
  });

  it("le BL de transport, qui part avec la marchandise, la porte aussi", async () => {
    const text = pdfText(
      await renderCarrierNotePdf(carrierNoteOf(handedOverNote(), WITH_REFERENCE), DELIVERY_ART),
    );

    expect(text).toContain("Votre référence de commande : PO-2026-0778");
  });

  it("une référence de 50 caractères s'imprime entière, sur une ligne", async () => {
    const text = pdfText(
      await renderClientNotePdf(
        clientNoteOf(handedOverNote(), { ...HEAD, externalOrderNumber: LONGEST }, PRO_BILLING),
        DELIVERY_ART,
      ),
    );

    expect(text).toContain(`Votre référence de commande : ${LONGEST}`);
  });

  it("sans référence, le bon composé ne porte pas le champ, et rien ne s'imprime", async () => {
    const note = clientNoteOf(handedOverNote(), HEAD, PRO_BILLING);

    expect("externalOrderNumber" in note).toBe(false);
    expect("externalOrderNumber" in carrierNoteOf(handedOverNote(), HEAD)).toBe(false);
    expect(pdfText(await renderClientNotePdf(note, DELIVERY_ART))).not.toContain(
      "référence de commande",
    );
  });
});
