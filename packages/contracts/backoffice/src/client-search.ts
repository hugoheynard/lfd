import { z } from "zod";

/**
 * La recherche des clients professionnels depuis l'en-tête du back-office : des
 * sociétés, et les personnes qui y sont rattachées.
 */

/** En deçà, tout le monde répond ; au-delà, ce n'est plus une recherche. */
const CLIENT_SEARCH_MIN_LENGTH = 2;
const CLIENT_SEARCH_MAX_LENGTH = 100;

/** Une enseigne, une raison sociale, une référence, un SIRET, un nom, un e-mail ou un téléphone. */
export const clientSearchQuerySchema = z.strictObject({
  q: z
    .string()
    .trim()
    .min(CLIENT_SEARCH_MIN_LENGTH, "au moins 2 caractères")
    .max(CLIENT_SEARCH_MAX_LENGTH, "100 caractères au plus"),
});
export type ClientSearchQuery = z.infer<typeof clientSearchQuerySchema>;

/** Une société trouvée. */
export interface ClientSearchCompany {
  readonly companyId: string;
  /** L'enseigne, à défaut la raison sociale. */
  readonly name: string;
  /** La référence dictée au téléphone (`C-XXXXXX`). */
  readonly reference: string;
}

/** Une personne trouvée, et la société dont elle est l'interlocutrice. */
export interface ClientSearchContact {
  readonly companyId: string;
  readonly companyName: string;
  /** Prénom et nom ; vide si la fiche n'en porte pas. */
  readonly name: string;
  readonly email: string;
}

export interface ClientSearchView {
  readonly companies: readonly ClientSearchCompany[];
  readonly contacts: readonly ClientSearchContact[];
}
