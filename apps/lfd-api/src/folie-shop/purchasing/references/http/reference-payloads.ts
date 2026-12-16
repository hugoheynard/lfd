import { z } from "zod";

const PAGE = 50;
const PAGE_MAX = 200;
const SEARCH_MAX = 120;

export const directoryQuerySchema = z.strictObject({
  search: z.string().max(SEARCH_MAX).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(PAGE_MAX).default(PAGE),
});
export type DirectoryQuery = z.infer<typeof directoryQuerySchema>;

export const productDirectoryQuerySchema = directoryQuerySchema.extend({
  // Pas `z.coerce.boolean()` : le texte « false » y vaudrait vrai.
  withArchived: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});
export type ProductDirectoryQuery = z.infer<typeof productDirectoryQuerySchema>;
