/**
 * Le récapitulatif de commandes choisies d'une société et de ses sites
 * (`documentation/commandes/boutique/le-recapitulatif-des-commandes.md`) —
 * une LECTURE. `actorUserId` accompagne `companyId` : elle est murée.
 */
export class SummarizeCompanyOrdersQuery {
  constructor(
    readonly actorUserId: string,
    readonly companyId: string,
    readonly orderIds: readonly string[],
  ) {}
}
