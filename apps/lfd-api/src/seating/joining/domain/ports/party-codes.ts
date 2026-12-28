/** Le tirage d'un code : l'aléa n'entre pas dans le domaine. L'unicité est tenue en base. */
export abstract class PartyCodes {
  abstract next(): string;
}
