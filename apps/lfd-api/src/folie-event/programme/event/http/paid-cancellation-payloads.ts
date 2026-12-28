import type { CancelPaidFolieEventEventPayload } from "@lfd/backoffice-contracts";
import { z } from "zod";

import { seenVersionSchema } from "../../shared/http/programme-payloads.js";

/** La forme seulement : l'aperçu périmé est refusé par la décision, dans ses mots. */
export const cancelPaidEventSchema = z.strictObject({
  version: seenVersionSchema,
  reason: z.string(),
  purchases: z.number().int().nonnegative(),
  amountCents: z.number().int().nonnegative(),
}) satisfies z.ZodType<CancelPaidFolieEventEventPayload>;
export type CancelPaidEventBody = z.infer<typeof cancelPaidEventSchema>;
