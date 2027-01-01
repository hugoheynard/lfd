import type {
  FolieEventEventSummaryView,
  FolieEventEventView,
  FolieEventOriginView,
  FolieEventPaymentSettings,
  FolieEventSessionView,
  FolieEventTicketTypeView,
} from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";

import type { PaymentSettings } from "../domain/entities/event-payment.js";
import type { EventOrigin } from "../domain/entities/event-origin.js";
import { minutesBetween, totalCapacity, type Session } from "../domain/entities/session-list.js";
import type { TicketType } from "../domain/entities/ticket-type-list.js";
import { resolveVatRate } from "../domain/entities/vat-resolution.js";
import type { EventRecord } from "../domain/ports/event.reader.js";
import type { ParisMoment } from "../domain/value-objects/paris-moment.js";

export function eventSummaryView({ event, venue, theme }: EventRecord): FolieEventEventSummaryView {
  return {
    id: event.id,
    number: event.number,
    legalEntityId: event.legalEntityId,
    title: event.title,
    posterUrl: event.posterUrl,
    status: event.status,
    version: event.version,
    venue: venue === null ? null : { id: venue.id, name: venue.name, archived: venue.archived },
    theme,
    startsAt: event.sessions[0]?.startsAt.toISOString() ?? null,
    sessionCount: event.sessions.length,
    capacity: totalCapacity(event.sessions),
    origin: originView(event.origin),
  };
}

/** Le créneau n'intéresse que le calendrier. */
function originView(origin: EventOrigin | null): FolieEventOriginView | null {
  if (origin === null) {
    return null;
  }
  const { recurringEventId, day, handEdited } = origin;
  return { recurringEventId, day, handEdited };
}

/** @param maxAttendance sa jauge exploitable ; `null` : sans lieu. */
export function eventView(record: EventRecord, maxAttendance: number | null): FolieEventEventView {
  const { event } = record;
  return {
    ...eventSummaryView(record),
    text: event.text,
    posterColor: event.posterColor,
    minimumAge: event.minimumAge,
    entryConditions: event.entryConditions,
    needsSeatingPlan: event.needsSeatingPlan,
    sellsAfterStart: event.sellsAfterStart,
    slug: event.slug,
    cancellationReason: event.cancellationReason,
    opensAt: localOrNull(event.opensAt),
    sessions: event.sessions.map((session) => sessionView(session, maxAttendance)),
    ticketTypes: event.ticketTypes.map((type) => ticketTypeView(type, event.payment)),
    payment: paymentView(event.payment),
    offerQuota: event.offerQuota,
    offerQuotaPerStaff: event.offerQuotaPerStaff,
    buyerRefundHoursBefore: event.buyerRefundHoursBefore,
    transferAllowed: event.transferAllowed,
    transferInvitations: event.transferInvitations,
    resale: event.resale,
    reportsToSibil: event.reportsToSibil,
    featured: event.featured,
    soldOut: event.soldOut,
    partnerLogos: event.partnerLogos,
  };
}

function ticketTypeView(
  { vatRate, steps, salesOpenAt, salesCloseAt, templateId: _template, ...type }: TicketType,
  payment: PaymentSettings,
): FolieEventTicketTypeView {
  return {
    ...type,
    salesOpenAt: localOrNull(salesOpenAt),
    salesCloseAt: localOrNull(salesCloseAt),
    vatRatePercent: vatRate?.percent ?? null,
    resolvedVatRatePercent: resolveVatRate(payment, { vatRate })?.percent ?? null,
    steps: steps.map(({ id, fromRank, fromAt, priceCents, manualBy }) => ({
      id,
      fromRank,
      fromAt: localOrNull(fromAt),
      priceCents,
      byHand: manualBy !== null,
    })),
  };
}

/** Comment on paie, pour l'écran : l'événement et son rendez-vous le disent pareil. */
export function paymentView({ vatRate, ...payment }: PaymentSettings): FolieEventPaymentSettings {
  return { ...payment, vatRatePercent: vatRate?.percent ?? null };
}

function sessionView(session: Session, maxAttendance: number | null): FolieEventSessionView {
  const { day, time } = instantToLocal(session.startsAt);
  return {
    id: session.id,
    day,
    startTime: time,
    durationMinutes: minutesBetween(session.startsAt, session.endsAt),
    doorsMinutesBefore: minutesBetween(session.doorsAt, session.startsAt),
    capacity: session.capacity,
    startsAt: session.startsAt.toISOString(),
    endsAt: session.endsAt.toISOString(),
    exceedsVenue: maxAttendance !== null && session.capacity > maxAttendance,
  };
}

function localOrNull(instant: Date | null): ParisMoment | null {
  return instant === null ? null : instantToLocal(instant);
}
