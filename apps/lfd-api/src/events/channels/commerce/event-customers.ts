/** Une personne au nom de qui commander pour ce client. */
export interface EventCustomerBuyer {
  readonly userId: string;
  /** Nom d'usage, ou l'e-mail quand elle n'en a pas encore. */
  readonly name: string;
}

/**
 * Un client que l'équipe peut choisir — actif, ouvert au comptoir ou **en
 * attente** : un nouveau client s'ouvre depuis l'événement, avant validation —,
 * et ce que son **payeur** permet.
 */
export interface EventCustomer {
  /** L'enseigne, à défaut la raison sociale. */
  readonly name: string;
  /**
   * Le compte n'est pas encore validé. Admis pour le client d'un événement, refusé
   * pour le compte maison d'un atelier, qui doit pouvoir commander.
   */
  readonly isPending: boolean;
  /** Les membres non désactivés : un détenteur sans e-mail n'est encore qu'invité. */
  readonly buyers: readonly EventCustomerBuyer[];
  /** Le payeur règle au compte : crédit accordé, prélèvement non bloqué. Jamais pour un client en attente. */
  readonly settlesOnAccount: boolean;
  /** Le payeur est un organisme public : jamais de lien de paiement. */
  readonly payerIsPublic: boolean;
  /** Le payeur est un de nos comptes maison : rien ne se facture. */
  readonly payerIsInHouse: boolean;
}

/**
 * **Ce que les événements demandent des clients** — déclaré ici, implémenté
 * par le commerce (`account`). Le payeur n'est pas toujours le client : un site
 * rattaché se juge sur la société qui paie pour lui, et c'est le commerce qui
 * le sait.
 */
export abstract class EventCustomers {
  /** `null` : client inconnu, supprimé, suspendu ou fermé — un seul refus pour tous. */
  abstract find(companyId: string): Promise<EventCustomer | null>;
}
