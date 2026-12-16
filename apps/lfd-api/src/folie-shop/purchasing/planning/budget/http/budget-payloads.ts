import { z } from "zod";

/** Forme des corps du budget ; un montant ou un taux se refuse dans le domaine. */

/** En centimes d'euro de coût ; `null` : plus de budget. */
export const seasonBudgetSchema = z.strictObject({ budgetCents: z.number().nullable() });
export type SeasonBudgetBody = z.infer<typeof seasonBudgetSchema>;

const CATEGORIES_MAX = 500;
const CURRENCIES_MAX = 200;

/** Ce que l'écran montrait à la personne qui accepte, tel que la lecture le lui a donné. */
export const acceptOrderBudgetSchema = z.strictObject({
  seen: z
    .array(
      z.strictObject({
        categoryId: z.string().min(1),
        budgetCents: z.number().int(),
        overrunCents: z.number().int().nullable(),
        /** L'engagé, le reçu et la commande que l'écran montrait, additionnés. */
        countedCents: z.number().int(),
        uncounted: z
          .array(
            z.strictObject({
              currencyCode: z.string().min(1),
              amountMinor: z.number().int().min(0),
            }),
          )
          .max(CURRENCIES_MAX),
      }),
    )
    .max(CATEGORIES_MAX),
});
export type AcceptOrderBudgetBody = z.infer<typeof acceptOrderBudgetSchema>;

/** Combien d'unités de la devise valent un euro, comme la banque l'affiche ; `null` : plus de taux. */
export const planRateSchema = z.strictObject({ perEuro: z.string().nullable() });
export type PlanRateBody = z.infer<typeof planRateSchema>;
