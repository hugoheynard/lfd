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

/** Un curseur : un entier positif ou nul, en décimal ; au-delà de 18 chiffres, il ne vient pas de nous. */
export const doorChangesQuerySchema = z.strictObject({
  since: z
    .string({ error: "curseur attendu : l'entier rendu par la séance ou les changements" })
    .regex(/^\d{1,18}$/u, "curseur attendu : l'entier rendu par la séance ou les changements")
    .transform((value) => BigInt(value)),
});
export type DoorChangesQuery = z.infer<typeof doorChangesQuerySchema>;

/** Au moins deux caractères : une lettre seule rendrait la moitié de la salle. */
export const doorSearchQuerySchema = z.strictObject({
  q: z
    .string({ error: "texte cherché attendu : un nom ou un code de billet" })
    .trim()
    .min(2, "au moins deux caractères : un nom ou un code de billet")
    .max(80, "au plus 80 caractères"),
});
export type DoorSearchQuery = z.infer<typeof doorSearchQuerySchema>;
