import type {
  SetFolieEventBuyerRefundPayload,
  SetFolieEventPaymentPayload,
  SetFolieEventPriceStepsPayload,
  SetFolieEventResalePayload,
  SetFolieEventTransferPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import { seenVersionSchema } from "../../shared/http/programme-payloads.js";
import { LATE_PAYMENT_POLICIES, PAYMENT_METHODS } from "../domain/entities/event-payment.js";
import { RESALE_OPENINGS, RESALE_PRICES } from "../domain/value-objects/resale-settings.js";

/** La forme seulement : les refus de fond (bornes, taux, marches) sont au domaine, dans ses mots. */
const moment = z.strictObject({
  day: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "heure attendue au format HH:MM"),
});

/** Comment l'événement se paie ; le rendez-vous en reçoit la même forme. */
export const paymentSettingsSchema = z.strictObject({
  vatRatePercent: z.number().nullable(),
  holdMinutes: z.number(),
  latePaymentPolicy: z.enum(LATE_PAYMENT_POLICIES),
  paymentMethods: z.array(z.enum(PAYMENT_METHODS)),
  cardAccount: z.string().nullable(),
});

export const eventPaymentSchema = paymentSettingsSchema.extend({
  version: seenVersionSchema,
}) satisfies z.ZodType<SetFolieEventPaymentPayload>;
export type EventPaymentBody = z.infer<typeof eventPaymentSchema>;

/** La forme seulement : les bornes du délai sont au domaine. */
export const buyerRefundSchema = z.strictObject({
  version: seenVersionSchema,
  buyerRefundHoursBefore: z.number().int().nullable(),
}) satisfies z.ZodType<SetFolieEventBuyerRefundPayload>;
export type BuyerRefundBody = z.infer<typeof buyerRefundSchema>;

/** La forme seulement : la combinaison sans effet se refuse au domaine. */
export const transferRulesSchema = z.strictObject({
  version: seenVersionSchema,
  transferAllowed: z.boolean(),
  transferInvitations: z.boolean(),
}) satisfies z.ZodType<SetFolieEventTransferPayload>;
export type TransferRulesBody = z.infer<typeof transferRulesSchema>;

/** La forme seulement : les bornes de la fermeture et des frais sont au domaine. */
export const resaleSchema = z.strictObject({
  version: seenVersionSchema,
  price: z.enum(RESALE_PRICES).nullable(),
  opens: z.enum(RESALE_OPENINGS),
  closesMinutesBefore: z.number(),
  feeCents: z.number(),
}) satisfies z.ZodType<SetFolieEventResalePayload>;
export type ResaleBody = z.infer<typeof resaleSchema>;

export const priceStepsSchema = z.strictObject({
  version: seenVersionSchema,
  /** Les marches écrites d'avance, dans l'ordre de l'échelle ; celle qui manque est retirée. */
  steps: z.array(
    z.strictObject({
      id: z.string().min(1).optional(),
      fromRank: z.number().nullable(),
      fromAt: moment.nullable(),
      priceCents: z.number(),
    }),
  ),
  /** Un nouveau prix à la main, dès maintenant ; `null` : aucun. */
  manualPriceCents: z.number().nullable(),
  /** Retire le prix posé à la main ; absent : il reste. */
  backToLadder: z.boolean().optional(),
}) satisfies z.ZodType<SetFolieEventPriceStepsPayload>;
export type PriceStepsBody = z.infer<typeof priceStepsSchema>;
