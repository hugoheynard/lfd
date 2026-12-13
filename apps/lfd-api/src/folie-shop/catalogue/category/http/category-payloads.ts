import { z } from "zod";

import { localizedInputSchema } from "../../shared/http/reference-payloads.js";

/**
 * Forme des corps des gestes sur une catégorie ; voir `reference-payloads.ts`
 * pour l'emplacement. Forme seulement : l'axe inconnu, la dimension nulle, le
 * rang négatif ou l'adresse mal écrite sont refusés par le domaine, dans ses
 * mots.
 */

const templateSchema = z.strictObject({
  requiredAxes: z.array(z.string()),
  requiresComposition: z.boolean(),
  defaultParcel: z
    .strictObject({
      lengthMm: z.number(),
      widthMm: z.number(),
      heightMm: z.number(),
      weightGrams: z.number(),
    })
    .nullable(),
});

export const declareCategorySchema = z.strictObject({
  name: localizedInputSchema,
  parentId: z.string().min(1).nullable(),
  slug: z.string(),
  template: templateSchema,
});
export type DeclareCategoryBody = z.infer<typeof declareCategorySchema>;

export const renameCategorySchema = z.strictObject({ name: localizedInputSchema });
export type RenameCategoryBody = z.infer<typeof renameCategorySchema>;

export const changeCategoryTemplateSchema = z.strictObject({ template: templateSchema });
export type ChangeCategoryTemplateBody = z.infer<typeof changeCategoryTemplateSchema>;

/** `parentId: null` range la catégorie à la racine. */
export const moveCategorySchema = z.strictObject({ parentId: z.string().min(1).nullable() });
export type MoveCategoryBody = z.infer<typeof moveCategorySchema>;

export const setCategoryRankSchema = z.strictObject({ rank: z.number() });
export type SetCategoryRankBody = z.infer<typeof setCategoryRankSchema>;

export const changeCategorySlugSchema = z.strictObject({ slug: z.string() });
export type ChangeCategorySlugBody = z.infer<typeof changeCategorySlugSchema>;

export const setCategorySeoSchema = z.strictObject({
  title: localizedInputSchema.nullable(),
  description: localizedInputSchema.nullable(),
});
export type SetCategorySeoBody = z.infer<typeof setCategorySeoSchema>;
