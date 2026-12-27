/**
 * Le réglage « Ce client peut demander une facture à part » d'une société, lu
 * depuis sa fiche client (staff, `b2b_companies`).
 */
export class GetSeparateInvoiceChoiceQuery {
  constructor(readonly companyId: string) {}
}
