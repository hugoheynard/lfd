/**
 * **« Quand ferme ce jour ? »** — déclaré par le planificateur, implémenté par
 * le commerce avec la règle générale que la boutique oppose à un panier,
 * sans dérogation ni rattrapage (décidé par Hugo le 2026-12-06).
 *
 * Le planificateur la lit pour une colonne dont le mode et l'heure ne sont pas
 * choisis : elle se gèle à cette fermeture, et devient manquée si rien n'est
 * choisi d'ici là. La règle générale ne dépend ni de la société ni de
 * l'article : la question ne porte que des jours.
 *
 * Une question pour tous les jours demandés. Ne dépense rien, n'écrit rien.
 */
export abstract class PlannedDayClosures {
  /**
   * Par jour servi (`AAAA-MM-JJ`), l'instant de la fermeture générale ;
   * `null` : aucune règle, ou une heure qui n'existe pas ce jour-là.
   */
  abstract closuresOf(days: readonly string[]): Promise<ReadonlyMap<string, Date | null>>;
}
