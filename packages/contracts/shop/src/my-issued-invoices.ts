import { z } from "zod";

import type { IssuedInvoiceSummaryView } from "@lfd/contracts";

/**
 * **« Mes factures » côté client** (plan
 * `documentation/comptabilite/facturation/plan-page-mes-factures.md`, §7).
 *
 * Une vue DISTINCTE d'`IssuedInvoiceSummaryView`, que le back-office lit :
 * le statut de règlement n'existe que pour le client, et il est DÉRIVÉ à la
 * lecture (aucune colonne, aucune écriture). Montants en centimes, jours en
 * `AAAA-MM-JJ`.
 */

/**
 * Le statut d'une facture, dans l'ordre de la table du §7.1 :
 *
 * - `card_paid` — acquittée par carte (`date` = le jour du paiement) ;
 * - `collection_planned` — prélèvement prévu (`date` = l'échéance du lot, ou
 *   l'échéance de la facture tant qu'aucun lot ne la porte) ;
 * - `collected` — prélevée (`date` = l'échéance du lot) ;
 * - `collection_rejected` — rejetée par la banque, à régulariser (`date` = le
 *   jour du retour) ;
 * - `recollection_planned` — re-présentée, le prochain lot la reprendra ;
 * - `settled` — réglée autrement ;
 * - `closed` — clôturée (passée en perte) ;
 * - `processing` — en cours de traitement chez nous (« notre équipe s'en
 *   occupe ») : elle attend une décision de l'équipe, pas un geste du client ;
 * - `transfer_expected` — au virement, attendu (`date` = l'échéance) ;
 * - `transfer_overdue` — au virement, échéance passée sans virement reçu
 *   (`date` = l'échéance) ;
 * - `card_expected` — à payer par carte, par son lien (`date` = l'échéance) ;
 * - `card_overdue` — à payer par carte, échéance passée : toujours payable
 *   par son lien, qui n'expire pas (`date` = l'échéance) ;
 * - `nothing_due` — son total est nul : rien à régler (`date` = `null`).
 *
 * Une facture au virement réglée par un virement reçu est `settled`, `date` =
 * le jour de réception ; une facture à payer par carte réglée par son lien
 * aussi, `date` = le jour du paiement.
 */
export type MyInvoiceSettlementStatus =
  | "card_paid"
  | "collection_planned"
  | "collected"
  | "collection_rejected"
  | "recollection_planned"
  | "settled"
  | "closed"
  | "processing"
  | "transfer_expected"
  | "transfer_overdue"
  | "card_expected"
  | "card_overdue"
  | "nothing_due";

export interface MyInvoiceSettlementView {
  readonly status: MyInvoiceSettlementStatus;
  /** `AAAA-MM-JJ`, ou `null` quand le statut n'a pas de date à dire. */
  readonly date: string | null;
  /**
   * Les AUTRES factures du même prélèvement : un rejet porte sur toute la
   * ligne bancaire (« rejeté avec 2 autres factures du même prélèvement »).
   * `0` hors prélèvement.
   */
  readonly otherInvoicesOnDebit: number;
}

/** Une ligne de « Mes factures » : le résumé partagé, et son règlement. */
export interface MyIssuedInvoiceView extends IssuedInvoiceSummaryView {
  /** `null` pour un avoir : il n'a pas de statut de règlement. */
  readonly settlement: MyInvoiceSettlementView | null;
  /**
   * Le numéro de la commande que cette facture porte à part. Absent : la facture
   * habituelle, un avoir, ou un serveur plus ancien.
   */
  readonly separateOrderNumber?: string;
  /**
   * L'adresse du lien de paiement d'une facture à payer par carte, tant
   * qu'elle n'est pas réglée — le bouton « Payer ». `null` : une autre pièce,
   * réglée, ou sans lien vivant. Absent : un serveur plus ancien.
   */
  readonly payByCardUrl?: string | null;
}

/**
 * Le total dû — l'état du COMPTE, pas celui de la liste filtrée : il ne suit
 * pas les filtres. Prélèvements prévus et rejetés, avoirs non soustraits,
 * pièces d'un autre payeur qui couvrent un bon de la société comprises.
 */
export interface MyAmountDueView {
  readonly totalCents: number;
  readonly invoiceCount: number;
  /** Dont rejetées — à régulariser. */
  readonly rejectedCount: number;
  readonly rejectedCents: number;
}

/** `GET companies/:companyId/invoices`. */
export interface MyIssuedInvoicesView {
  /** Les plus récentes d'abord, filtrées. */
  readonly invoices: readonly MyIssuedInvoiceView[];
  readonly amountDue: MyAmountDueView;
}

/**
 * Les filtres de la liste, en chaîne de requête — la FORME seulement. L'année
 * et le mois sont ceux de l'émission ; un mois sans année ne désigne rien.
 */
export const myInvoicesQuerySchema = z
  .object({
    year: z.coerce.number().int().positive().optional(),
    month: z.coerce.number().int().min(1).max(12).optional(),
    kind: z.enum(["invoice", "credit_note"]).optional(),
  })
  .refine((query) => query.month === undefined || query.year !== undefined, {
    message: "un mois se choisit avec son année",
    path: ["month"],
  });
export type MyInvoicesQuery = z.infer<typeof myInvoicesQuerySchema>;
