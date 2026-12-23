import type {
  SeatingBlock,
  SeatingBlockArm,
  SeatingDoor,
  SeatingOutlineNode,
  SeatingPartition,
  SeatingTableFurniture,
  SeatingTableLayout,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

/** La forme seulement : les bornes sont au domaine, dans ses mots. */
export const tableFurniture = {
  shape: z.enum(["round", "rectangle"]),
  widthCm: z.number(),
  lengthCm: z.number(),
  seats: z.number(),
  arrangement: z.enum(["around", "facing"]),
} satisfies Record<keyof SeatingTableFurniture, z.ZodType>;

export const tableLayoutSchema = z.strictObject({
  number: z.number(),
  xCm: z.number(),
  yCm: z.number(),
  rotationDeg: z.number(),
  ...tableFurniture,
  sections: z.array(z.array(z.number())),
  closedSeats: z.array(z.number()),
  modelId: z.string().min(1).nullable(),
}) satisfies z.ZodType<SeatingTableLayout>;
export type TableLayoutBody = z.infer<typeof tableLayoutSchema>;

export const doorSchema = z.strictObject({
  name: z.string(),
  wall: z.union([z.enum(["top", "right", "bottom", "left"]), z.number()]),
  atCm: z.number(),
  widthCm: z.number(),
  flipped: z.boolean(),
  emergency: z.boolean(),
}) satisfies z.ZodType<SeatingDoor>;

export const partitionSchema = z.strictObject({
  number: z.number(),
  startXCm: z.number(),
  startYCm: z.number(),
  endXCm: z.number(),
  endYCm: z.number(),
}) satisfies z.ZodType<SeatingPartition>;

const armSchema = z.strictObject({
  lengthCm: z.number(),
  angleDeg: z.number(),
  radiusCm: z.number(),
}) satisfies z.ZodType<SeatingBlockArm>;

const outlineNodeSchema = z.strictObject({
  xCm: z.number(),
  yCm: z.number(),
  inXCm: z.number(),
  inYCm: z.number(),
  outXCm: z.number(),
  outYCm: z.number(),
}) satisfies z.ZodType<SeatingOutlineNode>;

export const blockSchema = z.strictObject({
  number: z.number(),
  kind: z.enum(["bar", "furniture", "zone", "closed"]),
  name: z.string(),
  xCm: z.number(),
  yCm: z.number(),
  widthCm: z.number(),
  lengthCm: z.number(),
  rotationDeg: z.number(),
  leftArm: armSchema.nullable(),
  rightArm: armSchema.nullable(),
  texture: z.enum(["plain", "dots", "stripes", "hatching", "grid"]),
  outline: z.array(outlineNodeSchema),
}) satisfies z.ZodType<SeatingBlock>;
