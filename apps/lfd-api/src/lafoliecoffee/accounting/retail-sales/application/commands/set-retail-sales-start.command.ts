/** Pose, change ou retire (`null`) la date de départ des ventes d'une société. */
export class SetRetailSalesStartCommand {
  constructor(
    readonly legalEntityId: string,
    /** `AAAA-MM-JJ`. */
    readonly startsOn: string | null,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
