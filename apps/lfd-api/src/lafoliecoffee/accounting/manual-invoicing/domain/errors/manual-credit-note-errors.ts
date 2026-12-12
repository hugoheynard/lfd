import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de **l'avoir d'une facture libre** (`plan-facture-libre.md`,
 * § 2.6 bis). Lus par la comptabilité sans le code sous les yeux : chacun
 * nomme le cas réel et le geste de sortie.
 */

const CENTS_PER_EURO = 100;

/** `4220` → `42,20 €`. */
function euros(cents: number): string {
  const whole = Math.trunc(cents / CENTS_PER_EURO);
  const rest = String(cents % CENTS_PER_EURO).padStart(2, "0");
  return `${String(whole)},${rest} €`;
}

/** La pièce n'existe pas, ou n'est pas une facture libre. */
export class ManualInvoiceToCreditNotFoundError extends ResourceNotFoundError {
  constructor(invoiceId: string) {
    super(
      "accounting.manual_credit_note.invoice_not_found",
      `La pièce ${invoiceId} n'est pas une facture libre (inconnue, avoir, ou facture du mois) : ` +
        "un avoir se fait ici sur une facture émise depuis « Facture libre ». Rouvrir la facture depuis la liste.",
    );
  }
}

/** Une facture offerte (rien à payer) ne se crédite pas. */
export class OfferedManualInvoiceCreditError extends BusinessError {
  constructor(invoiceNumber: string) {
    super(
      "accounting.manual_credit_note.offered",
      `La facture ${invoiceNumber} est offerte (0,00 €) : il n'y a rien à créditer. ` +
        "Aucun avoir à émettre ; si la facture est fausse, émettre une nouvelle facture libre.",
    );
  }
}

/** Un montant nul ou négatif. */
export class ManualCreditAmountNotPositiveError extends DomainError {
  constructor(invoiceNumber: string) {
    super(
      "accounting.manual_credit_note.amount_not_positive",
      `L'avoir sur la facture ${invoiceNumber} porte un montant TTC positif, en centimes : ` +
        "saisir le montant à rendre, ou choisir « avoir total ».",
    );
  }
}

/** Au-delà de ce qui reste à créditer, avoirs précédents déduits. */
export class ManualCreditExceedsRemainingError extends BusinessError {
  constructor(invoiceNumber: string, remainingCents: number) {
    super(
      "accounting.manual_credit_note.exceeds_remaining",
      remainingCents === 0
        ? `La facture ${invoiceNumber} est déjà entièrement créditée par ses avoirs : rien ne reste à créditer.`
        : `Il reste ${euros(remainingCents)} TTC à créditer sur la facture ${invoiceNumber}, ` +
            "avoirs déjà émis déduits : saisir au plus ce montant, ou choisir « avoir total ».",
    );
  }
}
