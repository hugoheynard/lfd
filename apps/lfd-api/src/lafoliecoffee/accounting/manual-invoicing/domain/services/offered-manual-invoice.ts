import { invoiceVatBreakdown } from "@lfd/money";

import {
  OfferedInvoiceAdjustmentError,
  OfferedLineWithoutPriceError,
} from "../errors/manual-invoice-issuance-errors.js";
import type { ManualInvoiceBody, ManualInvoiceInput } from "./manual-invoice-input.js";
import { lineName, manualDocumentLines } from "./manual-invoice-lines.js";

/** Le motif imprimé de la remise d'une ligne offerte. */
export const OFFERED_LINE_REASON = "Offert (remise de 100 %)";

/**
 * **La facture offerte** (`plan-facture-libre.md`, § 2.5, § 2.12 ter) : ses
 * lignes à leur prix, chacune remisée à 100 % (BT-147 : prix brut, prix net
 * nul), donc un HT, une TVA et un TTC nuls — une pièce « rien à payer ».
 * Elle ne passe pas par les remises du calcul, qui refusent une ligne
 * annulée : la remise de 100 % n'existe que sur ce chemin. Sans autre remise
 * ni frais : il n'y aurait rien sur quoi les porter.
 *
 * @throws {OfferedInvoiceAdjustmentError} une remise, une livraison ou un frais saisi.
 * @throws {OfferedLineWithoutPriceError} une ligne sans prix.
 * @throws ce que `manualDocumentLines` refuse de la forme des lignes.
 */
export function offeredManualInvoice(input: ManualInvoiceInput): ManualInvoiceBody {
  if (hasAdjustments(input)) {
    throw new OfferedInvoiceAdjustmentError();
  }
  const lines = manualDocumentLines(input).map((line, index) => {
    if (line.unitPriceMillicents <= 0) {
      throw new OfferedLineWithoutPriceError(lineName(index + 1, line.label));
    }
    return {
      ...line,
      unitPriceMillicents: 0,
      grossUnitPriceMillicents: line.unitPriceMillicents,
      allowanceReasons: [OFFERED_LINE_REASON],
      amountCents: 0,
    };
  });
  return {
    lines,
    allowanceChargeReasons: [],
    vat: invoiceVatBreakdown({
      goods: lines.map((line) => ({ htCents: 0, vatRate: line.vatRate })),
      allowances: [],
      charges: [],
    }),
  };
}

function hasAdjustments(input: ManualInvoiceInput): boolean {
  const discountedEntry = input.entries.some((entry) =>
    entry.kind === "line"
      ? entry.line.discount !== undefined
      : entry.discount !== undefined || entry.lines.some((line) => line.discount !== undefined),
  );
  return (
    discountedEntry ||
    input.documentDiscount !== undefined ||
    input.deliveryCents !== undefined ||
    (input.fees ?? []).length > 0
  );
}
