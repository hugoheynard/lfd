import { z } from "zod";

/**
 * **Ce que le comptoir peut ouvrir** — `GET /admin/counter/openings`, sous
 * `b2b_counter:read` : les deux boutons de « Nouvelle commande pro ». Ni
 * l'auteur ni l'instant : le comptoir n'en a pas l'usage
 * (`documentation/comptes-client/plan-comptes-du-comptoir.md`, § 3.8).
 */
export interface CounterOpeningsView {
  /** « Compte au comptoir ». */
  readonly counterAccountsEnabled: boolean;
  /** « Nouveau prospect ». */
  readonly prospectsEnabled: boolean;
}

/** Le même réglage pour l'écran qui le pose — `GET /admin/counter-opening-settings`. */
export interface CounterOpeningSettingsView extends CounterOpeningsView {
  /** ISO du dernier geste ; `null` tant que personne n'a rien réglé (les deux ouverts). */
  readonly updatedAt: string | null;
  readonly updatedByStaffId: string | null;
  /** Le nom de l'auteur dans l'annuaire, `null` s'il n'y est pas. */
  readonly updatedByName: string | null;
}

/**
 * `PUT /admin/counter-opening-settings` (`204`), sous
 * `lfc_order_settings:write` : pose les deux ensemble.
 */
export const counterOpeningSettingsPayloadSchema = z.strictObject({
  counterAccountsEnabled: z.boolean(),
  prospectsEnabled: z.boolean(),
});
export type CounterOpeningSettingsPayload = z.infer<typeof counterOpeningSettingsPayloadSchema>;
