import type {
  CancelFolieEventTicketPayload,
  OfferFolieEventTicketsPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

/** Une liste se saisit, elle ne s'importe pas en masse : au-delà, c'est une erreur de geste. */
const MAX_RECIPIENTS = 500;

/** La forme seulement : le motif, les noms, les adresses et les nombres se jugent au domaine. */
export const offerTicketsSchema = z.strictObject({
  sessionId: z.string().min(1),
  ticketTypeId: z.string().min(1),
  reason: z.string(),
  note: z.string(),
  recipients: z
    .array(
      z.strictObject({
        name: z.string(),
        email: z.string(),
        language: z.enum(["fr", "en"]),
        count: z.number().int(),
      }),
    )
    .max(MAX_RECIPIENTS),
}) satisfies z.ZodType<OfferFolieEventTicketsPayload>;
export type OfferTicketsBody = z.infer<typeof offerTicketsSchema>;

export const cancelTicketSchema = z.strictObject({
  reason: z.string(),
}) satisfies z.ZodType<CancelFolieEventTicketPayload>;
export type CancelTicketBody = z.infer<typeof cancelTicketSchema>;
