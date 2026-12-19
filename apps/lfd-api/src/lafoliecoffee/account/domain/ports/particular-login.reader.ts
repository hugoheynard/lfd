/**
 * Port de **lecture** : la fiche a-t-elle un compte connectable ? Une fiche
 * notée au comptoir ou une fiche invitée de la boutique n'en a pas tant que
 * la personne n'a pas créé son compte en ligne.
 *
 * La saisie d'une fiche par l'équipe le lit pour figer le public des
 * promotions (`documentation/promotions/plan-fiche-comptoir-et-promotions.md`,
 * § 3) : une fiche avec compte est une inscrite, une fiche sans compte suit
 * le réglage. Déclaré et implémenté par `account`, qui possède `users` ; un
 * booléen en sort, l'identifiant de connexion jamais.
 */
export abstract class ParticularLoginReader {
  /** `false` aussi pour un identifiant inconnu : le mur de la fiche le refuse avant. */
  abstract hasLogin(userId: string): Promise<boolean>;
}
