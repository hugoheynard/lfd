/** Une application proposée à la saisie : son identifiant et son nom du moment. */
export interface ProposedThirdPartyApp {
  readonly id: string;
  readonly name: string;
}

/**
 * **Ce que la liste des applications tierces sait répondre à la saisie** :
 * l'application choisie, et celle qui porte déjà un nom écrit en « Autre »
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 8.2).
 * Déclarée et implémentée ici ; la passation des commandes la lit, jamais la
 * table. Une archivée n'est plus proposée : les deux lectures l'ignorent.
 */
export abstract class ThirdPartyAppChoices {
  /** `null` : inconnue, ou archivée. */
  abstract proposed(id: string): Promise<ProposedThirdPartyApp | null>;

  /** L'application proposée qui porte ce nom, sans casse ni espaces ; `null` sinon. */
  abstract proposedNamed(name: string): Promise<ProposedThirdPartyApp | null>;
}
