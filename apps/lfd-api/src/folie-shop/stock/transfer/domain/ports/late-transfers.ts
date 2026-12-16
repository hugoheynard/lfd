/** Un transfert en route dont le jour prévu est passé, pas encore signalé pour ce jour. */
export interface LateTransfer {
  readonly id: string;
  readonly reference: string;
  readonly originName: string;
  readonly destinationName: string;
  readonly expectedArrivalOn: string;
}

/**
 * Les transferts en retard à signaler (`plan-stock.md`, § 10.2) : un avis par
 * transfert et par date prévue. « Déjà signalé » est une ligne unique en
 * base, jamais un état du transfert.
 */
export abstract class LateTransfers {
  /** Les transferts expédiés, attendus avant `today`, pas encore signalés. */
  abstract unnoticed(today: string, limit: number): Promise<readonly LateTransfer[]>;

  /** @returns `false` si ce retard était déjà signalé : le conflit d'insertion tranche. */
  abstract markNoticed(transfer: LateTransfer, at: Date): Promise<boolean>;
}
