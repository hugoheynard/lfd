import { millicentsFromCents, type InvoiceVatBreakdown } from "@lfd/money";

import type {
  InvoiceAllowanceChargeReason,
  InvoiceDocumentLineV3,
} from "../../../documents/domain/entities/invoice-document.types.js";
import { INVOICE_BODY_V3, type InvoiceState } from "../entities/invoice.types.js";
import { StandaloneCreditNoteRefusedError } from "../errors/standalone-credit-note-errors.js";
import { refundCreditNote, remainingTtcCents } from "./refund-credit-note.js";

/**
 * **La ventilation de l'avoir d'une facture sans bon**
 * (`documentation/comptabilite/facturation/plan-facture-libre.md`, § 2.6 bis,
 * § 2.12 sexies). Pure, agnostique de l'application : la facture, ses avoirs
 * déjà émis et le montant sont donnés.
 *
 * - **L'avoir total d'une facture encore entière** (aucun avoir avant, ou un
 *   montant égal à son TTC) reprend la pièce à l'identique : ses lignes, ses
 *   groupes, ses remises de ligne, ses remises et frais de document et leurs
 *   motifs, sa ventilation.
 * - **Sinon**, le montant TTC se ventile au prorata de ce qui reste sur
 *   chaque taux — bases imposables, donc remises et frais compris — par
 *   `refundCreditNote` : une ligne par taux, le reste exact au solde, aucune
 *   part au-delà de ce qui reste (`assertWithinCorrected` le revérifie).
 *   Un « total » après un avoir partiel est ce solde.
 */

/** Ce que l'appelant crédite : un montant TTC, ou tout ce qui reste. */
export type StandaloneCreditAmount =
  { readonly kind: "amount"; readonly amountCents: number } | { readonly kind: "total" };

/** Le corps v3 d'un avoir : ses lignes, ses motifs de document, sa ventilation. */
export interface StandaloneCreditNoteBody {
  readonly lines: readonly InvoiceDocumentLineV3[];
  readonly allowanceChargeReasons: readonly InvoiceAllowanceChargeReason[];
  readonly vat: InvoiceVatBreakdown;
}

const ONE_PIECE_THOUSANDTHS = 1_000;

/**
 * @throws {StandaloneCreditNoteRefusedError} `credit_not_standalone`,
 *   `credit_nothing_due`, `credit_amount_not_positive`, `credit_exceeds_remaining`
 *   — dans cet ordre.
 */
export function standaloneCreditNoteBodyOf(
  corrected: InvoiceState,
  prior: readonly InvoiceState[],
  amount: StandaloneCreditAmount,
): StandaloneCreditNoteBody {
  if (corrected.bodyVersion !== INVOICE_BODY_V3 || corrected.correctedInvoiceId !== null) {
    throw new StandaloneCreditNoteRefusedError("credit_not_standalone", corrected.number);
  }
  if (corrected.nothingDue) {
    throw new StandaloneCreditNoteRefusedError("credit_nothing_due", corrected.number);
  }
  const priorVat = prior.map((note) => note.vat);
  const left = remainingTtcCents(corrected.vat, priorVat);
  const cents = amount.kind === "total" ? left : amount.amountCents;
  if (amount.kind === "amount" && (!Number.isSafeInteger(cents) || cents <= 0)) {
    throw new StandaloneCreditNoteRefusedError("credit_amount_not_positive", corrected.number);
  }
  if (cents <= 0 || cents > left) {
    throw new StandaloneCreditNoteRefusedError(
      "credit_exceeds_remaining",
      corrected.number,
      Math.max(left, 0),
    );
  }
  if (prior.length === 0 && cents === corrected.vat.totalCents) {
    return {
      lines: [...corrected.lines],
      allowanceChargeReasons: [...corrected.allowanceChargeReasons],
      vat: corrected.vat,
    };
  }
  return proratedBody(corrected.vat, priorVat, cents, corrected.number);
}

/** Une ligne par taux, au prorata de ce qui reste. */
function proratedBody(
  vat: InvoiceVatBreakdown,
  prior: readonly InvoiceVatBreakdown[],
  cents: number,
  number: string,
): StandaloneCreditNoteBody {
  const note = refundCreditNote(vat, prior, cents);
  if (note === null) {
    throw new StandaloneCreditNoteRefusedError("credit_exceeds_remaining", number);
  }
  return {
    lines: note.vat.categories.map((category) => ({
      label: `Avoir sur la facture ${number}`,
      unitCode: "H87",
      quantityThousandths: ONE_PIECE_THOUSANDTHS,
      unitPriceMillicents: millicentsFromCents(category.taxableBaseCents),
      vatRate: category.rate,
      amountCents: category.taxableBaseCents,
    })),
    allowanceChargeReasons: [],
    vat: note.vat,
  };
}
