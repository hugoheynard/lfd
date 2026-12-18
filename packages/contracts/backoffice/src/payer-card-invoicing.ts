import { z } from "zod";

/**
 * **Comment se facturent les paiements par carte d'un pro**
 * (`documentation/comptabilite/facturation/plan-facture-carte-regroupee.md`,
 * § 1) : une facture par commande, ou une seule par période de son mode. Des
 * VALEURS : elles vivent en base, elles ne se renomment que par migration.
 */
export const CARD_GROUPINGS = ["per_order", "per_period"] as const;

export const cardGroupingSchema = z.enum(CARD_GROUPINGS);
export type CardGroupingName = z.infer<typeof cardGroupingSchema>;

/** La longueur d'un motif de changement : une phrase, pas une note. */
export const CARD_GROUPING_REASON_MAX = 500;

/**
 * Changer la facture des paiements par carte d'un payeur
 * (`PUT …/payers/:companyId/card-invoicing`). Le motif est une FORME ici
 * (texte) ; le domaine refuse un motif vide.
 */
export const setPayerCardInvoicingPayloadSchema = z.strictObject({
  grouping: cardGroupingSchema,
  reason: z.string().max(CARD_GROUPING_REASON_MAX),
});
export type SetPayerCardInvoicingPayload = z.infer<typeof setPayerCardInvoicingPayloadSchema>;

/**
 * La facture des paiements par carte d'un compte chez une entité. Un site qui
 * suit la facturation de son principal lit celle du principal
 * (`payerCompanyId` est alors le principal, `followsPayer` le nomme).
 */
export interface PayerCardInvoicingView {
  readonly legalEntityId: string;
  /** Le compte demandé. */
  readonly companyId: string;
  /** Le payeur dont le réglage fait foi : le compte, ou son principal. */
  readonly payerCompanyId: string;
  /** Le principal que ce site suit en facturation ; `null` : le compte est facturé seul. */
  readonly followsPayer: { readonly id: string; readonly name: string } | null;
  readonly grouping: CardGroupingName;
  /** ISO — depuis quand ; `null` = une facture par commande, jamais changé. */
  readonly since: string | null;
  readonly scheduled: {
    readonly grouping: CardGroupingName;
    /** ISO — la clôture du payeur où il prend effet. */
    readonly effectiveAt: string;
    readonly reason: string;
  } | null;
}
