import type {
  ArchiveSeatingRoomPayload,
  CorrectSeatingSetupPayload,
  DrawSeatingSetupPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import { tableLayoutSchema } from "../../shared/http/layout-payloads.js";

const versionSchema = z.number().int().min(1);

const drawing = { name: z.string(), tables: z.array(tableLayoutSchema) };

export const drawSetupSchema = z.strictObject(drawing) satisfies z.ZodType<DrawSeatingSetupPayload>;
export type DrawSetupBody = z.infer<typeof drawSetupSchema>;

export const correctSetupSchema = z.strictObject({
  version: versionSchema,
  ...drawing,
}) satisfies z.ZodType<CorrectSeatingSetupPayload>;
export type CorrectSetupBody = z.infer<typeof correctSetupSchema>;

export const setupTransitionSchema = z.strictObject({
  version: versionSchema,
}) satisfies z.ZodType<ArchiveSeatingRoomPayload>;
export type SetupTransitionBody = z.infer<typeof setupTransitionSchema>;
