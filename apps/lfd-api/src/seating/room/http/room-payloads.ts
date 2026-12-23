import type { CorrectSeatingRoomPayload, DrawSeatingRoomPayload } from "@lfd/backoffice-contracts";
import { z } from "zod";

import { idFilter } from "../../../platform/shared/http/query-filters.js";
import {
  blockSchema,
  doorSchema,
  partitionSchema,
  tableLayoutSchema,
} from "../../shared/http/layout-payloads.js";

const versionSchema = z.number().int().min(1);

const drawing = {
  name: z.string(),
  maxAttendance: z.number().nullable(),
  widthCm: z.number(),
  lengthCm: z.number(),
  doors: z.array(doorSchema),
  partitions: z.array(partitionSchema),
  blocks: z.array(blockSchema),
  tables: z.array(tableLayoutSchema),
};

export const drawRoomSchema = z.strictObject({
  place: z.strictObject({ type: z.string().min(1), id: z.string().min(1) }),
  ...drawing,
}) satisfies z.ZodType<DrawSeatingRoomPayload>;
export type DrawRoomBody = z.infer<typeof drawRoomSchema>;

export const correctRoomSchema = z.strictObject({
  version: versionSchema,
  ...drawing,
}) satisfies z.ZodType<CorrectSeatingRoomPayload>;
export type CorrectRoomBody = z.infer<typeof correctRoomSchema>;

export const roomTransitionSchema = z.strictObject({ version: versionSchema });
export type RoomTransitionBody = z.infer<typeof roomTransitionSchema>;

export const roomFiltersSchema = z.strictObject({ placeType: idFilter, placeId: idFilter });
export type RoomFilters = z.infer<typeof roomFiltersSchema>;
