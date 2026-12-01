/**
 * Le réglage « ce client donne un numéro de commande » d'une société et de
 * ses sites, lu depuis sa fiche client (staff, `b2b_companies`).
 */
export class GetExternalOrderNumberScopeQuery {
  constructor(readonly companyId: string) {}
}
