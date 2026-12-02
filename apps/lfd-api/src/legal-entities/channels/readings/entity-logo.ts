/**
 * **Où le logo de l'entité est rangé** — la clé de stockage, rien d'autre.
 *
 * Pour qui va chercher les octets (l'écran du logo, un document qui le
 * dessine). 🔴 Ce que ce port rend **ne repart jamais au client** : la clé
 * sert à lire le stockage, elle ne s'affiche pas et ne se reçoit pas.
 */
export abstract class EntityLogo {
  /**
   * La clé du logo, ou `null` — entité inconnue ou sans logo : les deux
   * appellent la même réponse côté lecture, pas de logo à servir.
   */
  abstract logoKeyOf(legalEntityId: string): Promise<string | null>;
}
