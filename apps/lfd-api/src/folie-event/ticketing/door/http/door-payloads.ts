import type { IssueFolieEventDoorAccessPayload } from "@lfd/backoffice-contracts";
import { z } from "zod";

/** La forme seulement : le nom de la porte se juge au domaine. */
export const issueDoorAccessSchema = z.strictObject({
  label: z.string(),
}) satisfies z.ZodType<IssueFolieEventDoorAccessPayload>;
export type IssueDoorAccessBody = z.infer<typeof issueDoorAccessSchema>;

/** Le code lu dans le QR d'ouverture. */
export const openDoorSchema = z.strictObject({
  code: z.string().min(1),
});
export type OpenDoorBody = z.infer<typeof openDoorSchema>;

/** Un curseur : un entier positif ou nul, en décimal ; au-delà de 18 chiffres, il ne vient pas de nous. */
const doorCursor = z
  .string({ error: "curseur attendu : l'entier rendu par la séance ou les changements" })
  .regex(/^\d{1,18}$/u, "curseur attendu : l'entier rendu par la séance ou les changements")
  .transform((value) => BigInt(value));

export const doorChangesQuerySchema = z.strictObject({ since: doorCursor });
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

/** Un lot de passages, au plus (`plan-e3.md`, § 7.2). */
export const MAX_DOOR_PASSAGES = 500;

/** L'identifiant que le téléphone donne à un passage ; un lot rejoué le redit. */
const clientId = z
  .string({ error: "identifiant de passage attendu" })
  .regex(/^[A-Za-z0-9_-]{1,64}$/u, "identifiant de passage : 1 à 64 lettres, chiffres, - ou _");

/** L'heure dite par le téléphone : gardée telle quelle, jamais jugée ici. */
const deviceAt = z.iso
  .datetime({ offset: true, error: "heure du passage attendue, ISO 8601" })
  .transform((value) => new Date(value));

const ticketEntry = z.union([
  z.strictObject({
    clientId,
    deviceAt,
    kind: z.literal("ticket_entry"),
    qr: z.string().min(1).max(512),
  }),
  z.strictObject({
    clientId,
    deviceAt,
    kind: z.literal("ticket_entry"),
    ticketId: z.string().min(1).max(64),
  }),
]);

const otherPassage = z.strictObject({ clientId, deviceAt, kind: z.enum(["walk_in", "exit"]) });

/** La forme seulement : le classement se décide au domaine. */
export const doorPassagesSchema = z.strictObject({
  since: doorCursor,
  passages: z
    .array(z.union([ticketEntry, otherPassage]))
    .max(MAX_DOOR_PASSAGES, `au plus ${String(MAX_DOOR_PASSAGES)} passages par envoi`),
});
export type DoorPassagesBody = z.infer<typeof doorPassagesSchema>;

const FLAGGED_PAGE = 50;
const FLAGGED_PAGE_MAX = 200;

/** Une page bornée des passages signalés du compteur. */
export const doorCounterQuerySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(FLAGGED_PAGE_MAX).default(FLAGGED_PAGE),
});
export type DoorCounterQuery = z.infer<typeof doorCounterQuerySchema>;
