/** Un conteneur devenu en retard et pas encore signalé pour cette date prévue. */
export interface LateShipment {
  readonly id: string;
  readonly reference: string;
  readonly carrier: string | null;
  readonly expectedArrivalOn: string;
}

/**
 * Les retards à signaler (`plan-stock.md`, § 4.4) : un avis par conteneur et
 * par date prévue. « Déjà signalé » est une ligne unique en base, jamais un
 * état du conteneur.
 */
export abstract class LateShipments {
  /** Les conteneurs en chemin dont l'arrivée prévue précède `today`, pas encore signalés. */
  abstract unnoticed(today: string, limit: number): Promise<readonly LateShipment[]>;

  /** @returns `false` si ce retard était déjà signalé : le conflit d'insertion tranche. */
  abstract markNoticed(shipment: LateShipment, at: Date): Promise<boolean>;
}
