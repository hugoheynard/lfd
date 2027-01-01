import type {
  CorrectFolieEventThemePayload,
  DeclareFolieEventThemePayload,
  DuplicateFolieEventThemePayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import { localizedInputSchema, seenVersionSchema } from "../../shared/http/programme-payloads.js";

/** La forme seulement : les refus de fond sont au domaine, dans ses mots. */
const details = {
  name: z.string(),
  /** L'adresse d'une image de la médiathèque ; `null` : sans affiche. */
  posterUrl: z.string().nullable(),
  /** Absente : celle en place. */
  posterColor: z.string().nullable().optional(),
  text: localizedInputSchema.nullable(),
};

export const declareThemeSchema = z.strictObject({
  legalEntityId: z.string().min(1),
  ...details,
}) satisfies z.ZodType<DeclareFolieEventThemePayload>;
export type DeclareThemeBody = z.infer<typeof declareThemeSchema>;

export const correctThemeSchema = z.strictObject({
  version: seenVersionSchema,
  ...details,
}) satisfies z.ZodType<CorrectFolieEventThemePayload>;
export type CorrectThemeBody = z.infer<typeof correctThemeSchema>;

export const duplicateThemeSchema = z.strictObject({
  legalEntityId: z.string().min(1),
}) satisfies z.ZodType<DuplicateFolieEventThemePayload>;
export type DuplicateThemeBody = z.infer<typeof duplicateThemeSchema>;
