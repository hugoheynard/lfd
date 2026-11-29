/** Ce que le nom du payeur lit d'une commande : le payeur copié, la société, la personne. */
export interface OrderPayerNameRow {
  readonly billedCompany: { readonly raisonSociale: string } | null;
  readonly company: { readonly raisonSociale: string } | null;
  readonly placedBy: { readonly firstName: string; readonly lastName: string };
}

/**
 * Le nom de qui paie la commande. La société payeuse est le payeur copié à la
 * passation, sinon la société qui commande — la règle de l'argent,
 * `COALESCE(billed_company_id, company_id)` ; elle se nomme par sa raison
 * sociale, celle des factures. Sans société, le particulier se nomme
 * « Prénom Nom ».
 *
 * `null` quand rien n'est lisible : une société payeuse sans raison sociale
 * n'est pas nommée par la personne qui a commandé, qui n'est pas le payeur.
 */
export function payerNameOf(row: OrderPayerNameRow): string | null {
  const payer = row.billedCompany ?? row.company;
  if (payer !== null) {
    const legalName = payer.raisonSociale.trim();
    return legalName === "" ? null : legalName;
  }
  const fullName = `${row.placedBy.firstName.trim()} ${row.placedBy.lastName.trim()}`.trim();
  return fullName === "" ? null : fullName;
}
