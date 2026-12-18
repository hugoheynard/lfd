import { z } from "zod";

/** La forme seulement : le nom de la porte se juge au domaine. */
export const issueDoorAccessSchema = z.strictObject({
  label: z.string(),
});
export type IssueDoorAccessBody = z.infer<typeof issueDoorAccessSchema>;

/** Le code lu dans le QR d'ouverture. */
export const openDoorSchema = z.strictObject({
  code: z.string().min(1),
});
export type OpenDoorBody = z.infer<typeof openDoorSchema>;
