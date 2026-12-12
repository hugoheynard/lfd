import type {
  ManualInvoiceAdjustmentView,
  ManualInvoiceCalculationView,
  ManualInvoiceLineView,
} from "@lfd/backoffice-contracts";
import type { InvoiceVatBreakdown } from "@lfd/money";

import type {
  ManualDocumentLine,
  ManualInvoiceBody,
} from "../domain/services/manual-invoice-input.js";

/**
 * **Le calcul d'une facture libre, tel que l'écran le montre** — celui de
 * l'aperçu (avant l'émission) comme celui d'une pièce émise : la même
 * forme, lue sur le même calcul, pour que l'aperçu et la facture tombent au
 * centime.
 */
export function manualCalculationViewOf(body: ManualInvoiceBody): ManualInvoiceCalculationView {
  const { vat } = body;
  return {
    lines: body.lines.map(lineViewOf),
    adjustments: adjustmentsOf(body),
    categories: vat.categories.map((category) => ({
      rate: category.rate,
      goodsHtCents: category.goodsHtCents,
      taxableBaseCents: category.taxableBaseCents,
      vatCents: category.vatCents,
    })),
    goodsHtCents: vat.goodsHtCents,
    allowancesCents: vat.allowancesCents,
    chargesCents: vat.chargesCents,
    taxableBaseCents: vat.taxableBaseCents,
    vatCents: vat.vatCents,
    totalCents: vat.totalCents,
  };
}

function lineViewOf(line: ManualDocumentLine): ManualInvoiceLineView {
  return {
    label: line.label,
    itemReference: line.itemReference ?? null,
    heading: line.heading ?? null,
    unitCode: line.unitCode,
    quantityThousandths: line.quantityThousandths,
    unitPriceMillicents: line.unitPriceMillicents,
    grossUnitPriceMillicents: line.grossUnitPriceMillicents ?? null,
    vatRate: line.vatRate,
    amountCents: line.amountCents,
    lineAllowanceCents: line.lineAllowance?.amountCents ?? null,
    allowanceReasons: [
      ...(line.allowanceReasons ?? []),
      ...(line.lineAllowance === undefined ? [] : [line.lineAllowance.reason]),
    ],
  };
}

/** Chaque remise puis chaque frais de document, tous taux confondus, avec son motif. */
function adjustmentsOf(body: ManualInvoiceBody): readonly ManualInvoiceAdjustmentView[] {
  const reasonOf = (isCharge: boolean, key: string): string =>
    body.allowanceChargeReasons.find((entry) => entry.isCharge === isCharge && entry.key === key)
      ?.reason ?? key;
  const summed = (isCharge: boolean): ManualInvoiceAdjustmentView[] =>
    [...totalsByKey(body.vat, isCharge)].map(([key, amountCents]) => ({
      isCharge,
      key,
      reason: reasonOf(isCharge, key),
      amountCents,
    }));
  return [...summed(false), ...summed(true)];
}

function totalsByKey(vat: InvoiceVatBreakdown, isCharge: boolean): Map<string, number> {
  const totals = new Map<string, number>();
  for (const category of vat.categories) {
    for (const part of isCharge ? category.charges : category.allowances) {
      totals.set(part.key, (totals.get(part.key) ?? 0) + part.amountCents);
    }
  }
  return totals;
}
