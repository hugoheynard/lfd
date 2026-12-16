import { invoiceVatBreakdown, type InvoiceVatBreakdown } from "@lfd/money";

import type { InvoiceSellerFacts } from "../../services/invoice-request-refusals.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { InvoicePaymentTerms } from "../../../../issuer/domain/value-objects/invoice-payment-terms.js";
import type { InvoiceDocumentLine } from "../../../../documents/domain/entities/invoice-document.types.js";
import { Invoice, type IssueInvoiceInput } from "../invoice.js";
import type {
  InvoiceBuyer,
  InvoiceLineInput,
  InvoiceOrderReference,
  InvoiceSeller,
} from "../invoice.types.js";

/**
 * Les données des specs de la facture. Les dates ne sont comparées qu'entre
 * elles (émission, échéance, numéro) — jamais à l'horloge.
 */

export const ISSUED_ON = "2026-09-30";
export const DUE_ON = "2026-10-14";

export const TERMS = InvoicePaymentTerms.create({
  latePenaltyRateBasisPoints: 1_415,
  recoveryIndemnityCents: 4_000,
  earlyPaymentDiscount: "Pas d'escompte pour paiement anticipé.",
});

export const SELLER: InvoiceSeller = {
  legalEntityId: "le_1",
  name: "Crazeativity",
  legalForm: "SAS",
  siren: "900000001",
  vatNumber: "",
  rcs: "Chambéry",
  shareCapitalCents: 1_000_000,
  addressLines: ["Route de la Balme"],
  ics: "FR00ZZZ900001",
  creditorIban: "FR7630006000011234567890189",
  creditorBic: "CEPAFRPP751",
};

export const SELLER_FACTS: InvoiceSellerFacts = {
  legalEntityId: SELLER.legalEntityId,
  name: SELLER.name,
  legalForm: SELLER.legalForm,
  rcs: SELLER.rcs,
  vatNumber: "FR00900000001",
  archived: false,
  paymentTerms: TERMS,
  invoicePrefix: "LFD",
};

export const BUYER: InvoiceBuyer = {
  companyId: "c_port",
  name: "Boulangerie du Port",
  legalForm: "SARL",
  siret: "55210055400013",
  siren: "552100554",
  vatNumber: "FR89552100554",
  billingAddressLines: ["1 rue du Port", "73000 Chambéry", "France"],
};

/** Un prix de vitrine : la facture ne le multiplie jamais. */
const FIXTURE_UNIT_PRICE_MILLICENTS = 500_000;

export function line(
  sku: string,
  vatRate: number,
  amountCents: number,
  pieces = 1,
): InvoiceLineInput {
  return {
    sku,
    label: `Produit ${sku}`,
    unitCode: "H87",
    quantityThousandths: pieces * 1_000,
    // Le prix n'entre dans aucun invariant : le HT est repris des bons (F6).
    unitPriceMillicents: FIXTURE_UNIT_PRICE_MILLICENTS,
    vatRate,
    amountCents,
  };
}

export const LINES: readonly InvoiceLineInput[] = [
  line("PAIN", 5.5, 1_000, 2),
  line("JUS", 20, 500),
];

/** La ventilation que le simulateur aurait rendue pour ces lignes, sans remise ni frais. */
export function breakdownOf(lines: readonly InvoiceLineInput[]): InvoiceVatBreakdown {
  return invoiceVatBreakdown({
    goods: lines.map((l) => ({ htCents: l.amountCents, vatRate: l.vatRate })),
    allowances: [],
    charges: [],
  });
}

/**
 * Les bons d'une facture de spec, chacun avec un HT (§ 5) : ceux qui n'en
 * portent pas reçoivent leur part de la base imposable — toute la base sur le
 * premier, rien sur les autres. Une spec qui éprouve l'égalité donne ses HT
 * elle-même, et ne passe pas par ici.
 */
export function withPretax(
  orders: readonly InvoiceOrderReference[],
  vat: InvoiceVatBreakdown,
): readonly InvoiceOrderReference[] {
  const given = orders.reduce((total, order) => total + (order.pretaxCents ?? 0), 0);
  let rest = vat.taxableBaseCents - given;
  return orders.map((order) => {
    if (order.pretaxCents !== undefined) {
      return order;
    }
    const share = rest;
    rest = 0;
    return { ...order, pretaxCents: share };
  });
}

/**
 * Ce qu'une spec change à la facture de base : les bons en pièces citées
 (leurs gardes sont jugées par l'application, pas par l'agrégat), les lignes
 * dans les mots du commerce (composées au corps v2 comme l'émission le fait).
 */
export type IssueInputOverrides = Partial<Omit<IssueInvoiceInput, "orders" | "lines">> & {
  readonly orders?: readonly InvoiceOrderReference[];
  readonly lines?: readonly InvoiceLineInput[];
};

export function issueInput(overrides: IssueInputOverrides = {}): IssueInvoiceInput {
  const { orders, lines, ...input } = baseIssueInput(overrides);
  return {
    ...input,
    orders: withPretax(orders, input.vat),
    lines: lines.map(documentLineOf),
  };
}

function baseIssueInput(overrides: IssueInputOverrides): Omit<
  IssueInvoiceInput,
  "orders" | "lines"
> & {
  readonly orders: readonly InvoiceOrderReference[];
  readonly lines: readonly InvoiceLineInput[];
} {
  return {
    id: "inv_1",
    number: InvoiceNumber.compose("LFD", 2026, 1),
    issuingApplication: "lafoliecoffee",
    buyerKind: "company",
    issuedOn: ISSUED_ON,
    dueOn: DUE_ON,
    sellerFacts: SELLER_FACTS,
    seller: SELLER,
    buyer: BUYER,
    deliveryAddressLines: null,
    orders: [
      { reference: "ORD-001", receivedOn: "2026-09-12" },
      { reference: "ORD-002", receivedOn: "2026-09-13" },
    ],
    lines: LINES,
    vat: breakdownOf(LINES),
    paymentMeans: null,
    prepayment: null,
    ...overrides,
  };
}

export function issuedInvoice(): Invoice {
  return Invoice.issue(issueInput());
}

/**
 * Une ligne de spec au corps v2 : la référence, et la remise de ligne quand
 * elle en porte une. Les fixtures ne portent pas de complément de
 * remplacement ; ses textes sont composés par l'application.
 */
export function documentLineOf(line: InvoiceLineInput): InvoiceDocumentLine {
  const { priceDiscount } = line;
  return {
    label: line.label,
    itemReference: line.sku,
    unitCode: line.unitCode,
    quantityThousandths: line.quantityThousandths,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    amountCents: line.amountCents,
    ...(line.roundingCents === undefined ? {} : { roundingCents: line.roundingCents }),
    ...(priceDiscount === undefined
      ? {}
      : {
          grossUnitPriceMillicents: priceDiscount.grossUnitPriceMillicents,
          allowanceReasons: [...priceDiscount.labels],
        }),
  };
}

/** Deux pains à 10,00 € HT, remise entière : une vente ramenée à zéro. */
export const NOTHING_DUE_LINES: readonly InvoiceLineInput[] = [line("PAIN", 5.5, 1_000, 2)];

/** La ventilation de {@link NOTHING_DUE_LINES} : la remise client en efface toute la base. */
export function nothingDueBreakdown(): InvoiceVatBreakdown {
  return invoiceVatBreakdown({
    goods: [{ htCents: 1_000, vatRate: 5.5 }],
    allowances: [{ key: "company_discount", byRate: [{ vatRate: 5.5, amountCents: 1_000 }] }],
    charges: [],
  });
}

/**
 * Une facture **rien à payer** (plan des commandes à zéro, § 2.4) : total
 * nul, sans échéance ni moyen, un seul bon.
 */
export function nothingDueOverrides(): IssueInputOverrides {
  return {
    id: "inv_nothing_due",
    lines: NOTHING_DUE_LINES,
    vat: nothingDueBreakdown(),
    orders: [{ reference: "ORD-001", receivedOn: "2026-09-12" }],
    dueOn: null,
    paymentMeans: null,
    nothingDue: true,
  };
}
