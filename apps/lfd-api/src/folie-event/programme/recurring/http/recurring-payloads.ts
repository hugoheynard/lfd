import type {
  ChangeFolieEventRecurringEventPayload,
  ChooseFolieEventDayThemePayload,
  DeclareFolieEventRecurringEventPayload,
  PreviewFolieEventRecurringChangePayload,
  SkipFolieEventDayPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import { idFilter } from "../../../../platform/shared/http/query-filters.js";
import { paymentSettingsSchema } from "../../event/http/event-sales-payloads.js";
import { localizedInputSchema, seenVersionSchema } from "../../shared/http/programme-payloads.js";

/** La forme seulement : les refus de fond sont au domaine, dans ses mots. */
export const recurringListSchema = z.strictObject({ legalEntityId: idFilter.optional() });
export type RecurringListQuery = z.infer<typeof recurringListSchema>;

/** Absents : ceux en place (`RecurringLookInput`). */
const lookSchema = {
  posterUrl: z.string().nullable().optional(),
  text: localizedInputSchema.nullable().optional(),
};

const slotSchema = z.strictObject({
  title: localizedInputSchema.nullable().optional(),
  ...lookSchema,
  /** Absent : un créneau neuf. */
  id: z.string().min(1).optional(),
  weekdays: z.array(z.number()),
  startTime: z.string(),
  durationMinutes: z.number(),
  doorsMinutesBefore: z.number(),
  capacity: z.number(),
  themeIds: z.array(z.string().min(1)),
});

const dayRangeSchema = z.strictObject({ startsOn: z.iso.date(), endsOn: z.iso.date() });

const recurringPlanSchema = z.strictObject({
  title: localizedInputSchema,
  ...lookSchema,
  venueId: z.string().min(1),
  periods: z.array(dayRangeSchema),
  exceptions: z.array(dayRangeSchema),
  everyWeeks: z.number(),
  opensMinutesBefore: z.number().nullable(),
  /** Absents : ceux de l'événement récurrent (`EntryRulesInput`). */
  minimumAge: z.number().nullable().optional(),
  entryConditions: localizedInputSchema.nullable().optional(),
  /** Absente : la valeur en place. */
  needsSeatingPlan: z.boolean().optional(),
  sellsAfterStart: z.boolean().optional(),
  slots: z.array(slotSchema),
  ticketTypes: z.array(
    z.strictObject({
      /** Absent : un tarif neuf. */
      id: z.string().min(1).optional(),
      name: localizedInputSchema,
      priceCents: z.number(),
      quota: z.number().nullable(),
      maxPerOrder: z.number(),
      salesOpenMinutesBefore: z.number().nullable(),
      salesCloseMinutesBefore: z.number().nullable(),
      /** Absents : ceux que le tarif avait (`TicketTemplateInput`). */
      vatRatePercent: z.number().nullable().optional(),
      floorCents: z.number().nullable().optional(),
      ceilingCents: z.number().nullable().optional(),
      hidden: z.boolean().optional(),
    }),
  ),
  /** Absent : le rendez-vous garde les siens. */
  payment: paymentSettingsSchema.optional(),
});

export const declareRecurringEventSchema = recurringPlanSchema.extend({
  legalEntityId: z.string().min(1),
}) satisfies z.ZodType<DeclareFolieEventRecurringEventPayload>;
export type DeclareRecurringEventBody = z.infer<typeof declareRecurringEventSchema>;

export const previewChangeSchema = recurringPlanSchema.extend({
  version: seenVersionSchema,
}) satisfies z.ZodType<PreviewFolieEventRecurringChangePayload>;
export type PreviewChangeBody = z.infer<typeof previewChangeSchema>;

export const changeRecurringEventSchema = previewChangeSchema.extend({
  /** Toutes les dates de l'aperçu, avec la version qu'il montrait. */
  dates: z.array(z.strictObject({ id: z.string().min(1), version: seenVersionSchema })),
}) satisfies z.ZodType<ChangeFolieEventRecurringEventPayload>;
export type ChangeRecurringEventBody = z.infer<typeof changeRecurringEventSchema>;

export const skipDaySchema = z.strictObject({
  version: seenVersionSchema,
  evenIfEdited: z.boolean().default(false),
}) satisfies z.ZodType<SkipFolieEventDayPayload>;
export type SkipDayBody = z.infer<typeof skipDaySchema>;

export const dayThemeSchema = skipDaySchema.extend({
  themeId: z.string().min(1).nullable(),
}) satisfies z.ZodType<ChooseFolieEventDayThemePayload>;
export type DayThemeBody = z.infer<typeof dayThemeSchema>;
