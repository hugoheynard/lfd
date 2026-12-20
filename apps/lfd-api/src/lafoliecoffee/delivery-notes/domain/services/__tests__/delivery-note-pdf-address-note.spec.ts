import { pdfText } from "../../../../orders/domain/services/__tests__/pdf-text.js";
import { ART } from "../../../../orders/domain/services/__tests__/client-sheet.fixture.js";
import { renderCarrierNotePdf, renderClientNotePdf } from "../delivery-note-pdf.js";
import { carrierNoteOf, clientNoteOf } from "../delivery-note-sheet.js";
import { handedOverNote, HEAD, PRO_BILLING } from "./delivery-note-sheet.fixture.js";

/**
 * Les consignes de l'adresse sur le bon de livraison : lues sur la commande,
 * imprimées après la note de commande, sur le BL chiffré comme sur celui du
 * transport ; absentes du bon composé quand il n'y en a pas, pour que ses
 * versions figées restent les mêmes.
 */
const DELIVERY_ART = { logo: ART.logo };
const ADDRESS_NOTE = "Sonner au 2, porte du fond.";
const WITH_ADDRESS_NOTE = { ...HEAD, addressNote: ADDRESS_NOTE };

describe("le BL — les consignes de l'adresse", () => {
  it("le BL chiffré les porte sous leur titre, après la note de commande", async () => {
    const text = pdfText(
      await renderClientNotePdf(
        clientNoteOf(handedOverNote(), WITH_ADDRESS_NOTE, PRO_BILLING),
        DELIVERY_ART,
      ),
    );

    expect(text).toContain("CONSIGNES DE L'ADRESSE");
    expect(text).toContain(ADDRESS_NOTE);
    expect(text.indexOf("CONSIGNES DE L'ADRESSE")).toBeGreaterThan(
      text.indexOf("Entrée de service."),
    );
  });

  it("le BL de transport les porte aussi", async () => {
    const text = pdfText(
      await renderCarrierNotePdf(carrierNoteOf(handedOverNote(), WITH_ADDRESS_NOTE), DELIVERY_ART),
    );

    expect(text).toContain(ADDRESS_NOTE);
  });

  it("sans consignes, le bon composé ne porte pas le champ, et rien ne s'imprime", async () => {
    const note = clientNoteOf(handedOverNote(), HEAD, PRO_BILLING);

    expect("addressNote" in note).toBe(false);
    expect("addressNote" in carrierNoteOf(handedOverNote(), HEAD)).toBe(false);
    expect(pdfText(await renderClientNotePdf(note, DELIVERY_ART))).not.toContain(
      "CONSIGNES DE L'ADRESSE",
    );
  });
});
