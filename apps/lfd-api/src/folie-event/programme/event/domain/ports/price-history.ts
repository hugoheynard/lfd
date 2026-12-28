/** D'où un prix a été changé : l'échelle d'un tarif, la liste des tarifs, ou l'événement récurrent. */
export type PriceChangeSource = "steps" | "ticket_types" | "recurring";

/** Un changement de prix tel que le journal l'a gardé, en mots. */
export interface PriceChangeFact {
  readonly id: string;
  readonly source: PriceChangeSource;
  readonly at: Date;
  /** Le nom de l'auteur au moment du geste ; `null` : le système. */
  readonly by: string | null;
  /** Ce qui a changé de prix, dans les mots du fait. */
  readonly subject: string;
  readonly from: readonly string[];
  readonly to: readonly string[];
}

export interface PriceHistorySearch {
  readonly eventId: string;
  /** L'événement récurrent dont la date vient ; `null` : aucun. */
  readonly recurringEventId: string | null;
  readonly limit: number;
}

/**
 * **Les faits de prix d'un événement**, lus au journal d'activité. Le programme
 * les a écrits et DÉCLARE cette lecture ; le journal est à un autre bloc, et
 * `appBootstrap` les relie. Le mur est à l'appelant : il a déjà trouvé
 * l'événement dans les sociétés de la personne.
 */
export abstract class PriceHistoryFacts {
  /** Du plus récent au plus ancien. */
  abstract of(search: PriceHistorySearch): Promise<readonly PriceChangeFact[]>;
}
