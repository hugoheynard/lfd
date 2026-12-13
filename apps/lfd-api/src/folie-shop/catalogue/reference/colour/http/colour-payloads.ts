import { z } from "zod";

import { localizedInputSchema } from "../../../shared/http/reference-payloads.js";

/**
 * Forme des corps des gestes sur une couleur ; voir `reference-payloads.ts`
 * pour l'emplacement. Le `#RRGGBB` n'est PAS vérifié ici : `HexColour` le
 * refuse dans ses mots.
 */

export const declareColourSchema = z.strictObject({
  name: localizedInputSchema,
  hex: z.string(),
});
export type DeclareColourBody = z.infer<typeof declareColourSchema>;

export const renameColourSchema = z.strictObject({ name: localizedInputSchema });
export type RenameColourBody = z.infer<typeof renameColourSchema>;

export const changeColourHexSchema = z.strictObject({ hex: z.string() });
export type ChangeColourHexBody = z.infer<typeof changeColourHexSchema>;
