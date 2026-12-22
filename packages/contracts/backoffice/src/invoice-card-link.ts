import { z } from "zod";

/**
 * **Le lien de paiement d'une facture à payer par carte, sur sa fiche staff**
 * (plan `plan-facture-payee-par-lien.md`, § 5.3) —
 * `GET admin/accounting/invoices/:invoiceId/card-link`. Le lien se recopie,
 * se révoque et se rouvre comme celui d'une demande de paiement libre ; il
 * n'expire pas et meurt quand la facture est réglée ou créditée en totalité.
 */
export interface InvoiceCardLinkView {
  /** La facture se paie par carte sur son lien (moyen 48 sans déjà payé). Sinon, rien d'autre ne vaut. */
  readonly cardToPay: boolean;
  /** `AAAA-MM-JJ` (Paris) — réglée par son lien ce jour-là ; `null` tant qu'elle ne l'est pas. */
  readonly settledOn: string | null;
  /** L'adresse du lien vivant, à recopier ; `null` : aucun lien vivant (révoqué, ou réglée). */
  readonly url: string | null;
  /**
   * Ce que le paiement par carte peut encore rendre au-delà de ce que la
   * facture garde (centimes) — « Rembourser le trop-perçu » ne se propose
   * qu'au-dessus de zéro.
   */
  readonly overpaidCents: number;
}

/** `POST …/card-link/revoke` : le motif, une FORME ici ; le bloc refuse un motif vide ou trop long. */
export const revokeInvoiceCardLinkPayloadSchema = z.strictObject({
  reason: z.string(),
});
export type RevokeInvoiceCardLinkPayload = z.infer<typeof revokeInvoiceCardLinkPayloadSchema>;
