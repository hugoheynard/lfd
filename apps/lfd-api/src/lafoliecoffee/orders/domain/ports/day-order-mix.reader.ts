/** Une commande d'un jour de service, réduite à ce qui la range dans le tableau. */
export interface DayOrderMixEntry {
  readonly method: "pickup" | "delivery";
  /** Le site figé, `null` pour une livraison ou un snapshot sans site. */
  readonly siteId: string | null;
  /** Le nom du point figé, `null` pour une livraison ou un snapshot illisible. */
  readonly pickupLabel: string | null;
  /** `null` : commande d'avant la colonne `clientele`. */
  readonly clientele: "pro" | "public" | null;
}

/**
 * **Les commandes qu'un jour de service fabriquera**, une entrée par commande.
 * L'adaptateur applique la règle du plan du fournil : le compte est celui du
 * prévisionnel, pas une seconde définition de « commandé pour ce jour ».
 */
export abstract class DayOrderMixReader {
  abstract entriesFor(day: string): Promise<readonly DayOrderMixEntry[]>;
}
