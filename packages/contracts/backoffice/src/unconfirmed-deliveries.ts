/**
 * **Les bons à constater** (plan
 * `documentation/comptabilite/facturation/plan-zero-faille.md`, lot ZL) :
 * les bons pro, au compte ou payés par carte, et les commandes de particuliers
 * payées en ligne, dont le jour de service est aujourd'hui ou passé, et dont aucune remise
 * n'a été attestée. Ils ne sont dans aucune facture, ni dans les ventes, tant qu'on ne l'a pas
 * fait — cette liste est ce qui empêche qu'ils y manquent en silence.
 * Types seulement : aucune valeur, rien n'entre dans le paquet exécuté.
 * Montants en centimes, HT.
 */

/** Un bon livrable, sans date de livraison, dont le jour est passé. */
export interface UnconfirmedDeliveryView {
  readonly orderId: string;
  readonly orderNumber: string;
  /** `null` : la commande d'un particulier, qui n'a pas de société. */
  readonly companyId: string | null;
  /**
   * La raison sociale de la société qui a commandé (le site, pour un
   * sous-compte), ou le nom du particulier (son e-mail s'il n'en a pas donné).
   */
  readonly companyName: string;
  /** L'enseigne, le nom commercial ; `""` quand la société n'en a pas. */
  readonly companyTradeName: string;
  /**
   * Le compte principal d'un sous-compte, sous le nom où il se reconnaît
   * (l'enseigne, sinon la raison sociale) ; `null` : pas un sous-compte.
   * Facultatif : un serveur plus ancien ne le sert pas.
   */
  readonly parentCompanyName?: string | null;
  /** `AAAA-MM-JJ` — le jour de retrait ou de livraison demandé. */
  readonly serviceDay: string;
  readonly fulfillmentMethod: "pickup" | "delivery";
  /**
   * La commande a eu au moins un arrêt de tournée, quel qu'il soit. Une
   * livraison qui en a eu un se rattrape par l'arrêt de sa tournée ; une
   * livraison qui n'en a jamais eu (aucune tournée faite) s'enregistre depuis
   * sa ligne, comme un retrait. Toujours `false` pour un retrait.
   */
  readonly everOnRound: boolean;
  /**
   * ISO — un rattrapage proposé attend sa validation sur la commande (une
   * annulation constatée) ; `null` : aucun. La ligne le dit et n'offre pas
   * d'en proposer un second.
   */
  readonly proposalPendingSince: string | null;
  /**
   * Le total COMMANDÉ, **HT** — la règle du bon imprimé (`orderPretaxCents`) :
   * rien n'est encore facturable.
   */
  readonly totalHtCents: number;
  /**
   * Remise en partie (un départ incomplet), pas encore soldée : « en attente
   * du reste » (plan E6c2, § 4.3). `false` : rien n'est remis.
   */
  readonly awaitingRemainder: boolean;
  /**
   * `AAAA-MM-JJ` — le jour prévu du prochain reste à remettre (plan E7
   * reliquat, choix 18) : « reste prévu le … », pour qu'on ne relance pas un
   * client qui attend. `null` : aucun reste prévu.
   */
  readonly remainderPlannedOn: string | null;
}

/** `GET admin/accounting/unconfirmed-deliveries` — du jour le plus ancien au plus récent. */
export interface UnconfirmedDeliveriesView {
  /**
   * `AAAA-MM-JJ` — demain à Paris : les bons d'un jour ANTÉRIEUR sont listés,
   * ceux du jour compris.
   */
  readonly before: string;
  readonly orders: readonly UnconfirmedDeliveryView[];
}
