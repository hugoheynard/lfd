import { z } from "zod";

/**
 * Les corps des gestes de compte vivent dans `@lfd/contracts`
 * (`account-payloads.ts`) : les écrans les envoient, l'API les valide. Ne reste
 * ici que ce qu'aucun écran n'envoie en corps.
 */

/**
 * Le paramètre de `GET /admin/companies` : `archived=only` ne rend que les
 * comptes supprimés ; absent, ils sont écartés. Toute autre valeur est refusée
 * (400) plutôt que lue comme l'absence : un filtre mal écrit montrerait la
 * mauvaise liste sans le dire.
 */
export const adminCompaniesListQuery = z.object({
  archived: z.literal("only").optional(),
});
export type AdminCompaniesListQueryParams = z.infer<typeof adminCompaniesListQuery>;
