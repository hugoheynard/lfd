/** Une société, telle que la liste des paniers la nomme. */
export interface CartCompany {
  /** Nom d'usage — l'enseigne, à défaut la raison sociale. */
  readonly name: string;
  /** Référence humaine courte (`C-XXXXXX`). */
  readonly reference: string;
}

/** Ce que la liste des paniers sait de ceux qui les composent. */
export interface CartOwners {
  readonly companies: ReadonlyMap<string, CartCompany>;
  /** « Prénom Nom » ; une fiche sans nom saisi est absente. */
  readonly persons: ReadonlyMap<string, string>;
}

/**
 * **Qui compose ces paniers** — les sociétés et les personnes, nommées en une
 * lecture par lot pour toute la liste du staff.
 *
 * Un port à part (ISP) : seule la liste des paniers en cours le lit. Un
 * identifiant inconnu est absent des tables rendues, jamais nommé par défaut.
 */
export abstract class CartOwnersReader {
  abstract ownersOf(companyIds: readonly string[], userIds: readonly string[]): Promise<CartOwners>;
}
