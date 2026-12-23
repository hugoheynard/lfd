import type { SeatingTableFurniture, SeatingTableLayout } from "@lfd/backoffice-contracts";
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
