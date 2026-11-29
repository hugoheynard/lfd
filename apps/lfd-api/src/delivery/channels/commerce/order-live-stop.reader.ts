/** La tournée vivante qui porte une commande, ce qu'il faut pour nommer la sortie. */
export interface OrderLiveStop {
  readonly vehicleName: string;
  /** `AAAA-MM-JJ` — le jour de la tournée. */
  readonly serviceDay: string;
  readonly passage: number;
  /** La tournée est partie : l'arrêt se constate (Arrêts ouverts), il ne se retire plus. */
  readonly departed: boolean;
}

/**
 * **« Cette commande est-elle sur une tournée ? »** — publié par la
 * livraison pour l'annulation constatée du commerce
 * (`plan-pointage-avant-facture.md`, §§ 29–30) : un arrêt vivant (ni retiré
 * ni clos) refuse, et la sortie dépend de la tournée — la retirer de la
 * tournée au dépôt, ou constater l'arrêt d'une tournée partie. Déclaré ET
 * implémenté par la livraison, de la forme de `OpenStopsReader`.
 *
 * Une LECTURE sans le verrou de la tournée : un arrêt ajouté entre la lecture
 * et la validation de l'annulation fait refuser « Partir »
 * (`DepartureOrderCancelledError`), qui a sa sortie.
 */
export abstract class OrderLiveStopReader {
  /** L'arrêt vivant de la commande, tous jours confondus (I3 : un au plus), ou `null`. */
  abstract liveStopOf(orderId: string): Promise<OrderLiveStop | null>;
}
