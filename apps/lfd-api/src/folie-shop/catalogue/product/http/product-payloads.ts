import { z } from "zod";

import { localizedInputSchema } from "../../shared/http/reference-payloads.js";

/**
 * Forme des corps et des filtres des gestes sur un produit ; voir
 * `reference-payloads.ts` pour l'emplacement. Forme seulement : le prix
 * négatif, la taille retirée ou la combinaison tenue sont refusés par le
 * domaine, dans ses mots.
 */

/** L'onglet de la liste (brouillons par défaut, en ligne, ou archivés), et une catégorie si on la choisit. */
export const listProductsQuerySchema = z.object({
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  categoryId: z.string().min(1).optional(),
});
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

/** Un format sans `id` est neuf ; avec, il reprend un format du produit. */
export const declareProductAxesSchema = z.strictObject({
  sizeChartId: z.string().min(1).nullable(),
  colourIds: z.array(z.string().min(1)),
  formats: z.array(
    z.strictObject({ id: z.string().min(1).optional(), label: localizedInputSchema }),
  ),
});
export type DeclareProductAxesBody = z.infer<typeof declareProductAxesSchema>;

/**
 * `axes` absents : un produit sans axe, qui naît avec sa déclinaison unique.
 * `slug` absent : l'adresse se donnera plus tard, avant la publication.
 */
export const draftProductSchema = z.strictObject({
  name: localizedInputSchema,
  categoryId: z.string().min(1),
  axes: declareProductAxesSchema.optional(),
  slug: z.string().optional(),
});
export type DraftProductBody = z.infer<typeof draftProductSchema>;

export const renameProductSchema = z.strictObject({ name: localizedInputSchema });
export type RenameProductBody = z.infer<typeof renameProductSchema>;

export const moveProductSchema = z.strictObject({ categoryId: z.string().min(1) });
export type MoveProductBody = z.infer<typeof moveProductSchema>;

/** Un prix TTC en centimes ; `null` : sans prix pour l'instant. */
const optionalPrice = z.number().nullable();

export const addVariantSchema = z.strictObject({
  sizeId: z.string().min(1).nullable(),
  colourId: z.string().min(1).nullable(),
  formatId: z.string().min(1).nullable(),
  priceCents: optionalPrice,
});
export type AddVariantBody = z.infer<typeof addVariantSchema>;

export const generateVariantsSchema = z.strictObject({
  sizeIds: z.array(z.string().min(1)),
  colourIds: z.array(z.string().min(1)),
  formatIds: z.array(z.string().min(1)),
  priceCents: optionalPrice,
});
export type GenerateVariantsBody = z.infer<typeof generateVariantsSchema>;

export const changeVariantPriceSchema = z.strictObject({ priceCents: z.number() });
export type ChangeVariantPriceBody = z.infer<typeof changeVariantPriceSchema>;

export const changeVariantPricesSchema = z.strictObject({
  variantIds: z.array(z.string().min(1)).min(1),
  priceCents: z.number(),
});
export type ChangeVariantPricesBody = z.infer<typeof changeVariantPricesSchema>;

export const setDefaultVariantSchema = z.strictObject({ variantId: z.string().min(1) });
export type SetDefaultVariantBody = z.infer<typeof setDefaultVariantSchema>;

/** Un colis : millimètres et grammes ; `null` : la déclinaison reprend celui de sa catégorie. */
const parcelSchema = z
  .strictObject({
    lengthMm: z.number(),
    widthMm: z.number(),
    heightMm: z.number(),
    weightGrams: z.number(),
  })
  .nullable();

export const setVariantPackageSchema = z.strictObject({ parcel: parcelSchema });
export type SetVariantPackageBody = z.infer<typeof setVariantPackageSchema>;

export const setVariantPackagesSchema = z.strictObject({
  variantIds: z.array(z.string().min(1)).min(1),
  parcel: parcelSchema,
});
export type SetVariantPackagesBody = z.infer<typeof setVariantPackagesSchema>;

/** Le GTIN en chiffres ; `null` efface. La clé de contrôle se juge au domaine. */
export const setVariantBarcodeSchema = z.strictObject({ gtin: z.string().nullable() });
export type SetVariantBarcodeBody = z.infer<typeof setVariantBarcodeSchema>;

export const setVariantSupplierReferenceSchema = z.strictObject({
  supplierReference: z.strictObject({ supplier: z.string(), reference: z.string() }).nullable(),
});
export type SetVariantSupplierReferenceBody = z.infer<typeof setVariantSupplierReferenceSchema>;

/** `workshop` absent ou `null` : sans atelier. */
export const setProductionReferenceSchema = z.strictObject({
  productionReference: z
    .strictObject({ reference: z.string(), workshop: z.string().nullable().optional() })
    .nullable(),
});
export type SetProductionReferenceBody = z.infer<typeof setProductionReferenceSchema>;
