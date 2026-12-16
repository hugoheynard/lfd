import { z } from "zod";

/** Forme du corps ; le plafond se juge dans l'agrégat, contre ce qui arrive. */
export const preorderCapSchema = z.strictObject({ cap: z.number() });
export type PreorderCapBody = z.infer<typeof preorderCapSchema>;
