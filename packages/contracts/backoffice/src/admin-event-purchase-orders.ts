import { z } from "zod";

/**
 * **Les bons de commande d'un événement** — ce qu'une entité doit préparer, figé
 * à l'émission et sans prix (`documentation/evenements/plan-bons-de-commande.md`, § 4).
 */

/**
 * Émettre le bon d'un fournisseur, ou sa version suivante. `expectedLinesRevision`
 * est celle que l'écran montrait : un bon ne part pas sur des lignes que personne
 * n'a relues.
 */
export const issueEventPurchaseOrderPayloadSchema = z.object({
  supplierId: z.string().min(1),
  expectedLinesRevision: z.number().int().nonnegative(),
});
export type IssueEventPurchaseOrderPayload = z.infer<typeof issueEventPurchaseOrderPayloadSchema>;

export interface EventPurchaseOrderIssued {
  readonly id: string;
}

/** `issued` : en vigueur. `replaced` : une version plus récente existe. */
export const eventPurchaseOrderStatusSchema = z.enum(["issued", "replaced", "cancelled"]);
export type EventPurchaseOrderStatus = z.infer<typeof eventPurchaseOrderStatusSchema>;

/**
 * Un écart, prêt à lire : `label` dit quoi (« Mini pizzas », « Heure de remise »),
 * `from` et `to` la valeur d'avant et d'après. `null` : absente de ce côté.
 */
export interface EventPurchaseOrderChange {
  readonly kind: "added" | "removed" | "changed";
  readonly label: string;
  readonly from: string | null;
  readonly to: string | null;
}

/** Une version d'un bon. */
export interface EventPurchaseOrderView {
  readonly id: string;
  /** `BC-2026-0001`, gardé d'une version à l'autre. */
  readonly number: string;
  /** À partir de 1. */
  readonly version: number;
  readonly supplierId: string;
  /** Son nom à l'émission. */
  readonly supplierName: string;
  readonly status: EventPurchaseOrderStatus;
  readonly lineCount: number;
  /** ISO 8601. */
  readonly issuedAt: string;
  /** Ce que cette version change à la précédente ; vide pour la première. */
  readonly changes: readonly EventPurchaseOrderChange[];
  /**
   * Ce qui a changé dans l'événement depuis l'émission, pour un bon en vigueur
   * seulement : non vide, il est en retard et une version de plus est à émettre.
   */
  readonly pendingChanges: readonly EventPurchaseOrderChange[];
}
