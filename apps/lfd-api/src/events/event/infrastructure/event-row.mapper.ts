import type {
  Event as EventRow,
  EventOrder as EventOrderRow,
  EventOrderTerms as EventOrderTermsRow,
  FunctionSheet as FunctionSheetRow,
} from "../../../platform/database/client/client.js";
import { Event } from "../domain/entities/event.js";
import type { FunctionSheetState } from "../domain/entities/function-sheet.js";
import { EventApplications } from "../domain/value-objects/event-applications.js";
import { EventDate } from "../domain/value-objects/event-date.js";
import { EventName } from "../domain/value-objects/event-name.js";
import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import {
  EVENT_KINDS,
  type EventKind,
  EventPurpose,
} from "../domain/value-objects/event-purpose.js";
import { EventPeriod } from "../domain/value-objects/event-period.js";
import { eventOrderStateFromRow } from "./event-order-row.mapper.js";
import { orderTermsRecordFromRow } from "./event-order-terms-row.mapper.js";

/** Ce qui se charge avec l'événement : ses fiches et ses commandes, retirées comprises, et ses termes. */
export const EVENT_INCLUDE = { functionSheets: true, orderTerms: true, orders: true } as const;

/** Ligne → agrégat ; les value objects revalident. */
export function eventFromRow(
  row: EventRow & {
    readonly functionSheets: readonly FunctionSheetRow[];
    readonly orderTerms: EventOrderTermsRow | null;
    readonly orders: readonly EventOrderRow[];
  },
): Event {
  const start = EventDate.fromUtcDate(row.eventDate);
  const end = row.endDate === null ? start : EventDate.fromUtcDate(row.endDate);
  return Event.rehydrate({
    id: row.id,
    name: EventName.of(row.name),
    period: EventPeriod.of(start, end),
    applications: EventApplications.of(row.applications),
    archivedAt: row.archivedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    sheets: row.functionSheets.map((sheet) => sheetStateFromRow(sheet, start)),
    orderTerms: row.orderTerms === null ? null : orderTermsRecordFromRow(row.orderTerms),
    orders: row.orders.map(eventOrderStateFromRow),
    purpose: EventPurpose.rehydrate(eventKindFrom(row.kind), row.quoteId),
  });
}

export function eventKindFrom(value: string | null): EventKind | null {
  const known = EVENT_KINDS.find((kind) => kind === value);
  if (known === undefined && value !== null) {
    throw new CorruptedRecordError("event.kind");
  }
  return known ?? null;
}

/** Une fiche sans jour en base est du premier jour de l'événement. */
function sheetStateFromRow(row: FunctionSheetRow, firstDay: EventDate): FunctionSheetState {
  return {
    id: row.id,
    fileName: row.fileName,
    storageKey: row.storageKey,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    position: row.position,
    day: row.serviceDay === null ? firstDay : EventDate.fromUtcDate(row.serviceDay),
    uploadedBy: row.uploadedBy,
    uploadedAt: row.uploadedAt,
    archivedAt: row.archivedAt,
    replacesSheetId: row.replacesSheetId,
  };
}
