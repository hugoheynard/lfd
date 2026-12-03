import {
  breakdownOf,
  LINES,
} from "../../../../invoice/domain/entities/__tests__/invoice-fixtures.js";
import {
  COMMERCIAL_INVOICE,
  CREDIT_NOTE,
  type InvoiceOrderReference,
} from "../../../../invoice/domain/entities/invoice.types.js";
import { orderCorrespondenceOf } from "../invoice-order-correspondence.js";

/**
 * **La correspondance des bons** (`reference-de-commande-du-client.md`,
 * § 5) : les groupes, leur ordre, leurs sous-totaux et le total. Les
 * jours ne sont comparés à aucune horloge.
 */

const VAT = breakdownOf(LINES);

function bon(
  reference: string,
  pretaxCents: number,
  externalOrderNumber?: string,
): InvoiceOrderReference {
  return {
    reference,
    receivedOn: "2026-11-04",
    deliveryNoteNumbers: [`BL-${reference}-1`],
    pretaxCents,
    ...(externalOrderNumber === undefined ? {} : { externalOrderNumber }),
  };
}

/** Les bons de l'exemple du plan, dans l'ordre de la pièce : 778, sans, 791, 778. */
const ORDERS = [
  bon("ORD-1042", 2_315, "PO-2026-0778"),
  bon("ORD-1045", 541),
  bon("ORD-1063", 1_980, "PO-2026-0791"),
  bon("ORD-1050", VAT.taxableBaseCents - 2_315 - 541 - 1_980, "PO-2026-0778"),
];

describe("orderCorrespondenceOf — la page n'existe que si un bon porte une référence", () => {
  it("aucune référence : pas de page, la pièce garde ses octets", () => {
    const orders = ORDERS.map(({ externalOrderNumber: _ref, ...order }) => order);

    expect(orderCorrespondenceOf({ type: COMMERCIAL_INVOICE, orders, vat: VAT })).toBeNull();
  });
});

describe("orderCorrespondenceOf — une facture", () => {
  const page = orderCorrespondenceOf({ type: COMMERCIAL_INVOICE, orders: ORDERS, vat: VAT });

  it("regroupe par référence, dans l'ordre de la première commande, « Sans référence » en dernier", () => {
    expect(page?.groups.map((group) => group.externalOrderNumber)).toEqual([
      "PO-2026-0778",
      "PO-2026-0791",
      null,
    ]);
    expect(page?.groups.map((group) => group.rows.map((row) => row.reference))).toEqual([
      ["ORD-1042", "ORD-1050"],
      ["ORD-1063"],
      ["ORD-1045"],
    ]);
  });

  it("une ligne par bon : sa réception, notre commande, ses BL, son HT", () => {
    expect(page?.groups[1]?.rows).toEqual([
      {
        receivedOn: "2026-11-04",
        reference: "ORD-1063",
        deliveryNoteNumbers: ["BL-ORD-1063-1"],
        pretaxCents: 1_980,
      },
    ]);
  });

  it("un sous-total par référence, et les sous-totaux font le HT de la facture", () => {
    const subtotals = page?.groups.map((group) => group.subtotalCents ?? Number.NaN) ?? [];

    expect(subtotals).toEqual([VAT.taxableBaseCents - 541 - 1_980, 1_980, 541]);
    expect(page?.totalPretaxCents).toBe(VAT.taxableBaseCents);
    expect(subtotals.reduce((total, cents) => total + cents, 0)).toBe(VAT.taxableBaseCents);
  });

  it("tous les bons référencés : pas de groupe « Sans référence »", () => {
    const referenced = ORDERS.filter((order) => order.externalOrderNumber !== undefined);
    const only = orderCorrespondenceOf({ type: COMMERCIAL_INVOICE, orders: referenced, vat: VAT });

    expect(only?.groups.map((group) => group.externalOrderNumber)).toEqual([
      "PO-2026-0778",
      "PO-2026-0791",
    ]);
  });
});

describe("orderCorrespondenceOf — un avoir ne donne que les références (§ 5)", () => {
  const credited = ORDERS.map(({ pretaxCents: _ht, ...order }) => order);
  const page = orderCorrespondenceOf({ type: CREDIT_NOTE, orders: credited, vat: VAT });

  it("les mêmes groupes, sans aucun montant", () => {
    expect(page?.groups.map((group) => group.externalOrderNumber)).toEqual([
      "PO-2026-0778",
      "PO-2026-0791",
      null,
    ]);
    expect(page?.groups.flatMap((group) => group.rows.map((row) => row.pretaxCents))).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(page?.groups.map((group) => group.subtotalCents)).toEqual([null, null, null]);
    expect(page?.totalPretaxCents).toBeNull();
  });
});
