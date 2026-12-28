import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import {
  RESALE_OPENINGS,
  RESALE_PRICES,
  type ResaleSettings,
} from "../domain/value-objects/resale-settings.js";

/** Les colonnes de la revente, telles que `event` les porte. */
export interface ResaleRow {
  readonly resalePrice: string | null;
  readonly resaleOpens: string;
  readonly resaleClosesMinutes: number;
  readonly resaleFeeCents: number;
}

export function readResale(row: ResaleRow): ResaleSettings {
  const price = RESALE_PRICES.find((known) => known === row.resalePrice) ?? null;
  const opens = RESALE_OPENINGS.find((known) => known === row.resaleOpens);
  if (opens === undefined || price !== row.resalePrice) {
    throw new CorruptedRecordError("folie_event.event.resale_price");
  }
  return {
    price,
    opens,
    closesMinutesBefore: row.resaleClosesMinutes,
    feeCents: row.resaleFeeCents,
  };
}

export function resaleColumns(settings: ResaleSettings): ResaleRow {
  return {
    resalePrice: settings.price,
    resaleOpens: settings.opens,
    resaleClosesMinutes: settings.closesMinutesBefore,
    resaleFeeCents: settings.feeCents,
  };
}
