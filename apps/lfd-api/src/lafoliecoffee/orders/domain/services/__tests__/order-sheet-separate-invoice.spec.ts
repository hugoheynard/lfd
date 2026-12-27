import { clientNoteOf } from "../../../../delivery-notes/domain/services/delivery-note-sheet.js";
import { renderClientNotePdf } from "../../../../delivery-notes/domain/services/delivery-note-pdf.js";
import {
  handedOverNote,
  HEAD,
} from "../../../../delivery-notes/domain/services/__tests__/delivery-note-sheet.fixture.js";
import { clientSheetOf } from "../order-sheet.js";
import { renderOrderSheetPdf } from "../order-sheet-pdf.js";
import { ART, LOGO, sheet } from "./client-sheet.fixture.js";
import { order } from "./order-view.fixture.js";
import { pdfText } from "./pdf-text.js";

const MONTHLY = "TVA et TTC sur la facture du mois.";
const OWN = "TVA et TTC sur sa propre facture.";

describe("la feuille d'une commande facturée à part", () => {
  const placed = order({ settlement: "account" });

  it("la commande qui fait sa facture le porte", () => {
    const own = { ...placed, separateInvoice: { orderNumber: placed.orderNumber } };

    expect(clientSheetOf(own).money.separateInvoice).toBe(true);
  });

  it("une commande ordinaire, et le complément d'une autre : la clé n'existe pas", () => {
    const supplement = { ...placed, separateInvoice: { orderNumber: "ORD-1" } };

    expect(clientSheetOf(placed).money).not.toHaveProperty("separateInvoice");
    expect(clientSheetOf(supplement).money).not.toHaveProperty("separateInvoice");
  });
});

describe("le papier au compte", () => {
  const account = { ...sheet().money, settlement: "account" as const };
  const own = { ...account, separateInvoice: true as const };

  it("le bon de commande dit où sont la TVA et le TTC", async () => {
    const separate = pdfText(await renderOrderSheetPdf(sheet({ money: own }), ART));
    const ordinary = pdfText(await renderOrderSheetPdf(sheet({ money: account }), ART));

    expect(separate).toContain(OWN);
    expect(separate).not.toContain(MONTHLY);
    expect(ordinary).toContain(MONTHLY);
    expect(ordinary).not.toContain(OWN);
  });

  it("le bon de livraison ne change pas d'un octet", async () => {
    const noteOf = (money: typeof account) =>
      clientNoteOf(handedOverNote(), HEAD, { variant: "pro", customerPhone: null, money });

    expect(noteOf(own)).toEqual(noteOf(account));
    expect(
      (await renderClientNotePdf(noteOf(own), { logo: LOGO })).equals(
        await renderClientNotePdf(noteOf(account), { logo: LOGO }),
      ),
    ).toBe(true);
  });
});
