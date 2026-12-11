import type { InvoiceVatPart } from "@lfd/money";

import type { InvoiceDocument } from "../entities/invoice-document.types.js";
import { documentPartReason } from "./facturx-settlement.js";
import { CONTENT_WIDTH, type InvoiceSheet, LEFT, MM, type TextStyle } from "./invoice-pdf-sheet.js";
import { euros } from "./invoice-pdf-wording.js";

/**
 * **Les remises et frais de document d'un corps v3, nommés**
 * (`plan-facture-libre.md`, § 2.9) : sous les lignes, une phrase par remise
 * (BG-20) et par frais (BG-21), avec son motif — le même que le Factur-X
 * (`documentPartReason`) — et son montant tous taux confondus. La
 * ventilation par taux reste dans le tableau de TVA.
 *
 * Une pièce v2 ne porte pas de motifs de document : rien ne s'imprime, et
 * son rendu ne bouge pas d'un octet.
 */

const ROW: TextStyle = { size: 9 };
const AMOUNT_WIDTH = 35 * MM;
const LABEL_WIDTH = CONTENT_WIDTH - AMOUNT_WIDTH;
const GAP = 3 * MM;

interface NamedPart {
  readonly isCharge: boolean;
  readonly reason: string;
  readonly amountCents: number;
}

/** Les remises puis les frais, chacun une fois, dans l'ordre de la ventilation. */
function namedPartsOf(state: InvoiceDocument): readonly NamedPart[] {
  const reasons = state.allowanceChargeReasons ?? [];
  const totals = new Map<string, NamedPart>();
  const add = (isCharge: boolean, part: InvoiceVatPart): void => {
    const id = `${String(isCharge)}:${part.key}`;
    const known = totals.get(id);
    totals.set(id, {
      isCharge,
      reason: known?.reason ?? documentPartReason(isCharge, part, reasons),
      amountCents: (known?.amountCents ?? 0) + part.amountCents,
    });
  };
  for (const category of state.vat.categories) {
    category.allowances.forEach((part) => {
      add(false, part);
    });
  }
  for (const category of state.vat.categories) {
    category.charges.forEach((part) => {
      add(true, part);
    });
  }
  return [...totals.values()].filter((part) => part.amountCents !== 0);
}

/** Le bloc des remises et frais nommés ; rien pour une pièce v2 ou sans remise ni frais. */
export function drawDocumentAllowanceCharges(sheet: InvoiceSheet, state: InvoiceDocument): void {
  if (state.allowanceChargeReasons === undefined) {
    return;
  }
  const parts = namedPartsOf(state);
  if (parts.length === 0) {
    return;
  }
  for (const part of parts) {
    const height = sheet.heightOf(part.reason, { ...ROW, width: LABEL_WIDTH }) + 1 * MM;
    sheet.ensure(height);
    const sign = part.isCharge ? "+" : "−";
    const top = sheet.y;
    sheet.put(part.reason, LEFT, top, { ...ROW, width: LABEL_WIDTH });
    sheet.put(`${sign}${euros(part.amountCents)} HT`, LEFT + LABEL_WIDTH, top, {
      ...ROW,
      width: AMOUNT_WIDTH,
      align: "right",
    });
    sheet.advance(height);
  }
  sheet.advance(GAP);
}
