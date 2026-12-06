import { MAIL_PREFERENCE_STATUSES, MAIL_SEND_SPACES } from "@lfd/backoffice-contracts";
import { z } from "zod";

/** La page par défaut, et la plus grande admise — celles du suivi des envois. */
export const MAIL_PREFERENCE_PAGE_SIZE = 50;
export const MAIL_PREFERENCE_PAGE_MAX = 100;

/**
 * La FORME des critères de `GET /admin/mail/preferences`. Aucune adresse
 * n'y est admise : une adresse ne voyage jamais dans une URL.
 */
export const mailPreferencesQuerySchema = z.strictObject({
  space: z.enum(MAIL_SEND_SPACES).optional(),
  status: z.enum(MAIL_PREFERENCE_STATUSES).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAIL_PREFERENCE_PAGE_MAX)
    .default(MAIL_PREFERENCE_PAGE_SIZE),
});

export type MailPreferencesQueryParams = z.infer<typeof mailPreferencesQuerySchema>;
