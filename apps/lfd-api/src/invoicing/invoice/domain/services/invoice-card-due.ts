import type { Invoice } from "../entities/invoice.js";
import { amountDueCents, isCardToPay } from "../entities/invoice-prepayment.js";

/** Ce que la facture doit encore, avant et après son règlement par carte. */
export interface InvoiceCardDue {
  /** TTC + arrondi − déjà payé − avoirs émis ; jamais négatif. */
  readonly beforeCardCents: number;
  /** Ce qui reste une fois le règlement par carte déduit ; jamais négatif. */
  readonly remainingCents: number;
}

/**
 * **Le reste dû d'une facture à payer par carte** (plan
 * `plan-facture-payee-par-lien.md`, § 4.2) — lu à chaque ouverture de la
 * page, jamais figé sur le lien : un avoir posé après l'envoi est pris en
 * compte. Les avoirs comptent pour leur TTC.
 */
export function invoiceCardDueOf(
  invoice: Invoice,
  creditNotes: readonly Invoice[],
  settledCents: number,
): InvoiceCardDue {
  const credited = creditNotes.reduce((total, note) => total + note.totalTtcCents, 0);
  const beforeCardCents = Math.max(0, amountDueCents(invoice.toState()) - credited);
  return { beforeCardCents, remainingCents: Math.max(0, beforeCardCents - settledCents) };
}

/** Pourquoi une facture à payer ne se paie plus par son lien ; `null` : elle se paie. */
export type InvoiceCardStanding =
  | { readonly payable: true; readonly amountCents: number }
  | { readonly payable: false; readonly reason: "settled" | "cancelled" };

/**
 * **Payable, réglée ou annulée** — la table B4 du plan : `cancelled` quand
 * les avoirs ont tout crédité, `settled` quand le règlement par carte a
 * couvert le reste, payable du reste sinon.
 */
export function invoiceCardStandingOf(due: InvoiceCardDue): InvoiceCardStanding {
  if (due.beforeCardCents === 0) {
    return { payable: false, reason: "cancelled" };
  }
  return due.remainingCents === 0
    ? { payable: false, reason: "settled" }
    : { payable: true, amountCents: due.remainingCents };
}

/** Une facture (380) émise au moyen carte, sans montant déjà payé : la seule qu'un lien règle. */
export function isLinkPayable(invoice: Invoice): boolean {
  return !invoice.isCreditNote && isCardToPay(invoice.toState());
}
