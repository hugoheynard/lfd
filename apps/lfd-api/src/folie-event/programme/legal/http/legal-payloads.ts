import type {
  PublishFolieEventLegalTextPayload,
  WriteFolieEventLegalTextPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import { localizedInputSchema } from "../../shared/http/programme-payloads.js";

/** 0 : un texte jamais enregistré. */
const seenVersionSchema = z.number().int().min(0);

export const writeLegalTextSchema = z.strictObject({
  version: seenVersionSchema,
  title: localizedInputSchema,
  articles: z.array(z.strictObject({ heading: localizedInputSchema, body: localizedInputSchema })),
}) satisfies z.ZodType<WriteFolieEventLegalTextPayload>;
export type WriteLegalTextBody = z.infer<typeof writeLegalTextSchema>;

export const publishLegalTextSchema = z.strictObject({
  version: seenVersionSchema,
}) satisfies z.ZodType<PublishFolieEventLegalTextPayload>;
export type PublishLegalTextBody = z.infer<typeof publishLegalTextSchema>;

/** L'adresse d'un texte du site ; les CGV ont la leur, sous leur société. */
export const siteKindSchema = z.enum(["terms_of_use", "privacy", "legal_notice"]);
export type SiteKindParam = z.infer<typeof siteKindSchema>;
