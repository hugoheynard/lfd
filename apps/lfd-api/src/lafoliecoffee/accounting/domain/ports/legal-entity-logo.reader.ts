/**
 * Port de lecture de la **clé de stockage du logo** — rien d'autre.
 *
 * Deux lectures de l'application en ont besoin — dessiner le logo sur un
 * mandat ou une facture — et aucune n'a le droit d'écrire. La société publie
 * la même lecture dans son canal (`EntityLogo`).
 *
 * 🔴 Ce que ce port rend **ne repart jamais au client**. La clé sert à aller
 * chercher des octets, elle ne s'affiche pas et ne se reçoit pas.
 */
export abstract class LegalEntityLogoReader {
  /**
   * La clé du logo de cette entité.
   *
   * `null` couvre **deux** cas — entité inconnue, ou entité sans logo — et c'est
   * volontaire : les deux appellent la même réponse côté lecture (pas de logo à
   * servir), et les distinguer obligerait chaque appelant à écrire une branche
   * qui ne changerait rien pour l'utilisateur.
   */
  abstract logoKeyOf(legalEntityId: string): Promise<string | null>;
}
