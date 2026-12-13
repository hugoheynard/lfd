import { z } from "zod";

import { localizedInputSchema } from "../../../shared/http/reference-payloads.js";

/** Forme des corps des gestes sur une grille ; voir `reference-payloads.ts` pour l'emplacement. */

const sizeInputSchema = z.strictObject({
  code: z.string(),
  label: localizedInputSchema.nullable().optional(),
});

export const declareSizeChartSchema = z.strictObject({
  name: localizedInputSchema,
  sizes: z.array(sizeInputSchema),
});
export type DeclareSizeChartBody = z.infer<typeof declareSizeChartSchema>;

export const renameSizeChartSchema = z.strictObject({ name: localizedInputSchema });
export type RenameSizeChartBody = z.infer<typeof renameSizeChartSchema>;

export const addSizeSchema = sizeInputSchema.extend({ after: z.string().optional() });
export type AddSizeBody = z.infer<typeof addSizeSchema>;

export const reorderSizesSchema = z.strictObject({ codes: z.array(z.string()) });
export type ReorderSizesBody = z.infer<typeof reorderSizesSchema>;

export const setMeasurementsSchema = z.strictObject({
  measurements: z.array(
    z.strictObject({
      name: localizedInputSchema,
      minMm: z.number(),
      maxMm: z.number().optional(),
    }),
  ),
});
export type SetMeasurementsBody = z.infer<typeof setMeasurementsSchema>;
