import { z } from "zod";

/**
 * **« Facturer à part »** (plan
 * `documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md`) :
 * une commande au compte fait sa propre facture à la clôture du client, avec
 * ses compléments et son reliquat.
 *
 * `PUT /admin/orders/:orderId/invoice-separation`, tant que rien n'est
 * facturé. `true` met à part, `false` rend à la facture habituelle.
 */
export const setInvoiceSeparationPayloadSchema = z.object({
  separate: z.boolean("facturer à part : oui ou non"),
});
export type SetInvoiceSeparationPayload = z.infer<typeof setInvoiceSeparationPayloadSchema>;

/** La commande qui donne sa facture à part — l'origine, pour un complément ou un reliquat. */
export interface SeparateOrderView {
  readonly orderId: string;
  readonly orderNumber: string;
}

/** `GET /admin/orders/:orderId/invoice-separation` : ce que la fiche de commande en montre. */
export interface InvoiceSeparationView {
  /**
   * `false` : la commande n'a pas de facture de période (carte, boutique,
   * offerte, sans société, annulée, payeur maison) — la carte ne s'affiche pas.
   */
  readonly concerned: boolean;
  /** La commande dont la facture à part porte celle-ci ; `null` : facture habituelle. */
  readonly separateOrder: SeparateOrderView | null;
  /** Pourquoi le choix ne peut pas changer, en clair ; `null` : il peut changer. */
  readonly refusal: string | null;
  /** La période de la facture prévue, en clair ; `null` : pas encore soldée, ou déjà facturée. */
  readonly expectedPeriodLabel: string | null;
  /** Le numéro de sa facture ; `null` : pas encore facturée. */
  readonly invoiceNumber: string | null;
}

/** Les codes des refus (`AppError.code`). */
export const INVOICE_SEPARATION_ERRORS = {
  /** 409 — la commande n'a pas de facture de période. */
  notConcerned: "invoice_separation.not_concerned",
  /** 409 — elle, ou une commande de sa facture à part, est déjà facturée ou engagée. */
  alreadyEngaged: "invoice_separation.already_engaged",
  /** 409 — rangée dans un devis de période en attente. */
  inPeriodQuote: "invoice_separation.in_period_quote",
  /** 409 — le payeur donne son engagement sur un devis de période. */
  payerOnQuote: "invoice_separation.payer_on_quote",
  /** 409 — un complément suit la facture de son origine : le choix se fait sur elle. */
  followsOrigin: "invoice_separation.follows_origin",
} as const;
