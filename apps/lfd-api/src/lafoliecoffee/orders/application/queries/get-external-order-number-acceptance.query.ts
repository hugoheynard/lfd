/**
 * **Cette société accepte-t-elle une référence de commande ?** — pour le
 * champ « Votre référence de commande » de la boutique, et pour la saisie
 * de l'équipe (commercial, comptoir), qui n'a pas forcément le droit de la
 * fiche client (`reference-de-commande-du-client.md`, § 2).
 * `companyId` : la société qui commanderait — la société du contexte en
 * boutique, celle que l'équipe saisit ; `null` : une personne sans société
 * active, qui ne voit jamais le champ.
 */
export class GetExternalOrderNumberAcceptanceQuery {
  constructor(readonly companyId: string | null) {}
}
