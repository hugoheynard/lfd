import type { RescheduleFolieEventSessionPayload } from "@lfd/backoffice-contracts";
import { z } from "zod";

import { seenVersionSchema } from "../../shared/http/programme-payloads.js";

/** La forme seulement : la date, la jauge et le lieu se jugent au domaine et à la billetterie. */
export const rescheduleSessionSchema = z.strictObject({
  version: seenVersionSchema,
  session: z.strictObject({
    day: z.iso.date(),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "heure attendue au format HH:MM"),
    durationMinutes: z.number(),
    doorsMinutesBefore: z.number(),
    capacity: z.number(),
  }),
  venueId: z.string().min(1).nullable(),
}) satisfies z.ZodType<RescheduleFolieEventSessionPayload>;
export type RescheduleSessionBody = z.infer<typeof rescheduleSessionSchema>;
