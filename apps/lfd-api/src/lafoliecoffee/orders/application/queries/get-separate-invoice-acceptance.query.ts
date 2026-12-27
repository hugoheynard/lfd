/**
 * **Une commande de cette société peut-elle demander sa propre facture ?** —
 * pour la case « Facturer cette commande à part » du panier. `companyId` : la
 * société du contexte de la requête ; `null` : une personne sans société
 * active, qui ne voit jamais la case.
 */
export class GetSeparateInvoiceAcceptanceQuery {
  constructor(readonly companyId: string | null) {}
}
