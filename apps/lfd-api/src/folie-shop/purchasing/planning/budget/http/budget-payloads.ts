import { z } from "zod";

/** Forme des corps du budget ; un montant ou un taux se refuse dans le domaine. */

/** En centimes d'euro de coût ; `null` : plus de budget. */
export const seasonBudgetSchema = z.strictObject({ budgetCents: z.number().nullable() });
export type SeasonBudgetBody = z.infer<typeof seasonBudgetSchema>;

/** Combien d'unités de la devise valent un euro, comme la banque l'affiche ; `null` : plus de taux. */
export const planRateSchema = z.strictObject({ perEuro: z.string().nullable() });
export type PlanRateBody = z.infer<typeof planRateSchema>;
