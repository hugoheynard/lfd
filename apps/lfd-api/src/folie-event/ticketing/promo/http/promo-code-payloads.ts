import type {
  DeclareFolieEventPromoCodePayload,
  ReviseFolieEventPromoCodePayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import type { PromoTermsInput } from "../domain/promo-code.js";

/**
 * La forme seulement : des lettres illisibles, deux remises, un tarif d'un
 * autre événement, un maximum sous les utilisations ou une fenêtre à l'envers
 * se refusent au domaine, dans ses mots. Les dates sont des instants ISO.
 */
const termsShape = {
  percentOff: z.number().int().nullable(),
  amountOffCents: z.number().int().nullable(),
  ticketTypeIds: z.array(z.string().min(1)).max(100),
  maxUses: z.number().int().nullable(),
  validFrom: z.iso.datetime({ offset: true }).nullable(),
  validUntil: z.iso.datetime({ offset: true }).nullable(),
};

export const promoTermsSchema = z.strictObject(
  termsShape,
) satisfies z.ZodType<ReviseFolieEventPromoCodePayload>;
export type PromoTermsBody = z.infer<typeof promoTermsSchema>;

export const declarePromoCodeSchema = z.strictObject({
  code: z.string().max(64),
  ...termsShape,
}) satisfies z.ZodType<DeclareFolieEventPromoCodePayload>;
export type DeclarePromoCodeBody = z.infer<typeof declarePromoCodeSchema>;

/** Les instants de l'envoi, en dates. */
export function termsOf(body: PromoTermsBody): PromoTermsInput {
  return {
    percentOff: body.percentOff,
    amountOffCents: body.amountOffCents,
    ticketTypeIds: body.ticketTypeIds,
    maxUses: body.maxUses,
    validFrom: body.validFrom === null ? null : new Date(body.validFrom),
    validUntil: body.validUntil === null ? null : new Date(body.validUntil),
  };
}
