import type { RefundFolieEventPurchasePayload } from "@lfd/backoffice-contracts";
import { z } from "zod";

/** La forme seulement : la commande juge quels billets se rendent. */
export const refundPurchaseSchema = z.strictObject({
  ticketIds: z.array(z.string().min(1)),
}) satisfies z.ZodType<RefundFolieEventPurchasePayload>;
export type RefundPurchaseBody = z.infer<typeof refundPurchaseSchema>;
