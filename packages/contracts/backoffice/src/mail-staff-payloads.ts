import { z } from "zod";

import { MAIL_SEND_SPACES } from "./mail-sends.js";

/**
 * Les corps des recherches et du geste de désinscription de l'équipe, dans
 * l'éditeur d'e-mails. L'adresse ne voyage jamais dans une URL : elle part
 * dans le corps. Sa règle (un @, 320 caractères) est celle du domaine, pas de
 * ce schéma.
 */

/** `POST /admin/mail/sends/searches` — les envois faits à une adresse. */
export const mailSearchPayloadSchema = z.strictObject({ address: z.string() });
export type MailSearchPayload = z.infer<typeof mailSearchPayloadSchema>;

/** `POST /admin/mail/preferences/searches` — les préférences d'une adresse. */
export const preferenceSearchPayloadSchema = z.strictObject({ address: z.string() });
export type PreferenceSearchPayload = z.infer<typeof preferenceSearchPayloadSchema>;

/**
 * `POST /admin/mail/preferences/unsubscriptions` — désinscrire, à la demande
 * d'un client, l'adresse qu'il a donnée, dans un espace.
 */
export const staffUnsubscribePayloadSchema = z.strictObject({
  space: z.enum(MAIL_SEND_SPACES),
  address: z.string(),
});
export type StaffUnsubscribePayload = z.infer<typeof staffUnsubscribePayloadSchema>;
