import { z } from "zod";

import {
  WRITE_OFF_REASONS,
  WRITE_OFF_STATUSES,
  type WriteOffStatus,
} from "../domain/entities/write-off.js";

/** Forme des corps des pertes ; les quantités et les textes se jugent dans l'agrégat. */

const LINES_MAX = 500;
const TEXT_MAX_LENGTH = 1000;

export const declareWriteOffSchema = z.strictObject({
  locationId: z.string().min(1),
  reason: z.enum(WRITE_OFF_REASONS),
  note: z.string().max(TEXT_MAX_LENGTH).nullable().default(null),
  lines: z
    .array(
      z.strictObject({ binId: z.string().min(1), sku: z.string().min(1), quantity: z.number() }),
    )
    .max(LINES_MAX),
});
export type DeclareWriteOffBody = z.infer<typeof declareWriteOffSchema>;

export const rejectWriteOffSchema = z.strictObject({ reason: z.string().max(TEXT_MAX_LENGTH) });
export type RejectWriteOffBody = z.infer<typeof rejectWriteOffSchema>;

export const writeOffStatusQuerySchema = z.strictObject({
  status: z.enum(["all", ...WRITE_OFF_STATUSES]).default("all"),
});
export type WriteOffStatusQuery = z.infer<typeof writeOffStatusQuerySchema>;

export function statusesOf({ status }: WriteOffStatusQuery): readonly WriteOffStatus[] {
  return status === "all" ? WRITE_OFF_STATUSES : [status];
}
