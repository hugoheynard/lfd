/**
 * « Reprendre en saisie » : ouvre le brouillon de saisie de la société d'une
 * commande planifiée manquée sans mode ni heure, pré-rempli de ses articles.
 *
 * `staffUserId` vient de la **porte**, jamais du corps : c'est l'auteur du
 * brouillon.
 */
export class DraftUnroutedPlannedColumnCommand {
  constructor(
    readonly columnId: string,
    readonly staffUserId: string,
  ) {}
}
