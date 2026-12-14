import { z } from "zod";

import { localizedInputSchema } from "../../shared/http/reference-payloads.js";

/**
 * Forme des corps des gestes sur une collection ; voir `reference-payloads.ts`
 * pour l'emplacement. Forme seulement : l'adresse mal écrite, la place hors
 * de la liste, l'ordre incomplet ou la fin avant le début sont refusés par
 * le domaine, dans ses mots.
 */

export const declareCollectionSchema = z.strictObject({
  name: localizedInputSchema,
  slug: z.string(),
});
export type DeclareCollectionBody = z.infer<typeof declareCollectionSchema>;

export const renameCollectionSchema = z.strictObject({ name: localizedInputSchema });
export type RenameCollectionBody = z.infer<typeof renameCollectionSchema>;

export const changeCollectionSlugSchema = z.strictObject({ slug: z.string() });
export type ChangeCollectionSlugBody = z.infer<typeof changeCollectionSlugSchema>;

export const setCollectionSeoSchema = z.strictObject({
  title: localizedInputSchema.nullable(),
  description: localizedInputSchema.nullable(),
});
export type SetCollectionSeoBody = z.infer<typeof setCollectionSeoSchema>;

/** `url: null` retire la couverture. */
export const setCollectionCoverSchema = z.strictObject({ url: z.string().nullable() });
export type SetCollectionCoverBody = z.infer<typeof setCollectionCoverSchema>;

/** Deux instants ISO 8601 ; `null` laisse le bord ouvert. */
export const scheduleCollectionSchema = z.strictObject({
  startsAt: z.iso.datetime({ offset: true }).nullable(),
  endsAt: z.iso.datetime({ offset: true }).nullable(),
});
export type ScheduleCollectionBody = z.infer<typeof scheduleCollectionSchema>;

/** `position` absente : en dernier. */
export const addCollectionProductSchema = z.strictObject({
  productId: z.string().min(1),
  position: z.number().optional(),
});
export type AddCollectionProductBody = z.infer<typeof addCollectionProductSchema>;

export const reorderCollectionProductsSchema = z.strictObject({
  productIds: z.array(z.string()),
});
export type ReorderCollectionProductsBody = z.infer<typeof reorderCollectionProductsSchema>;
