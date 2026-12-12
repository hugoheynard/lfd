import { invoiceVatBreakdown, type InvoiceVatBreakdown } from "@lfd/money";

import type { InvoiceDocumentLineV3 } from "../../../../documents/domain/entities/invoice-document.types.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import type { IssueStandaloneInvoiceInput } from "../invoice.js";
import { BUYER, DUE_ON, ISSUED_ON, SELLER, SELLER_FACTS } from "./invoice-fixtures.js";

/**
 * La facture sans bon des specs (`plan-facture-libre.md`, § 2.9, § 2.12) :
 * deux groupes titrés, une ligne qui porte à la fois le rabais unitaire
 * BT-147 et la remise de ligne en montant BG-27, une remise et un frais de
 * document motivés. Les dates ne sont comparées qu'entre elles.
 */

export const DOCUMENT_DISCOUNT_KEY = "document_discount";
export const DELIVERY_KEY = "delivery_standard";

/** 10 croissants : brut 1,50 €, net 1,35 € (BT-147), 13,50 € − 1,20 € de remise de groupe. */
export const CROISSANTS: InvoiceDocumentLineV3 = {
  label: "Croissant",
  unitCode: "H87",
  quantityThousandths: 10_000,
  unitPriceMillicents: 135_000,
  grossUnitPriceMillicents: 150_000,
  allowanceReasons: ["Prix de saison"],
  vatRate: 5.5,
  amountCents: 1_230,
  heading: "Viennoiseries",
  lineAllowance: { amountCents: 120, reason: "Remise du groupe Viennoiseries" },
};

/** 4 pains au chocolat à 1,60 € : 6,40 € − 0,57 € de remise de groupe. */
export const PAINS_AU_CHOCOLAT: InvoiceDocumentLineV3 = {
  label: "Pain au chocolat",
  itemReference: "VIE-002",
  unitCode: "H87",
  quantityThousandths: 4_000,
  unitPriceMillicents: 160_000,
  vatRate: 5.5,
  amountCents: 583,
  heading: "Viennoiseries",
  lineAllowance: { amountCents: 57, reason: "Remise du groupe Viennoiseries" },
};

/** 2 mugs à 9,00 €, sans remise de ligne. */
export const MUGS: InvoiceDocumentLineV3 = {
  label: "Mug La Folie",
  unitCode: "H87",
  quantityThousandths: 2_000,
  unitPriceMillicents: 900_000,
  vatRate: 20,
  amountCents: 1_800,
  heading: "Objets",
};

export const STANDALONE_LINES: readonly InvoiceDocumentLineV3[] = [
  CROISSANTS,
  PAINS_AU_CHOCOLAT,
  MUGS,
];

/** La ventilation des lignes, la remise de document par taux, puis la livraison. */
export function standaloneBreakdown(
  lines: readonly InvoiceDocumentLineV3[] = STANDALONE_LINES,
): InvoiceVatBreakdown {
  return invoiceVatBreakdown({
    goods: lines.map((l) => ({ htCents: l.amountCents, vatRate: l.vatRate })),
    allowances: [
      {
        key: DOCUMENT_DISCOUNT_KEY,
        byRate: [
          { vatRate: 5.5, amountCents: 91 },
          { vatRate: 20, amountCents: 90 },
        ],
      },
    ],
    charges: [{ key: DELIVERY_KEY, byRate: [{ vatRate: 20, amountCents: 1_500 }] }],
  });
}

/** Une prestation de trois jours, avant l'émission : la fixture imprime une période (BG-14). */
export const STANDALONE_DELIVERY = { start: "2026-09-28", end: "2026-09-30" } as const;

export function standaloneInput(
  overrides: Partial<IssueStandaloneInvoiceInput> = {},
): IssueStandaloneInvoiceInput {
  return {
    id: "inv_free_1",
    number: InvoiceNumber.compose("LFD", 2026, 1),
    issuingApplication: "lafoliecoffee",
    buyerKind: "company",
    issuedOn: ISSUED_ON,
    dueOn: DUE_ON,
    sellerFacts: SELLER_FACTS,
    seller: SELLER,
    buyer: BUYER,
    deliveryAddressLines: ["Salle des fêtes", "73000 Chambéry", "France"],
    lines: STANDALONE_LINES,
    allowanceChargeReasons: [
      { isCharge: false, key: DOCUMENT_DISCOUNT_KEY, reason: "Remise commerciale 5 %" },
      { isCharge: true, key: DELIVERY_KEY, reason: "Livraison à la salle des fêtes" },
    ],
    vat: standaloneBreakdown(),
    paymentMeans: { code: "58" },
    prepayment: null,
    deliveryPeriod: STANDALONE_DELIVERY,
    ...overrides,
  };
}
