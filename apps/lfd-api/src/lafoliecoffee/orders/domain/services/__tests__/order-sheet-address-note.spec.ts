import type { OrderView } from "@lfd/contracts";

import { atelierSheetOf, clientSheetOf, staffSheetOf } from "../order-sheet.js";
import { renderOrderSheetPdf } from "../order-sheet-pdf.js";
import { ART, sheet } from "./client-sheet.fixture.js";
import { order } from "./order-view.fixture.js";
import { pdfText } from "./pdf-text.js";

/**
 * Les consignes de l'adresse sur le bon de commande : la note figée sur la
 * commande à la passation s'imprime pour les trois audiences, après la note
 * de commande ; vide ou absente (commande d'avant la recopie), rien.
 */
const CUSTOMER = { tradeName: "Trois Ponts", legalName: "SARL Trois Ponts" };
const ADDRESS_NOTE = "Sonner au 2, porte du fond.";

function withAddressNote(addressNote: string | undefined): OrderView {
  const base = order();
  return {
    ...base,
    fulfillment:
      addressNote === undefined ? base.fulfillment : { ...base.fulfillment, addressNote },
  };
}

describe("le bon de commande — les consignes de l'adresse", () => {
  it("les trois audiences portent la note figée sur la commande", () => {
    const placed = withAddressNote(ADDRESS_NOTE);

    expect(atelierSheetOf(placed, CUSTOMER).addressNote).toBe(ADDRESS_NOTE);
    expect(clientSheetOf(placed).addressNote).toBe(ADDRESS_NOTE);
    expect(staffSheetOf(placed, CUSTOMER).addressNote).toBe(ADDRESS_NOTE);
  });

  it("une commande sans note figée, ou à note vide, ne porte pas le champ", () => {
    expect("addressNote" in clientSheetOf(withAddressNote(undefined))).toBe(false);
    expect("addressNote" in clientSheetOf(withAddressNote(""))).toBe(false);
  });

  it("s'imprime sous son titre, après la note de commande", async () => {
    const text = pdfText(
      await renderOrderSheetPdf(
        sheet({ note: "Entrée de service.", addressNote: ADDRESS_NOTE }),
        ART,
      ),
    );

    expect(text).toContain("CONSIGNES DE L'ADRESSE");
    expect(text).toContain(ADDRESS_NOTE);
    expect(text.indexOf("CONSIGNES DE L'ADRESSE")).toBeGreaterThan(
      text.indexOf("Entrée de service."),
    );
  });

  it("s'imprime même sans note de commande", async () => {
    const text = pdfText(await renderOrderSheetPdf(sheet({ addressNote: ADDRESS_NOTE }), ART));

    expect(text).toContain(ADDRESS_NOTE);
  });

  it("sans consignes, rien ne s'imprime", async () => {
    const text = pdfText(await renderOrderSheetPdf(sheet({ addressNote: "" }), ART));

    expect(text).not.toContain("CONSIGNES DE L'ADRESSE");
  });
});
