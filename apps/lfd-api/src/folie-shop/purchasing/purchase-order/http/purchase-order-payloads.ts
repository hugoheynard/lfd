import { z } from "zod";

/**
 * Forme des corps des gestes sur une commande fournisseur. Les quantités,
 * les dates, les références et les prix ne sont PAS vérifiés ici : l'agrégat
 * les refuse dans ses mots.
 */

export const draftPurchaseOrderSchema = z.strictObject({
  supplierId: z.string().min(1),
  destinationLocationId: z.string().min(1),
  estimatedArrivalOn: z.string().nullable(),
  supplierReference: z.string().nullable(),
  seasonId: z.string().min(1).nullable().optional(),
});
export type DraftPurchaseOrderBody = z.infer<typeof draftPurchaseOrderSchema>;

export const addPieceLineSchema = z.strictObject({ sku: z.string(), pieces: z.number() });
export type AddPieceLineBody = z.infer<typeof addPieceLineSchema>;

export const addPackLineSchema = z.strictObject({
  packId: z.string().min(1),
  packCount: z.number(),
});
export type AddPackLineBody = z.infer<typeof addPackLineSchema>;

export const reduceLineSchema = z.strictObject({ sku: z.string().min(1), pieces: z.number() });
export type ReduceLineBody = z.infer<typeof reduceLineSchema>;

export const estimatedArrivalSchema = z.strictObject({ estimatedArrivalOn: z.string() });
export type EstimatedArrivalBody = z.infer<typeof estimatedArrivalSchema>;

export const supplierOrderReferenceSchema = z.strictObject({
  supplierReference: z.string().nullable(),
});
export type SupplierOrderReferenceBody = z.infer<typeof supplierOrderReferenceSchema>;

export const orderSeasonSchema = z.strictObject({ seasonId: z.string().min(1).nullable() });
export type OrderSeasonBody = z.infer<typeof orderSeasonSchema>;

export const unitPriceSchema = z.strictObject({ unitPriceMinor: z.number() });
export type UnitPriceBody = z.infer<typeof unitPriceSchema>;

export const purchaseOrderStatusQuerySchema = z.strictObject({
  status: z.enum(["draft", "placed", "cancelled", "closed"]).default("placed"),
});
export type PurchaseOrderStatusQuery = z.infer<typeof purchaseOrderStatusQuerySchema>;
