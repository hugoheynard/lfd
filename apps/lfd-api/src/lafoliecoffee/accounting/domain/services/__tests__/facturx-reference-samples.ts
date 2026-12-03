import { breakdownOf } from "../../../../../invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { guarded } from "./guarded-fixtures.js";
import { Invoice } from "../../../../../invoicing/invoice/domain/entities/invoice.js";
import {
  BANK_CARD,
  SEPA_DIRECT_DEBIT,
  type InvoiceOrderReference,
} from "../../../../../invoicing/invoice/domain/entities/invoice.types.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import type { FrozenInvoiceOrder } from "../invoice-dossier.types.js";
import { invoiceFromDossier } from "../invoice-from-dossier.js";
import { orderPretaxCents } from "../invoice-order-consistency.js";
import { billedLine, realisticInput } from "./facturx-sample-input.js";
import { frozenBon, goodsLine } from "./per-order-cycle-fixtures.js";

/**
 * **Les pièces témoins qui portent la référence de commande du client**
 * (`reference-de-commande-du-client.md`, § 5 et § 6) : la note des
 * commandes la cite, BT-13 la porte quand elle est unique, et la page de
 * correspondance des bons s'ajoute au PDF. Elles passent le Schematron, le
 * XSD et veraPDF avec les autres (`facturXSamples`). Les dates ne sont
 * comparées qu'entre elles.
 */

interface ReferencedBon {
  readonly frozen: FrozenInvoiceOrder;
  readonly externalOrderNumber?: string;
  readonly deliveryNote: string;
}

/** La facture du mois de ces bons, par le chemin d'émission réel, chaque bon avec son HT. */
function monthlyOf(id: string, bons: readonly ReferencedBon[]): Invoice {
  const computed = simulateInvoiceDossier(bons.map((bon) => bon.frozen)).invoice;
  const orders: InvoiceOrderReference[] = bons.map((bon, index) => ({
    reference: bon.frozen.reference,
    receivedOn: `2026-09-${String(10 + index)}`,
    deliveryNoteNumbers: [bon.deliveryNote],
    pretaxCents: orderPretaxCents(bon.frozen),
    ...(bon.externalOrderNumber === undefined
      ? {}
      : { externalOrderNumber: bon.externalOrderNumber }),
  }));
  const {
    lines: _lines,
    vat: _vat,
    ...issue
  } = realisticInput({
    id,
    orders,
    paymentMeans: { code: SEPA_DIRECT_DEBIT, mandateReference: "RUM-LFD-000042" },
  });
  return invoiceFromDossier({ ...issue, orders: guarded(issue.orders), computed });
}

/** Deux références, la première sur deux bons, et un bon sans : BT-13 reste vide. */
function twoReferencesAndOneWithout(): Invoice {
  return monthlyOf("inv_references", [
    {
      frozen: frozenBon({
        reference: "ORD-1042",
        lines: [goodsLine("PAIN", 5.5, 2_315)],
        deliveryFeeCents: 250,
      }),
      externalOrderNumber: "PO-2026-0778",
      deliveryNote: "BL-1042-1",
    },
    {
      frozen: frozenBon({
        reference: "ORD-1045",
        lines: [goodsLine("JUS", 20, 541)],
        pickupDiscountCents: 41,
      }),
      deliveryNote: "BL-1045-1",
    },
    {
      frozen: frozenBon({ reference: "ORD-1050", lines: [goodsLine("PAIN", 5.5, 1_808)] }),
      externalOrderNumber: "PO-2026-0778",
      deliveryNote: "BL-1050-1",
    },
    {
      frozen: frozenBon({
        reference: "ORD-1063",
        lines: [goodsLine("FLAN", 10, 1_980)],
        voucherCents: 100,
      }),
      externalOrderNumber: "PO-2026-0791",
      deliveryNote: "BL-1063-1",
    },
  ]);
}

/** Tous les bons du mois sur la même référence : BT-13 la porte (§ 6). */
function oneReferenceForTheMonth(): Invoice {
  return monthlyOf("inv_single_reference", [
    {
      frozen: frozenBon({ reference: "ORD-2001", lines: [goodsLine("PAIN", 5.5, 1_200)] }),
      externalOrderNumber: "PO-2026-0800",
      deliveryNote: "BL-2001-1",
    },
    {
      frozen: frozenBon({ reference: "ORD-2002", lines: [goodsLine("JUS", 20, 640)] }),
      externalOrderNumber: "PO-2026-0800",
      deliveryNote: "BL-2002-1",
    },
  ]);
}

const CARD_LINES = [billedLine("PAIN", 5.5, 1_000), billedLine("JUS", 20, 500)];

/** La facture carte d'un bon qui porte sa référence : BT-13 la porte. */
function cardWithReference(): Invoice {
  const vat = breakdownOf(CARD_LINES);
  return Invoice.issue(
    realisticInput({
      id: "inv_card_reference",
      orders: [
        {
          reference: "ORD-001",
          receivedOn: "2026-09-29",
          externalOrderNumber: "PO-CARTE-12",
          pretaxCents: vat.taxableBaseCents,
        },
      ],
      lines: CARD_LINES,
      vat,
      dueOn: "2026-09-30",
      paymentMeans: { code: BANK_CARD },
      prepayment: { amountCents: vat.totalCents, paidOn: "2026-09-28" },
    }),
  );
}

export function referenceSamples(): readonly {
  readonly name: string;
  readonly invoice: Invoice;
}[] {
  return [
    { name: "references-du-client", invoice: twoReferencesAndOneWithout() },
    { name: "reference-unique-du-mois", invoice: oneReferenceForTheMonth() },
    { name: "carte-avec-reference", invoice: cardWithReference() },
  ];
}
