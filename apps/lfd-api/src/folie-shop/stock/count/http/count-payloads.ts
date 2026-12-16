import { z } from "zod";

import { COUNT_STATUSES, OPEN_COUNTS, type CountStatus } from "../domain/entities/count-state.js";

/**
 * Forme des corps des gestes d'un inventaire. Les quantités et le périmètre ne
 * sont PAS vérifiés ici : l'agrégat les refuse dans ses mots.
 */

const LINES_MAX = 500;
const TEXT_MAX_LENGTH = 64;
const REASON_MAX_LENGTH = 1000;

/** L'identifiant tiré au poste. */
const entryId = z.string().min(1).max(TEXT_MAX_LENGTH);

/** Depuis combien de secondes la lecture a été faite, sans réseau ; l'agrégat en tient les bornes. */
const ageSeconds = z.number().optional();

export const openCountSchema = z.strictObject({
  locationId: z.string().min(1),
  scope: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("all") }),
    z.strictObject({ kind: z.literal("items"), skus: z.array(z.string().min(1)).max(LINES_MAX) }),
    z.strictObject({ kind: z.literal("bins"), binIds: z.array(z.string().min(1)).max(LINES_MAX) }),
  ]),
});
export type OpenCountBody = z.infer<typeof openCountSchema>;

export const countScansSchema = z.strictObject({
  scans: z
    .array(
      z.strictObject({
        scanId: entryId,
        binId: z.string().min(1),
        code: z.string().trim().min(1).max(TEXT_MAX_LENGTH),
        ageSeconds,
      }),
    )
    .min(1)
    .max(LINES_MAX),
});
export type CountScansBody = z.infer<typeof countScansSchema>;

export const countedLineSchema = z.strictObject({
  entryId,
  binId: z.string().min(1),
  sku: z.string().min(1),
  counted: z.number(),
  ageSeconds,
});
export type CountedLineBody = z.infer<typeof countedLineSchema>;

export const recountSchema = z.strictObject({
  entryId,
  binId: z.string().min(1),
  sku: z.string().min(1),
});
export type RecountBody = z.infer<typeof recountSchema>;

export const finishCountSchema = z.strictObject({
  /** « Le reste est absent » : ce qui n'est pas compté vaut zéro. */
  missingIsAbsent: z.boolean().default(false),
});
export type FinishCountBody = z.infer<typeof finishCountSchema>;

export const sendBackSchema = z.strictObject({ reason: z.string().max(REASON_MAX_LENGTH) });
export type SendBackBody = z.infer<typeof sendBackSchema>;

/** `open`, par défaut : ni validé, ni abandonné. */
export const countStatusQuerySchema = z.strictObject({
  status: z.enum(["open", ...COUNT_STATUSES]).default("open"),
});
export type CountStatusQuery = z.infer<typeof countStatusQuerySchema>;

export function statusesOf({ status }: CountStatusQuery): readonly CountStatus[] {
  return status === "open" ? OPEN_COUNTS : [status];
}
