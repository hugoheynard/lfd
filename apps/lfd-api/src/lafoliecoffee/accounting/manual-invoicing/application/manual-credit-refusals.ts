import type {
  StandaloneCreditNoteRefusalCode,
  StandaloneCreditNoteRefusedError,
} from "../../../../invoicing/channels/requests/index.js";
import type { AppError } from "../../../../platform/shared/errors/app-error.js";
import {
  ManualCreditAmountNotPositiveError,
  ManualCreditExceedsRemainingError,
  ManualInvoiceToCreditNotFoundError,
  OfferedManualInvoiceCreditError,
} from "../domain/errors/manual-credit-note-errors.js";

type Translate = (refused: StandaloneCreditNoteRefusedError, invoiceId: string) => AppError;

/** Un refus par code, dit dans les mots de la facture libre. */
const TRANSLATIONS: Readonly<Record<StandaloneCreditNoteRefusalCode, Translate>> = {
  credit_invoice_not_found: (_refused, invoiceId) =>
    new ManualInvoiceToCreditNotFoundError(invoiceId),
  credit_not_standalone: (_refused, invoiceId) => new ManualInvoiceToCreditNotFoundError(invoiceId),
  credit_nothing_due: (refused) => new OfferedManualInvoiceCreditError(refused.invoiceRef),
  credit_amount_not_positive: (refused) =>
    new ManualCreditAmountNotPositiveError(refused.invoiceRef),
  credit_exceeds_remaining: (refused) =>
    new ManualCreditExceedsRemainingError(refused.invoiceRef, refused.remainingCents ?? 0),
};

/**
 * Les codes de refus de l'avoir d'une facture sans bon, dits dans les mots
 * de la facture libre — chacun nomme le cas et le geste de sortie.
 */
export function manualCreditRefusal(
  refused: StandaloneCreditNoteRefusedError,
  invoiceId: string,
): AppError {
  return TRANSLATIONS[refused.refusal](refused, invoiceId);
}
