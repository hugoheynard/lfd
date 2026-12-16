import { z } from "zod";

const PAGE = 50;
const PAGE_MAX = 200;

export const forecastsQuerySchema = z.strictObject({
  categoryId: z.string().min(1).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(PAGE_MAX).default(PAGE),
});
export type ForecastsQuery = z.infer<typeof forecastsQuerySchema>;
