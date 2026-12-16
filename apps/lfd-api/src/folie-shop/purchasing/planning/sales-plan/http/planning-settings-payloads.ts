import { z } from "zod";

/** Forme des corps des réglages ; les parts et les semaines se refusent dans le domaine. */

export const sizeCurveSchema = z.strictObject({
  weights: z.array(z.strictObject({ sizeCode: z.string(), weight: z.number() })),
});
export type SizeCurveBody = z.infer<typeof sizeCurveSchema>;

export const coverageSchema = z.strictObject({ weeks: z.number() });
export type CoverageBody = z.infer<typeof coverageSchema>;
