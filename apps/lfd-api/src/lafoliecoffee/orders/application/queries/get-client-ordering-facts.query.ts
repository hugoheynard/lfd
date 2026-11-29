/**
 * **Ce que le serveur sait d'un client, pour la page « Qui commande »**
 * (`documentation/commandes/passation/plan-qui-commande-et-comment.md`, § 3.7) :
 * une société ou un particulier, désigné par son identifiant.
 */
export class GetClientOrderingFactsQuery {
  constructor(
    readonly client:
      | { readonly kind: "company"; readonly companyId: string }
      | { readonly kind: "particular"; readonly userId: string },
  ) {}
}
