import type { WriteFolieEventMessagePayload } from "@lfd/backoffice-contracts";
import { z } from "zod";

import { idFilter } from "../../../../platform/shared/http/query-filters.js";

const text = z.strictObject({ subject: z.string(), body: z.string() });

/** La forme seulement : les longueurs et les vides se jugent au domaine, dans ses mots. */
export const eventMessageSchema = z.strictObject({
  sessionId: z.string().min(1),
  fr: text,
  en: text.nullable(),
}) satisfies z.ZodType<WriteFolieEventMessagePayload>;
export type EventMessageBody = z.infer<typeof eventMessageSchema>;

export const audienceSchema = z.strictObject({ sessionId: idFilter });
export type AudienceQuery = z.infer<typeof audienceSchema>;
