import { z } from "zod";

/**
 * Forme des corps des gestes sur un carton. La référence, le code-barres et
 * le contenu ne sont PAS vérifiés ici : l'agrégat les refuse dans ses mots.
 */

export const declareSupplierPackSchema = z.strictObject({
  supplierId: z.string().min(1),
  reference: z.string(),
  barcode: z.string().nullable(),
  lines: z.array(z.strictObject({ sku: z.string(), pieces: z.number() })),
});
export type DeclareSupplierPackBody = z.infer<typeof declareSupplierPackSchema>;

export const supplierPacksQuerySchema = z.strictObject({
  supplierId: z.string().min(1),
  status: z.enum(["active", "archived"]).default("active"),
});
export type SupplierPacksQuery = z.infer<typeof supplierPacksQuerySchema>;
