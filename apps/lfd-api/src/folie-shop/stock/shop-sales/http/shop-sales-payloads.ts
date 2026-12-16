import { z } from "zod";

/** Forme des corps des ventes saisies ; le jour et les quantités se jugent dans l'agrégat. */

const LINES_MAX = 1000;

export const recordShopSalesSchema = z.strictObject({
  locationId: z.string().min(1),
  /** Le jour de Paris des ventes, `AAAA-MM-JJ`. */
  soldOn: z.string(),
  /** Vrai : ce lot s'ajoute à celui déjà saisi pour ce jour. */
  supplement: z.boolean().default(false),
  lines: z.array(z.strictObject({ sku: z.string().min(1), quantity: z.number() })).max(LINES_MAX),
});
export type RecordShopSalesBody = z.infer<typeof recordShopSalesSchema>;

export const shopSalesQuerySchema = z.strictObject({ locationId: z.string().min(1).optional() });
export type ShopSalesQuery = z.infer<typeof shopSalesQuerySchema>;
