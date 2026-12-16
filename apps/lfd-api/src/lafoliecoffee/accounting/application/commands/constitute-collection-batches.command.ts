import type { ConstitutionAuthor } from "../../domain/entities/collection-batch.js";

/**
 * Constitue les lots de prélèvement d'une entité pour le dernier cycle clos —
 * un lot par schéma qui a des lignes (plan `lot-de-prelevement-fige.md`). Par la comptabilité (le bouton), ou par l'automatisme une fois par
 * cycle (plan `prelevement-automatique.md`, PA3) : la MÊME commande,
 * seul l'auteur change.
 *
 * Rend les identifiants des lots créés — vide si la constitution n'a fait
 * qu'écarter des commandes.
 */
export class ConstituteCollectionBatchesCommand {
  constructor(
    readonly legalEntityId: string,
    /** Une fiche staff LOCALE (jamais un `sub`), ou `system`. */
    readonly author: ConstitutionAuthor,
    /**
     * La clé d'intention de l'écran (le bouton) : un second envoi rend les
     * mêmes lots. `null` pour l'automatisme, que son cycle tient déjà.
     */
    readonly intentKey: string | null = null,
    /**
     * La clôture que l'écran montre : la préparation prend toujours la dernière
     * atteinte, et refuse si ce n'est pas celle-là. `null` : la dernière, sans
     * vérifier (l'automatisme, la procédure complète).
     */
    readonly expectedClosesAt: Date | null = null,
  ) {}
}
