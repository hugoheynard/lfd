import { z } from "zod";

/** Forme des corps de l'inventaire tournant ; les fréquences se refusent dans le domaine. */

/** Une petite liste : ce qu'une personne compte dans sa journée sans y passer la journée. */
const DAILY_LINES = 30;
const DAILY_LINES_MAX = 200;

export const cycleListQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(DAILY_LINES_MAX).default(DAILY_LINES),
});
export type CycleListQuery = z.infer<typeof cycleListQuerySchema>;

export const openCycleCountSchema = z.strictObject({
  warehouseId: z.string().min(1),
  /** Les articles de la liste lue. */
  skus: z.array(z.string().min(1)).min(1).max(DAILY_LINES_MAX),
});
export type OpenCycleCountBody = z.infer<typeof openCycleCountSchema>;

export const countCadenceSchema = z.strictObject({
  aMonths: z.number(),
  bMonths: z.number(),
  cMonths: z.number(),
});
export type CountCadenceBody = z.infer<typeof countCadenceSchema>;
