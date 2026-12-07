/** La tournée vivante qui porte une commande, ce qu'il faut pour nommer la sortie. */
export interface OrderLiveStop {
  readonly vehicleName: string;
  /** `AAAA-MM-JJ` — le jour de la tournée. */
  readonly serviceDay: string;
  readonly passage: number;
  /** La tournée est partie : l'arrêt se clôt (Arrêts ouverts, ou un constat), il ne se retire plus. */
  readonly departed: boolean;
  /**
   * Un constat rangerait la tournée lui-même (`ObservedOrderRoundDesk`) :
   * partie (l'arrêt se clôt) ou jamais partie d'un jour passé (l'arrêt est
   * retiré, ses bacs déchargés) — la règle du guichet, au jour de Paris de
   * l'horloge. Faux pour une tournée du jour ou à venir, laissée intacte.
   */
  readonly settledByObservation: boolean;
}

/**
 * **« Cette commande est-elle sur une tournée ? »** — publié par la
 * livraison pour le commerce : l'arrêt vivant (ni retiré ni clos) d'une
 * commande, et de quoi nommer sa tournée. Déclaré ET implémenté par la
 * livraison, de la forme de `OpenStopsReader`.
 *
 * Une LECTURE, sans le verrou de la tournée : l'aperçu de l'annulation
 * constatée y lit ce que le geste fera ; le geste lui-même passe par
 * `ObservedOrderRoundDesk`, qui verrouille la tournée et la range.
 */
export abstract class OrderLiveStopReader {
  /** L'arrêt vivant de la commande, tous jours confondus (I3 : un au plus), ou `null`. */
  abstract liveStopOf(orderId: string): Promise<OrderLiveStop | null>;
}
