import { z } from "zod";

/**
 * Forme des corps des gestes sur un fournisseur. Le nom, le pays, la devise
 * et les délais ne sont PAS vérifiés ici : l'agrégat les refuse dans ses mots.
 */

export const supplierDetailsSchema = z.strictObject({
  name: z.string(),
  countryCode: z.string(),
  contact: z.string().nullable(),
  currencyCode: z.string(),
  manufacturingLeadDays: z.number(),
  transitLeadDays: z.number(),
});
export type SupplierDetailsBody = z.infer<typeof supplierDetailsSchema>;

export const purchasingStatusQuerySchema = z.strictObject({
  status: z.enum(["active", "archived"]).default("active"),
});
export type PurchasingStatusQuery = z.infer<typeof purchasingStatusQuerySchema>;
