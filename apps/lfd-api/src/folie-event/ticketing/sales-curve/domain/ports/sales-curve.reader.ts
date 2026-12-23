/** Les places prises d'un tarif, un jour de Paris. */
export interface DailySales {
  readonly ticketTypeId: string;
  /** Le nom imprimé sur le dernier billet du tarif : un tarif archivé garde le sien. */
  readonly printedName: string;
  /** `YYYY-MM-DD`. */
  readonly day: string;
  readonly count: number;
}

/**
 * **Les places prises, jour par jour** : les billets payés et gratuits à leur
 * première émission. Un offert n'est pas une vente ; un réémis, un don et une
 * revente ne prennent pas de place de plus. Une annulation ne se retire pas : la
 * courbe dit un rythme, le bilan dit l'état.
 */
export abstract class SalesCurveReader {
  /** Par jour croissant. */
  abstract of(eventId: string, legalEntityId: string): Promise<readonly DailySales[]>;
}
