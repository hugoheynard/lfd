import type { SeatingTableLayout } from "@lfd/backoffice-contracts";
import { z } from "zod";

/** La forme seulement : les bornes sont au domaine, dans ses mots. */
export const tableLayoutSchema = z.strictObject({
  number: z.number(),
  shape: z.enum(["round", "rectangle"]),
  xCm: z.number(),
  yCm: z.number(),
  widthCm: z.number(),
  lengthCm: z.number(),
  rotationDeg: z.number(),
  seats: z.number(),
}) satisfies z.ZodType<SeatingTableLayout>;
export type TableLayoutBody = z.infer<typeof tableLayoutSchema>;
