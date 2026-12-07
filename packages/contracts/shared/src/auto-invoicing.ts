import { z } from "zod";

/**
 * Allumer ou éteindre **l'émission automatique des factures** d'une entité
 * émettrice — `PUT admin/accounting/legal-entities/:id/auto-invoicing`.
 */
export const setAutoInvoicingPayloadSchema = z.strictObject({ enabled: z.boolean() });
export type SetAutoInvoicingPayload = z.infer<typeof setAutoInvoicingPayloadSchema>;

/** Une entité émettrice en service et son réglage d'émission automatique. */
export interface AutoInvoicingEntityView {
  readonly legalEntityId: string;
  readonly name: string;
  /** Instant ISO de l'allumage ; `null` : éteinte, les factures s'émettent au bouton. */
  readonly autoInvoicingSince: string | null;
  /**
   * Instant ISO de la prochaine émission (23h55 à Paris, la veille de la
   * prochaine clôture de son calendrier) : ce qui partirait seul si
   * l'automatisme était allumé maintenant.
   */
  readonly nextInvoicingAt: string;
}

/** `GET admin/accounting/auto-invoicing` — une ligne par entité en service. */
export interface AutoInvoicingView {
  readonly entities: readonly AutoInvoicingEntityView[];
}
