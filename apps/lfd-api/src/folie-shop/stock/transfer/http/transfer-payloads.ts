import { z } from "zod";

import {
  OPEN_TRANSFERS,
  SCAN_PHASES,
  TRANSFER_STATUSES,
  type TransferStatus,
} from "../domain/entities/transfer-state.js";

/**
 * Forme des corps des gestes d'un transfert. Les quantités et les dates ne
 * sont PAS vérifiées ici : l'agrégat les refuse dans ses mots.
 */

const LINES_MAX = 500;
const TEXT_MAX_LENGTH = 64;

export const draftTransferSchema = z.strictObject({
  originLocationId: z.string().min(1),
  destinationLocationId: z.string().min(1),
  expectedArrivalOn: z.string().nullable().default(null),
  lines: z
    .array(z.strictObject({ sku: z.string().min(1), quantity: z.number() }))
    .max(LINES_MAX)
    .default([]),
});
export type DraftTransferBody = z.infer<typeof draftTransferSchema>;

export const transferLineSchema = z.strictObject({ quantity: z.number() });
export type TransferLineBody = z.infer<typeof transferLineSchema>;

export const transferArrivalSchema = z.strictObject({ expectedArrivalOn: z.string() });
export type TransferArrivalBody = z.infer<typeof transferArrivalSchema>;

export const transferPicksSchema = z.strictObject({
  picks: z
    .array(
      z.strictObject({ binId: z.string().min(1), sku: z.string().min(1), quantity: z.number() }),
    )
    .min(1)
    .max(LINES_MAX),
});
export type TransferPicksBody = z.infer<typeof transferPicksSchema>;

const reading = {
  scanId: z.string().min(1).max(TEXT_MAX_LENGTH),
  code: z.string().trim().min(1).max(TEXT_MAX_LENGTH),
};

/** Au prélèvement, chaque lecture dit l'adresse où la pièce a été prise. */
export const pickScansSchema = z.strictObject({
  scans: z
    .array(z.strictObject({ ...reading, binId: z.string().min(1) }))
    .min(1)
    .max(LINES_MAX),
});
export type PickScansBody = z.infer<typeof pickScansSchema>;

export const arrivalScansSchema = z.strictObject({
  scans: z.array(z.strictObject(reading)).min(1).max(LINES_MAX),
});
export type ArrivalScansBody = z.infer<typeof arrivalScansSchema>;

export const scanPhaseSchema = z.strictObject({ phase: z.enum(SCAN_PHASES) });
export type ScanPhaseBody = z.infer<typeof scanPhaseSchema>;

export const transferCountSchema = z.strictObject({ counted: z.number() });
export type TransferCountBody = z.infer<typeof transferCountSchema>;

export const receiveTransferSchema = z.strictObject({
  /** Absente ou `null` : l'adresse de naissance de la destination. */
  binId: z.string().min(1).nullable().default(null),
  /** « Tout est perdu » : demandé quand rien n'est compté, refusé sinon. */
  everythingLost: z.boolean().default(false),
});
export type ReceiveTransferBody = z.infer<typeof receiveTransferSchema>;

/** `open`, par défaut : ni arrivé, ni annulé. */
export const transferStatusQuerySchema = z.strictObject({
  status: z.enum(["open", ...TRANSFER_STATUSES]).default("open"),
});
export type TransferStatusQuery = z.infer<typeof transferStatusQuerySchema>;

export function statusesOf({ status }: TransferStatusQuery): readonly TransferStatus[] {
  return status === "open" ? OPEN_TRANSFERS : [status];
}
