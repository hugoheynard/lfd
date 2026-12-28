import { z } from "zod";

const PAGE = 50;
const PAGE_MAX = 200;
const SEARCH_MAX = 120;

/** La forme des filtres : une recherche par nom ou e-mail, et une page bornée. */
export const guestListSchema = z.strictObject({
  q: z.string().trim().min(1).max(SEARCH_MAX).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(PAGE_MAX).default(PAGE),
});
export type GuestListQuery = z.infer<typeof guestListSchema>;
