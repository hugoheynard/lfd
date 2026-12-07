/**
 * Ce que le constat dit d'une commande : annulée (« Constater l'annulation »)
 * ou reçue (« Enregistrer le retrait » après coup).
 */
export type OrderObservation = "cancelled" | "received";

/** Le constat, tel que la comptabilité le présente à la livraison. */
export interface ObservedOrder {
  readonly orderId: string;
  readonly observation: OrderObservation;
  /** Le membre de l'équipe qui constate — l'auteur au journal. */
  readonly staffUserId: string;
}

/**
 * Ce que la livraison a fait de la tournée de la commande :
 *
 * - `none` — aucune tournée vivante ne la porte ;
 * - `stop_closed` — tournée partie : l'arrêt est clos sur l'issue du constat ;
 * - `stop_removed` — tournée d'un jour passé, jamais partie : l'arrêt est
 *   retiré, ses bacs déchargés (`unloadedBins` : combien l'étaient) ;
 * - `left_on_round` — tournée du jour ou à venir, pas partie : rien n'est
 *   touché, la répartition est prévenue par la cloche après la validation.
 */
export type ObservedOrderRoundOutcome =
  | { readonly kind: "none" }
  | { readonly kind: "stop_closed"; readonly vehicleName: string; readonly serviceDay: string }
  | {
      readonly kind: "stop_removed";
      readonly vehicleName: string;
      readonly serviceDay: string;
      readonly unloadedBins: number;
    }
  | { readonly kind: "left_on_round"; readonly vehicleName: string; readonly serviceDay: string };

/**
 * **Le constat prévient la livraison** — le guichet que la livraison publie
 * pour les constats de la comptabilité (« Constater l'annulation »,
 * « Enregistrer le retrait »). Le constat dit ce qui s'est passé : il n'attend
 * pas qu'une tournée soit rangée, et la livraison, qui possède les tournées,
 * en tire elle-même les conséquences.
 *
 * 🔴 **Dans la transaction de l'appelant**, comme `BinDesk` et
 * `HandoverAdjustmentDesk` : le constat, l'arrêt, les bacs et le journal
 * partent ensemble, ou aucun. Le commerce l'appelle sous le verrou de la
 * commande, AVANT le colisage : un arrêt clos ou retiré libère ses bacs, et le
 * colisage relit alors des bacs à portée de main.
 *
 * Seuls les constats l'appellent. Une annulation ordinaire (client, équipe,
 * balayage, expiration, abandon) laisse la commande signalée sur sa tournée,
 * que la répartition retire à la main.
 *
 * Déclaré ET implémenté par la livraison ; `lafoliecoffee → delivery` passe
 * par ce dossier seulement.
 */
export abstract class ObservedOrderRoundDesk {
  /**
   * Range la tournée vivante de la commande selon le constat, sous le verrou
   * de la tournée.
   *
   * @throws les refus de la clôture d'un arrêt après coup, et
   *   `DeliveryRoundStaleError` si une composition concurrente a écrit entre-temps.
   */
  abstract observe(observed: ObservedOrder): Promise<ObservedOrderRoundOutcome>;
}
