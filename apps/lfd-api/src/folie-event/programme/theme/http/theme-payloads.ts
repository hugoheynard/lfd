import { z } from "zod";

import { localizedInputSchema, seenVersionSchema } from "../../shared/http/programme-payloads.js";

/** La forme seulement : les refus de fond sont au domaine, dans ses mots. */
const details = {
  name: z.string(),
  /** L'adresse d'une image de la médiathèque ; `null` : sans affiche. */
  posterUrl: z.string().nullable(),
  text: localizedInputSchema.nullable(),
};

export const declareThemeSchema = z.strictObject({ legalEntityId: z.string().min(1), ...details });
export type DeclareThemeBody = z.infer<typeof declareThemeSchema>;

export const correctThemeSchema = z.strictObject({ version: seenVersionSchema, ...details });
export type CorrectThemeBody = z.infer<typeof correctThemeSchema>;

export const duplicateThemeSchema = z.strictObject({ legalEntityId: z.string().min(1) });
export type DuplicateThemeBody = z.infer<typeof duplicateThemeSchema>;
