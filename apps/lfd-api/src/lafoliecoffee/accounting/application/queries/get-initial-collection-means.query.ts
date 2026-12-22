/** Ce que lit celui qui accorde le paiement au compte, sous le droit sociétés. */
export class GetInitialCollectionMeansQuery {
  constructor(readonly companyId: string) {}
}
