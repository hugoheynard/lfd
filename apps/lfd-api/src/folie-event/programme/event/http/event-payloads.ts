import type {
  CancelFolieEventEventPayload,
  CorrectFolieEventEventPayload,
  DraftFolieEventEventPayload,
  DuplicateFolieEventEventPayload,
  PublishFolieEventEventsPayload,
  SetFolieEventOfferQuotaPayload,
  SetFolieEventSessionsPayload,
  SetFolieEventTicketTypesPayload,
} from "@lfd/backoffice-contracts";
import { addDays } from "@lfd/contracts";
import { z } from "zod";

import { dayFilter, idFilter } from "../../../../platform/shared/http/query-filters.js";
import { localizedInputSchema, seenVersionSchema } from "../../shared/http/programme-payloads.js";
import { readCursor } from "../application/event-cursor.js";
import { EVENT_LIST_VIEWS } from "../domain/ports/event-search.js";
import type { EventFilters } from "../domain/ports/event.reader.js";
import { instantOf } from "../domain/value-objects/paris-moment.js";

/** La forme seulement : les refus de fond sont au domaine, dans ses mots. */
const day = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "heure attendue au format HH:MM");
const momentSchema = z.strictObject({ day, time });
const choiceId = z.string().min(1).nullable();

export const eventListSchema = z.strictObject({
  legalEntityId: idFilter.optional(),
  status: z.enum(["draft", "published", "paused", "cancelled", "archived"]).optional(),
  number: idFilter.transform((value) => value.toUpperCase()).optional(),
  recurringEventId: idFilter.optional(),
  /** Des jours de Paris, tous deux compris. */
  from: dayFilter.optional(),
  to: dayFilter.optional(),
});
export type EventListQuery = z.infer<typeof eventListSchema>;

const MAX_SEARCH = 100;

/** La liste page par page. `after` : le `nextCursor` de la page d'avant. */
export const eventSearchSchema = z.strictObject({
  view: z.enum(EVENT_LIST_VIEWS).default("upcoming"),
  legalEntityId: idFilter.optional(),
  recurringEventId: idFilter.optional(),
  text: z.string().trim().max(MAX_SEARCH).optional(),
  after: z
    .string()
    .transform((text, context) => {
      const cursor = readCursor(text);
      if (cursor === null) {
        context.addIssue({
          code: "custom",
          message: "curseur attendu, tel que la liste l'a rendu",
        });
        return z.NEVER;
      }
      return cursor;
    })
    .optional(),
});
export type EventSearchQuery = z.infer<typeof eventSearchSchema>;

const MIDNIGHT = "00:00";

export function eventFilters({ from, to, ...filters }: EventListQuery): EventFilters {
  return {
    ...filters,
    from: from === undefined ? undefined : instantOf({ day: from, time: MIDNIGHT }),
    until: to === undefined ? undefined : instantOf({ day: addDays(to, 1), time: MIDNIGHT }),
  };
}

export const draftEventSchema = z.strictObject({
  legalEntityId: z.string().min(1),
  title: localizedInputSchema,
  venueId: choiceId,
  themeId: choiceId,
}) satisfies z.ZodType<DraftFolieEventEventPayload>;
export type DraftEventBody = z.infer<typeof draftEventSchema>;

export const eventDetailsSchema = z.strictObject({
  version: seenVersionSchema,
  title: localizedInputSchema,
  text: localizedInputSchema.nullable(),
  posterUrl: z.string().nullable(),
  /** Absente : celle en place ; `null` : celle du thème. */
  posterColor: z.string().nullable().optional(),
  slug: z.string(),
  opensAt: momentSchema.nullable(),
  venueId: choiceId,
  themeId: choiceId,
  /** Absents : ceux de l'événement (`EntryRulesInput`). */
  minimumAge: z.number().nullable().optional(),
  entryConditions: localizedInputSchema.nullable().optional(),
  /** Absente : la valeur en place. */
  needsSeatingPlan: z.boolean().optional(),
  sellsAfterStart: z.boolean().optional(),
}) satisfies z.ZodType<CorrectFolieEventEventPayload>;
export type EventDetailsBody = z.infer<typeof eventDetailsSchema>;

export const eventSessionsSchema = z.strictObject({
  version: seenVersionSchema,
  sessions: z.array(
    z.strictObject({
      id: z.string().min(1).optional(),
      day,
      startTime: time,
      durationMinutes: z.number(),
      doorsMinutesBefore: z.number(),
      capacity: z.number(),
    }),
  ),
}) satisfies z.ZodType<SetFolieEventSessionsPayload>;
export type EventSessionsBody = z.infer<typeof eventSessionsSchema>;

export const eventTicketTypesSchema = z.strictObject({
  version: seenVersionSchema,
  ticketTypes: z.array(
    z.strictObject({
      id: z.string().min(1).optional(),
      name: localizedInputSchema,
      priceCents: z.number(),
      quota: z.number().nullable(),
      maxPerOrder: z.number(),
      salesOpenAt: momentSchema.nullable(),
      salesCloseAt: momentSchema.nullable(),
      /** Absents : le tarif garde les siens (`TicketTypeInput`). */
      vatRatePercent: z.number().nullable().optional(),
      floorCents: z.number().nullable().optional(),
      ceilingCents: z.number().nullable().optional(),
      hidden: z.boolean().optional(),
    }),
  ),
}) satisfies z.ZodType<SetFolieEventTicketTypesPayload>;
export type EventTicketTypesBody = z.infer<typeof eventTicketTypesSchema>;

const MAX_PUBLISHED_AT_ONCE = 100;

export const publishEventsSchema = z.strictObject({
  events: z
    .array(z.strictObject({ id: z.string().min(1), version: seenVersionSchema }))
    .min(1)
    .max(MAX_PUBLISHED_AT_ONCE)
    .refine((events) => new Set(events.map(({ id }) => id)).size === events.length, {
      message: "le même événement y est deux fois",
    }),
}) satisfies z.ZodType<PublishFolieEventEventsPayload>;
export type PublishEventsBody = z.infer<typeof publishEventsSchema>;

export const cancelEventSchema = z.strictObject({
  version: seenVersionSchema,
  reason: z.string(),
}) satisfies z.ZodType<CancelFolieEventEventPayload>;
export type CancelEventBody = z.infer<typeof cancelEventSchema>;

export const offerQuotaSchema = z.strictObject({
  version: seenVersionSchema,
  offerQuota: z.number().int().nullable(),
  /** Absent : la limite par personne garde sa valeur. */
  offerQuotaPerStaff: z.number().int().nullable().optional(),
}) satisfies z.ZodType<SetFolieEventOfferQuotaPayload>;
export type OfferQuotaBody = z.infer<typeof offerQuotaSchema>;

export const duplicateEventSchema = z.strictObject({
  legalEntityId: z.string().min(1),
  day: day.nullable(),
  venueId: choiceId,
}) satisfies z.ZodType<DuplicateFolieEventEventPayload>;
export type DuplicateEventBody = z.infer<typeof duplicateEventSchema>;
