import type {
  RefundFolieEventPurchasePayload,
  ValidateFolieEventRefundWishesPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import { idFilter } from "../../../../platform/shared/http/query-filters.js";

/** La forme seulement : la commande juge quels billets se rendent. */
export const refundPurchaseSchema = z.strictObject({
  ticketIds: z.array(z.string().min(1)),
}) satisfies z.ZodType<RefundFolieEventPurchasePayload>;
export type RefundPurchaseBody = z.infer<typeof refundPurchaseSchema>;

/** Des identifiants séparés par des virgules, un au moins. */
function idList(max: number) {
  return z
    .string({ error: "identifiants attendus, séparés par des virgules" })
    .transform((raw) => raw.split(",").map((id) => id.trim()))
    .pipe(z.array(idFilter).min(1).max(max));
}

/** Au-delà de ce qu'une commande porte ; borne la longueur de l'adresse. */
const MAX_TICKETS_PER_TOTAL = 200;

/** Un lot borné : une validation tient dans une transaction. */
const MAX_WISHES_PER_LOT = 100;

/** La forme seulement : la validation juge chaque demande. */
export const validateRefundWishesSchema = z.strictObject({
  wishIds: z.array(z.string().min(1)).min(1).max(MAX_WISHES_PER_LOT),
}) satisfies z.ZodType<ValidateFolieEventRefundWishesPayload>;
export type ValidateRefundWishesBody = z.infer<typeof validateRefundWishesSchema>;

export const refundTotalQuerySchema = z.strictObject({ ticketIds: idList(MAX_TICKETS_PER_TOTAL) });
export type RefundTotalFilters = z.infer<typeof refundTotalQuerySchema>;

export const refundWishesTotalQuerySchema = z.strictObject({
  wishIds: idList(MAX_WISHES_PER_LOT),
});
export type RefundWishesTotalFilters = z.infer<typeof refundWishesTotalQuerySchema>;
