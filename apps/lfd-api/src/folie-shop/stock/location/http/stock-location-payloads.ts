import { z } from "zod";

/**
 * Forme des corps des gestes sur un emplacement. Le nom et le code d'adresse
 * ne sont PAS vérifiés ici : l'agrégat les refuse dans ses mots.
 */

export const openPhysicalLocationSchema = z.strictObject({
  kind: z.enum(["warehouse", "shop"]),
  name: z.string(),
});
export type OpenPhysicalLocationBody = z.infer<typeof openPhysicalLocationSchema>;

export const openHostedLocationSchema = z.strictObject({
  name: z.string(),
  hostId: z.string().min(1),
});
export type OpenHostedLocationBody = z.infer<typeof openHostedLocationSchema>;

export const openTransitSchema = z.strictObject({ name: z.string() });
export type OpenTransitBody = z.infer<typeof openTransitSchema>;

export const addStockBinSchema = z.strictObject({ code: z.string() });
export type AddStockBinBody = z.infer<typeof addStockBinSchema>;

export const renameLocationSchema = z.strictObject({ name: z.string() });
export type RenameLocationBody = z.infer<typeof renameLocationSchema>;

export const stockStatusQuerySchema = z.strictObject({
  status: z.enum(["active", "archived"]).default("active"),
});
export type StockStatusQuery = z.infer<typeof stockStatusQuerySchema>;
