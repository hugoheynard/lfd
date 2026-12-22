import {
  millicentsFromCents,
  prorateRefund,
  type InvoiceVatBreakdown,
  type InvoiceVatCategory,
} from "@lfd/money";

import type { InvoiceDocumentLine } from "../../../documents/domain/entities/invoice-document.types.js";

/**
 * **L'avoir d'un remboursement** (plan `facture-carte-et-remboursements.md` ; arbitrage A9) : Stripe rend un montant, pas des
 * produits. Le montant se ventile donc par taux au **prorata** de ce que la
 * facture porte encore, et le remboursement qui **solde** prend le reste
 * exact, base et TVA, taux par taux — la somme des avoirs égale alors la
 * facture au centime, et `assertWithinCorrected` ne refuse jamais le dernier.
 *
 * Pur : la facture, les avoirs déjà émis et le montant sont donnés.
 */

/** Le libellé de la ligne d'un avoir de remboursement — une par taux. */
export const REFUND_LINE_LABEL = "Remboursement";
/** La référence de cette ligne : une valeur, pas un produit du catalogue. */
export const REFUND_LINE_SKU = "REMBOURSEMENT";

const ONE_PIECE_THOUSANDTHS = 1_000;

/** Ce qui reste à corriger sur un taux : base, TVA, et leur somme. */
interface RateLeft {
  readonly rate: number;
  readonly baseCents: number;
  readonly vatCents: number;
  readonly ttcCents: number;
}

/** Ce qui reste à corriger sur la facture, taux par taux — et en TTC. */
export function remainingByRate(
  invoice: InvoiceVatBreakdown,
  prior: readonly InvoiceVatBreakdown[],
): readonly RateLeft[] {
  return invoice.categories.map((category) => {
    const already = prior.flatMap((b) => b.categories.filter((c) => c.rate === category.rate));
    const baseCents = category.taxableBaseCents - sum(already.map((c) => c.taxableBaseCents));
    const vatCents = category.vatCents - sum(already.map((c) => c.vatCents));
    return { rate: category.rate, baseCents, vatCents, ttcCents: baseCents + vatCents };
  });
}

/** Le TTC qui reste à corriger. */
export function remainingTtcCents(
  invoice: InvoiceVatBreakdown,
  prior: readonly InvoiceVatBreakdown[],
): number {
  return sum(remainingByRate(invoice, prior).map((left) => left.ttcCents));
}

/** La ventilation et les lignes d'un avoir. */
export interface RefundCreditNote {
  readonly vat: InvoiceVatBreakdown;
  readonly lines: readonly InvoiceDocumentLine[];
}

/**
 * Ventile `refundCents` (TTC) sur ce qui reste à corriger, par le partage que
 * la vente à un particulier emploie aussi (`prorateRefund`) : le reste exact
 * au solde, le prorata du restant sinon.
 *
 * @returns `null` quand le montant est nul ou dépasse ce qui reste : il n'y a
 *   pas d'avoir juste à émettre, l'appelant le signale.
 */
export function refundCreditNote(
  invoice: InvoiceVatBreakdown,
  prior: readonly InvoiceVatBreakdown[],
  refundCents: number,
): RefundCreditNote | null {
  const parts = prorateRefund(remainingByRate(invoice, prior), refundCents);
  if (parts === null) {
    return null;
  }
  const categories = parts.map((part) => categoryOf(part.rate, part.baseCents, part.vatCents));
  return { vat: breakdownOf(categories), lines: categories.map(lineOf) };
}

function categoryOf(rate: number, base: number, vat: number): InvoiceVatCategory {
  return {
    rate,
    goodsHtCents: base,
    allowances: [],
    charges: [],
    taxableBaseCents: base,
    vatCents: vat,
  };
}

function breakdownOf(categories: readonly InvoiceVatCategory[]): InvoiceVatBreakdown {
  const base = sum(categories.map((c) => c.taxableBaseCents));
  const vat = sum(categories.map((c) => c.vatCents));
  return {
    categories,
    goodsHtCents: base,
    allowancesCents: 0,
    chargesCents: 0,
    taxableBaseCents: base,
    vatCents: vat,
    totalCents: base + vat,
  };
}

function lineOf(category: InvoiceVatCategory): InvoiceDocumentLine {
  return {
    label: REFUND_LINE_LABEL,
    itemReference: REFUND_LINE_SKU,
    unitCode: "H87",
    quantityThousandths: ONE_PIECE_THOUSANDTHS,
    unitPriceMillicents: millicentsFromCents(category.taxableBaseCents),
    vatRate: category.rate,
    amountCents: category.taxableBaseCents,
  };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
