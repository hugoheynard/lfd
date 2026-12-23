import type { AttributeFolieEventTicketPayload } from "@lfd/backoffice-contracts";
import { z } from "zod";

/** La forme seulement : le nom et l'adresse se jugent au domaine. */
export const attributeTicketSchema = z.strictObject({
  attendee: z.strictObject({ name: z.string(), email: z.string().nullable() }).nullable(),
  samePerson: z.boolean().optional(),
}) satisfies z.ZodType<AttributeFolieEventTicketPayload>;
export type AttributeTicketBody = z.infer<typeof attributeTicketSchema>;
