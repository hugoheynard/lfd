import type { OpenFolieEventOfferLinkPayload } from "@lfd/backoffice-contracts";
import type { FolieEventAcceptInvitationPayload } from "@lfd/folie-event-contracts";
import { z } from "zod";

/** La forme seulement : les bornes, la date et la note se jugent au domaine. */
export const offerLinkSchema = z.strictObject({
  sessionId: z.string().min(1),
  ticketTypeId: z.string().min(1),
  reason: z.string(),
  note: z.string(),
  maxClaims: z.number(),
  expiresOn: z.iso.date(),
}) satisfies z.ZodType<OpenFolieEventOfferLinkPayload>;
export type OfferLinkBody = z.infer<typeof offerLinkSchema>;

export const acceptInvitationSchema = z.strictObject({
  name: z.string().max(400),
  email: z.string().max(320),
  language: z.enum(["fr", "en"]),
  termsVersionId: z.string().min(1).max(64).nullable().optional(),
}) satisfies z.ZodType<FolieEventAcceptInvitationPayload>;
export type AcceptInvitationBody = z.infer<typeof acceptInvitationSchema>;
