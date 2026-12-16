import { z } from "zod";

import { ALLOCATION_DIRECTIONS } from "../domain/services/stock-allocation.js";

/** Forme des corps d'une allocation ; les quantités se refusent dans le domaine. */

const LINES_MAX = 500;

export const proposeAllocationSchema = z.strictObject({
  onlineLocationId: z.string().min(1),
  direction: z.enum(ALLOCATION_DIRECTIONS),
  lines: z
    .array(z.strictObject({ sku: z.string().min(1), quantity: z.number().int().min(1) }))
    .min(1)
    .max(LINES_MAX),
});
export type ProposeAllocationBody = z.infer<typeof proposeAllocationSchema>;

export const moveAllocationSchema = z.strictObject({
  onlineLocationId: z.string().min(1),
  direction: z.enum(ALLOCATION_DIRECTIONS),
  lines: z
    .array(
      z.strictObject({ binId: z.string().min(1), sku: z.string().min(1), quantity: z.number() }),
    )
    .min(1)
    .max(LINES_MAX),
});
export type MoveAllocationBody = z.infer<typeof moveAllocationSchema>;
