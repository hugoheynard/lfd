import type { SetFolieEventSibilPayload } from "@lfd/backoffice-contracts";
import { z } from "zod";

import { seenVersionSchema } from "../../shared/http/programme-payloads.js";

export const sibilSchema = z.strictObject({
  version: seenVersionSchema,
  reportsToSibil: z.boolean(),
}) satisfies z.ZodType<SetFolieEventSibilPayload>;
export type SibilBody = z.infer<typeof sibilSchema>;
