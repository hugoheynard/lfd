import type { ClientNote } from "@lfd/backoffice-contracts";

import { FixedIdentities } from "../../../../../../legal-entities/channels/__tests__/printable-identity-doubles.js";
import { pdfText } from "../../../../../orders/domain/services/__tests__/pdf-text.js";
import { clientSheetOf } from "../../../../../orders/domain/services/order-sheet.js";
import {
  RetailReceiptMismatchError,
  RetailReceiptSellerUnknownError,
} from "../../../domain/errors/retail-receipt-errors.js";
import { sale } from "../../../domain/services/__tests__/retail-receipt.fixture.js";
import {
  FixedClientNotes,
  ownedRetailOrder,
  receiptDocuments,
} from "../../__tests__/retail-receipt-doubles.js";
import { retailOrder } from "../../__tests__/retail-sale-doubles.js";

/** Un bon remis de la moitié de la commande, à 10,50 €. */
function halfNote(number: string): ClientNote {
  const owned = ownedRetailOrder();
  const { orderId, reference, placedAt, customer, fulfillment, lines, money } = clientSheetOf(
    owned.view,
    null,
    null,
    owned.revision,
  );
  return {
    audience: "client",
    variant: "public",
    number,
    orderId,
    orderReference: reference,
    orderPlacedAt: placedAt,
    requestedFor: null,
    receivedOn: "2026-12-22",
    customer,
    customerPhone: null,
    fulfillment,
    note: "",
    issuedAt: placedAt,
    lines: lines.map((line) => ({ ...line, unitPriceTtcCents: 1_050, lineTotalTtcCents: 1_050 })),
    money,
  };
}

describe("RetailReceiptDocuments", () => {
  it("le solde recopie la commande : ses lignes, sans lire les bons", async () => {
    const notes = new FixedClientNotes();
    const pdf = await receiptDocuments({ notes }).pdfOf(sale(), ownedRetailOrder());
    expect(notes.reads).toBe(0);
    expect(pdf.fileName).toBe("LFC-ORD-1-CAMILLE-MARTIN-recu.pdf");
    expect(pdfText(pdf.bytes)).toContain("Retirée le");
  });

  it("deux bons remis : la somme des bons, pas la commande", async () => {
    const rates = [{ rate: 5.5, htCents: 995, vatCents: 55, ttcCents: 1_050 }];
    const order = retailOrder({
      notes: [
        { rank: 1, rates },
        { rank: 2, rates },
      ],
    });
    const notes = new FixedClientNotes([halfNote("BL-1"), halfNote("BL-2")]);
    const pdf = await receiptDocuments({ order, notes }).pdfOf(sale(), ownedRetailOrder());
    expect(notes.reads).toBe(1);
    expect(pdfText(pdf.bytes)).toContain("10,50");
  });

  it("🔴 un bon qui porte le même article payé et offert : les deux se lisent, l'offert à sa quantité remise", async () => {
    const paid = halfNote("BL-1");
    const [line] = paid.lines;
    if (line === undefined) {
      throw new TypeError("la scène pose une ligne");
    }
    const offered = {
      ...line,
      quantity: 77,
      unitPriceTtcCents: 0,
      lineTotalTtcCents: 0,
      gift: true,
    };
    const both = { ...paid, lines: [{ ...line, gift: false }, offered] };
    const order = retailOrder({
      notes: [
        { rank: 1, rates: [{ rate: 5.5, htCents: 995, vatCents: 55, ttcCents: 1_050 }] },
        { rank: 2, rates: [{ rate: 5.5, htCents: 995, vatCents: 55, ttcCents: 1_050 }] },
      ],
    });
    const notes = new FixedClientNotes([both, halfNote("BL-2")]);

    const text = pdfText(
      (await receiptDocuments({ order, notes }).pdfOf(sale(), ownedRetailOrder())).bytes,
    );

    expect(text).toContain("10,50");
    expect(text).toContain("77");
    expect(text).toContain("offert");
  });

  it("le solde recopie la commande : son cadeau, à la valeur qu'elle a figée", async () => {
    const paid = ownedRetailOrder().view;
    const [line] = paid.lines;
    if (line === undefined) {
      throw new TypeError("la scène pose une ligne");
    }
    const gift = { ...line, quantity: 3, unitPriceTtcCents: 0, lineTotalTtcCents: 0, gift: true };
    const valued = {
      sku: line.sku,
      productName: line.productName,
      quantity: 3,
      vatRate: 5.5,
      allergens: null,
      unitValueMillicents: 2_000_000,
      unitValueTtcCents: 2_110,
    };
    const owned = ownedRetailOrder({}, { lines: [line, { ...gift, gift: true }], gifts: [valued] });

    const text = pdfText((await receiptDocuments().pdfOf(sale(), owned)).bytes);

    expect(text).toContain("offert");
    expect(text).toContain("valeur 21,10");
  });

  it("un livré incomplet dont le bon ne fait pas la vente est refusé", async () => {
    const notes = new FixedClientNotes([halfNote("BL-1")]);
    const documents = receiptDocuments({ order: retailOrder({ partial: true }), notes });
    await expect(documents.pdfOf(sale(), ownedRetailOrder())).rejects.toBeInstanceOf(
      RetailReceiptMismatchError,
    );
  });

  it("refuse une société inconnue plutôt qu'un reçu sans vendeur", async () => {
    const documents = receiptDocuments({ identities: new FixedIdentities() });
    await expect(documents.pdfOf(sale(), ownedRetailOrder())).rejects.toBeInstanceOf(
      RetailReceiptSellerUnknownError,
    );
  });
});
