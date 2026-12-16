import { z } from "zod";

/** Forme du corps ; les bornes se jugent dans l'agrégat. */
export const webSourceSchema = z.strictObject({
  pickup: z.boolean(),
  shipping: z.boolean(),
  priority: z.number(),
  safetyStock: z.number(),
});
export type WebSourceBody = z.infer<typeof webSourceSchema>;
