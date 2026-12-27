import {
  mandateReferenceOf,
  SEPA_CREDIT_TRANSFER,
  type InvoiceHead,
} from "../../../../invoicing/channels/body/index.js";
import type { BillingCycle } from "./billing-cycle.js";
import { noticeAmount, noticeDay } from "./collection-notice-wording.js";
import { dueFactsOf } from "../../../../invoicing/channels/documents/index.js";
import { periodLabelOf } from "./invoicing-closures.js";
import { publicDeadlineDaysOf } from "../../../../invoicing/channels/documents/index.js";

/** Ce que l'e-mail « Votre facture » imprime, mis en forme une fois. */
export interface InvoiceNoticeContent {
  readonly invoiceNumber: string;
  readonly sellerName: string;
  readonly buyerName: string;
  readonly issuedOn: string;
  readonly period: string | null;
  readonly total: string;
  readonly dueOn: string;
  /** Le délai légal d'une facture d'organisme public ; `null` hors public (T1″). */
  readonly publicPaymentDeadlineDays: number | null;
  readonly paymentMeans: string | null;
  /** Le numéro de la facture au virement, à reporter ; `null` pour tout autre moyen. */
  readonly bankTransferReference: string | null;
  readonly invoicesUrl: string;
  /** La commande que la facture porte à part ; absente d'une facture habituelle. */
  readonly separateOrderNumber?: string;
}

/** L'échéance d'une facture rien à payer, telle que l'e-mail l'imprime. */
export const NOTHING_DUE_NOTICE_DUE = "Aucune";

/** Le règlement d'une facture rien à payer, telle que l'e-mail l'imprime. */
export function nothingDueNoticeText(): string {
  return `Net à payer : ${noticeAmount(0)} — rien à régler`;
}

/**
 * Le contenu de l'e-mail d'une facture émise (E6). `null` pour un avoir
 * (`correctedInvoiceId`), ou une facture à payer sans échéance — une pièce
 * que l'émission refuse. Q3 ne prévient qu'à l'émission d'une facture. Une
 * facture rien à payer (plan des commandes à zéro, § 2.4) part aussi : sans
 * échéance, « Net à payer : 0,00 € — rien à régler ».
 *
 * Le moyen de paiement n'est écrit que s'il est figé sur la pièce (BG-16) :
 * jamais deviné du mandat du jour. Au virement, seule la référence part :
 * l'IBAN et le BIC ne figurent que sur la facture jointe (décidé par Hugo le
 * 2026-11-12), jamais dans les données d'un e-mail.
 *
 * La période est celle DU PAYEUR, rangée à l'émission (M4a) : « du 5 au 11
 * octobre 2026 » pour un hebdomadaire, plus le mois où elle s'achève.
 */
export function invoiceNoticeContent(
  state: InvoiceHead,
  period: BillingCycle | null,
  invoicesUrl: string,
  separateOrderNumber?: string,
): InvoiceNoticeContent | null {
  if (state.correctedInvoiceId !== null || (state.dueOn === null && !state.nothingDue)) {
    return null;
  }
  return {
    invoiceNumber: state.number,
    sellerName: state.seller.name,
    buyerName: state.buyer.name,
    issuedOn: noticeDay(state.issuedOn),
    period: period === null ? null : periodLabelOf(period),
    total: noticeAmount(state.vat.totalCents),
    dueOn: state.dueOn === null ? NOTHING_DUE_NOTICE_DUE : noticeDay(state.dueOn),
    // Une facture publique dit la condition, jamais une date : son échéance
    // part du dépôt sur Chorus Pro.
    publicPaymentDeadlineDays: publicDeadlineDaysOf(dueFactsOf(state)),
    paymentMeans: paymentMeansText(state),
    bankTransferReference: state.paymentMeans?.code === SEPA_CREDIT_TRANSFER ? state.number : null,
    invoicesUrl,
    ...(separateOrderNumber === undefined ? {} : { separateOrderNumber }),
  };
}

/**
 * Le règlement, s'il est figé sur la pièce : rien à régler, le prélèvement
 * et sa RUM, ou la carte (E5a).
 */
function paymentMeansText(state: InvoiceHead): string | null {
  if (state.nothingDue) {
    return nothingDueNoticeText();
  }
  const reference = mandateReferenceOf(state.paymentMeans);
  if (reference !== null) {
    return `Prélèvement SEPA — mandat ${reference}`;
  }
  return state.prepayment === null
    ? null
    : `Payée par carte le ${noticeDay(state.prepayment.paidOn)} — rien à régler`;
}
