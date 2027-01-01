import {
  Prisma,
  type FolieEventEvent as EventRow,
  type FolieEventEventSlug as SlugRow,
  type FolieEventSession as SessionRow,
  type FolieEventTicketType as TicketTypeRow,
  type FolieEventTicketTypePriceStep as PriceStepRow,
} from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { localizedColumn, readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { dayColumn, readDayColumn } from "../../shared/infrastructure/day-column.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";
import type { EventOrigin } from "../domain/entities/event-origin.js";
import type { EventSnapshot } from "../domain/entities/event.js";
import type { Session } from "../domain/entities/session-list.js";
import type { PriceStep } from "../domain/entities/price-ladder.js";
import type { TicketType } from "../domain/entities/ticket-type-list.js";
import { entryColumns, readEntryRules } from "./entry-columns.js";
import { partnerLogosColumn, readPartnerLogos } from "./partner-logo-column.js";
import {
  paymentColumns,
  readPayment,
  readTicketPricing,
  ticketPricingColumns,
} from "./pricing-columns.js";
import { readResale, resaleColumns } from "./resale-columns.js";

/** Ce qu'il faut pour relire un événement entier : ses lignes en service, et son adresse courante. */
export const WITH_PARTS = {
  slugs: { where: { isCurrent: true } },
  sessions: { where: { archivedAt: null }, orderBy: [{ startsAt: "asc" }, { id: "asc" }] },
  ticketTypes: {
    where: { archivedAt: null },
    orderBy: [{ position: "asc" }, { id: "asc" }],
    include: {
      priceSteps: { where: { archivedAt: null }, orderBy: [{ position: "asc" }, { id: "asc" }] },
    },
  },
} satisfies Prisma.FolieEventEventInclude;

export type EventWithParts = EventRow & {
  readonly slugs: readonly SlugRow[];
  readonly sessions: readonly SessionRow[];
  readonly ticketTypes: readonly (TicketTypeRow & {
    readonly priceSteps: readonly PriceStepRow[];
  })[];
};

export function toSnapshot(row: EventWithParts): EventSnapshot {
  const [slug] = row.slugs;
  if (slug === undefined) {
    throw new CorruptedRecordError("folie_event.event_slug");
  }
  return {
    id: row.id,
    number: row.number,
    legalEntityId: row.legalEntityId,
    title: readLocalizedColumn(FOLIE_EVENT_LANGUAGES, row.title, "folie_event.event.title"),
    text:
      row.text === null
        ? null
        : readLocalizedColumn(FOLIE_EVENT_LANGUAGES, row.text, "folie_event.event.text"),
    posterUrl: row.posterUrl,
    posterColor: row.posterColor,
    slug: slug.slug,
    opensAt: row.opensAt,
    venueId: row.venueId,
    themeId: row.themeId,
    ...readEntryRules(row, "event"),
    needsSeatingPlan: row.needsSeatingPlan,
    sellsAfterStart: row.sellsAfterStart,
    sessions: row.sessions.map(({ id, doorsAt, startsAt, endsAt, capacity, rescheduledFrom }) => ({
      id,
      doorsAt,
      startsAt,
      endsAt,
      capacity,
      rescheduledFrom,
    })),
    ticketTypes: row.ticketTypes.map((type) => ({
      id: type.id,
      name: readLocalizedColumn(FOLIE_EVENT_LANGUAGES, type.name, "folie_event.ticket_type.name"),
      priceCents: type.priceCents,
      quota: type.quota,
      maxPerOrder: type.maxPerOrder,
      salesOpenAt: type.salesOpenAt,
      salesCloseAt: type.salesCloseAt,
      ...readTicketPricing(type, "ticket_type"),
      templateId: type.templateId,
      steps: type.priceSteps.map(({ id, fromRank, fromAt, priceCents, manualBy }): PriceStep => ({
        id,
        fromRank,
        fromAt,
        priceCents,
        manualBy,
      })),
    })),
    payment: readPayment(row, "event"),
    status: row.status,
    cancellationReason: row.cancellationReason,
    archiveReason: row.archiveReason,
    origin: originOf(row),
    offerQuota: row.offerQuota,
    offerQuotaPerStaff: row.offerQuotaPerStaff,
    buyerRefundHoursBefore: row.buyerRefundHoursBefore,
    transferAllowed: row.transferAllowed,
    transferInvitations: row.transferInvitations,
    resale: readResale(row),
    reportsToSibil: row.reportsToSibil,
    featured: row.featured,
    soldOut: row.soldOut,
    partnerLogos: readPartnerLogos(row.partnerLogos),
    version: row.version,
  };
}

/** Les colonnes qu'un geste réécrit ; l'identité, le numéro et la société ne changent jamais. */
export function eventColumns(event: EventSnapshot) {
  return {
    title: localizedColumn(FOLIE_EVENT_LANGUAGES, event.title),
    text: event.text === null ? Prisma.DbNull : localizedColumn(FOLIE_EVENT_LANGUAGES, event.text),
    posterUrl: event.posterUrl,
    posterColor: event.posterColor,
    opensAt: event.opensAt,
    venueId: event.venueId,
    themeId: event.themeId,
    ...entryColumns(event),
    needsSeatingPlan: event.needsSeatingPlan,
    sellsAfterStart: event.sellsAfterStart,
    offerQuota: event.offerQuota,
    offerQuotaPerStaff: event.offerQuotaPerStaff,
    buyerRefundHoursBefore: event.buyerRefundHoursBefore,
    transferAllowed: event.transferAllowed,
    transferInvitations: event.transferInvitations,
    ...resaleColumns(event.resale),
    reportsToSibil: event.reportsToSibil,
    featured: event.featured,
    soldOut: event.soldOut,
    partnerLogos: partnerLogosColumn(event.partnerLogos),
    ...paymentColumns(event.payment),
    ...standingColumns(event),
  };
}

/** Ce qu'un changement d'état réécrit, et rien d'autre. */
export function standingColumns(event: EventSnapshot) {
  const { status, cancellationReason, archiveReason, version } = event;
  return { status, cancellationReason, archiveReason, version };
}

/** Ce qui s'écrit à la naissance et ne change plus jamais. */
export function birthColumns({ id, number, legalEntityId, origin }: EventSnapshot) {
  return {
    id,
    number,
    legalEntityId,
    recurringEventId: origin?.recurringEventId ?? null,
    originSlotId: origin?.slotId ?? null,
    originDay: origin === null ? null : dayColumn(origin.day),
  };
}

function originOf(row: EventRow): EventOrigin | null {
  const { recurringEventId, originSlotId: slotId, originDay, handEditedAt } = row;
  return recurringEventId === null || slotId === null || originDay === null
    ? null
    : {
        recurringEventId,
        slotId,
        day: readDayColumn(originDay),
        handEdited: handEditedAt !== null,
      };
}

export function sessionColumns({ id, ...columns }: Session) {
  return { id, columns };
}

export function ticketTypeColumns(type: TicketType, position: number) {
  const { id, name, priceCents, quota, maxPerOrder, salesOpenAt, salesCloseAt } = type;
  return {
    id,
    columns: {
      priceCents,
      quota,
      maxPerOrder,
      salesOpenAt,
      salesCloseAt,
      ...ticketPricingColumns(type),
      templateId: type.templateId ?? null,
      position,
      name: localizedColumn(FOLIE_EVENT_LANGUAGES, name),
    },
  };
}

/** Les marches d'un tarif, à leur rang dans l'échelle. */
export function priceStepRows({ id: ticketTypeId, steps }: TicketType) {
  return steps.map(({ id, fromRank, fromAt, priceCents, manualBy }, position) => ({
    id,
    ticketTypeId,
    position,
    fromRank,
    fromAt,
    priceCents,
    manualBy,
  }));
}
