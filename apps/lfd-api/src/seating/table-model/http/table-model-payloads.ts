import type {
  AddSeatingTableModelPayload,
  CorrectSeatingTableModelPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import { idFilter } from "../../../platform/shared/http/query-filters.js";
import { tableFurniture } from "../../shared/http/layout-payloads.js";

const versionSchema = z.number().int().min(1);

export const addTableModelSchema = z.strictObject({
  place: z.strictObject({ type: z.string().min(1), id: z.string().min(1) }),
  name: z.string(),
  stock: z.number().nullable(),
  ...tableFurniture,
}) satisfies z.ZodType<AddSeatingTableModelPayload>;
export type AddTableModelBody = z.infer<typeof addTableModelSchema>;

export const correctTableModelSchema = z.strictObject({
  version: versionSchema,
  name: z.string(),
  stock: z.number().nullable(),
  ...tableFurniture,
}) satisfies z.ZodType<CorrectSeatingTableModelPayload>;
export type CorrectTableModelBody = z.infer<typeof correctTableModelSchema>;

export const tableModelTransitionSchema = z.strictObject({ version: versionSchema });
export type TableModelTransitionBody = z.infer<typeof tableModelTransitionSchema>;

export const tableModelFiltersSchema = z.strictObject({ placeType: idFilter, placeId: idFilter });
export type TableModelFilters = z.infer<typeof tableModelFiltersSchema>;
