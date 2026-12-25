import { z } from "zod";

import { guestBuyerSchema } from "./shop-order.js";

/**
 * Contrat de fil de **l'ouverture de la boutique à la commande** : le schéma
 * du patch, et le reste par réexport depuis `order-opening.values.ts` (sans
 * zod, pour la boutique).
 */

/**
 * Un premier jour commandable : une chaîne, ou `null` pour le retirer. La forme
 * seulement — que ce soit un jour du calendrier, c'est le domaine qui le juge.
 */
const firstServiceDayField = z.string().trim().min(1).nullable().optional();

/**
 * L'opération montrée seule aux particuliers : sa clé, ou `null` pour tout le
 * catalogue. Que l'opération existe et leur soit montrable, c'est le domaine
 * qui le juge.
 */
const b2cOperationKeyField = z.string().trim().min(1).nullable().optional();

/** Un patch : seuls les champs présents changent, et il en faut au moins un. */
export const orderOpeningPatchSchema = z
  .object({
    ordersOpenToB2b: z.boolean().optional(),
    ordersOpenToB2c: z.boolean().optional(),
    firstServiceDayB2b: firstServiceDayField,
    firstServiceDayB2c: firstServiceDayField,
    b2cOperationKey: b2cOperationKeyField,
  })
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), {
    message:
      "au moins un réglage à poser : ordersOpenToB2b, ordersOpenToB2c, firstServiceDayB2b, firstServiceDayB2c ou b2cOperationKey",
  });
export type OrderOpeningPatch = z.infer<typeof orderOpeningPatchSchema>;

/**
 * `POST /order-admission/guest` : l'adresse que l'invité a saisie, sous la
 * même forme que celle de sa commande — la question ne doit pas accepter une
 * adresse que la passation refuserait.
 */
export const guestOrderAdmissionPayloadSchema = z.object({
  email: guestBuyerSchema.shape.email,
});
export type GuestOrderAdmissionPayload = z.infer<typeof guestOrderAdmissionPayloadSchema>;
