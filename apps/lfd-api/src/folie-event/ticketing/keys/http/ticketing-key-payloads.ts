import type { FolieEventTicketingKeyPurpose } from "@lfd/backoffice-contracts";
import { z } from "zod";

/** L'usage, dans l'adresse. */
export const keyPurposeSchema = z.enum([
  "ticket_qr",
  "access_link",
]) satisfies z.ZodType<FolieEventTicketingKeyPurpose>;
