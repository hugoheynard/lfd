import type {
  RefundFolieEventPurchasePayload,
  ValidateFolieEventRefundWishesPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

/** La forme seulement : la commande juge quels billets se rendent. */
export const refundPurchaseSchema = z.strictObject({
  ticketIds: z.array(z.string().min(1)),
}) satisfies z.ZodType<RefundFolieEventPurchasePayload>;
export type RefundPurchaseBody = z.infer<typeof refundPurchaseSchema>;

/** Un lot borné : une validation tient dans une transaction. */
const MAX_WISHES_PER_LOT = 100;

/** La forme seulement : la validation juge chaque demande. */
export const validateRefundWishesSchema = z.strictObject({
  wishIds: z.array(z.string().min(1)).min(1).max(MAX_WISHES_PER_LOT),
}) satisfies z.ZodType<ValidateFolieEventRefundWishesPayload>;
export type ValidateRefundWishesBody = z.infer<typeof validateRefundWishesSchema>;
