import { z } from "zod";

import { VALUATION_PAGE_MAX } from "../domain/page.js";

/** Forme des lectures de la valeur. Les jours et le mois sont jugés par la période, dans ses mots. */

const PAGE_DEFAULT = 100;

const page = {
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(VALUATION_PAGE_MAX).default(PAGE_DEFAULT),
};

export const pageQuerySchema = z.strictObject(page);
export type PageQuery = z.infer<typeof pageQuerySchema>;

export const dayQuerySchema = z.strictObject({ day: z.string(), ...page });
export type DayQuery = z.infer<typeof dayQuerySchema>;

export const periodQuerySchema = z.strictObject({ from: z.string(), to: z.string(), ...page });
export type PeriodQuery = z.infer<typeof periodQuerySchema>;

export const monthQuerySchema = z.strictObject({ month: z.string() });
export type MonthQuery = z.infer<typeof monthQuerySchema>;
