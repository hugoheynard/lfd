import type { FolieEventRegistrationPayload } from "@lfd/folie-event-contracts";
import { z } from "zod";

import type { RegistrationRequest } from "../application/register.js";

/**
 * La forme seulement : un nom vide, une adresse illisible, un tarif payant ou
 * plus que le maximum se refusent au domaine, dans ses mots.
 */
export const registrationSchema = z.strictObject({
  requestId: z.string().min(1).max(100),
  sessionId: z.string().min(1),
  email: z.string().max(320),
  name: z.string().max(400),
  language: z.enum(["fr", "en"]),
  lines: z
    .array(z.strictObject({ ticketTypeId: z.string().min(1), count: z.number().int().min(1) }))
    .min(1)
    .max(30),
  termsVersionId: z.string().min(1).max(64).nullable().optional(),
}) satisfies z.ZodType<RegistrationRequest & FolieEventRegistrationPayload>;

export type RegistrationPayload = z.infer<typeof registrationSchema>;
