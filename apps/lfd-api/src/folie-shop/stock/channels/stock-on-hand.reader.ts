/** Ce qu'est l'emplacement qui tient les pièces. */
export type StockHolderKind = "warehouse" | "shop" | "online" | "quarantine" | "transit";

/**
 * Le stock d'un SKU à un emplacement, tous lots et toutes adresses confondus.
 *
 * Un **kit virtuel** (`computed`) n'a ni physique ni réservé : `available` est
 * ce que ses composants permettent ici. Deux kits qui partagent un composant
 * s'en disputent les pièces : leurs disponibles ne s'additionnent pas.
 */
export interface StockOnHand {
  readonly sku: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly locationKind: StockHolderKind;
  /** Les pièces présentes. */
  readonly onHand: number;
  /** Les pièces promises par une réservation vivante et non échue. */
  readonly reserved: number;
  /** `onHand − reserved` ; pour un kit virtuel, le plus petit des composants. */
  readonly available: number;
  /** Vrai pour un kit virtuel : un disponible calculé, aucune pièce à ce SKU. */
  readonly computed: boolean;
}

/**
 * **Ce qu'on a, par lot de SKU** (`plan-stock.md`, § 5.3, § 5.4, § 11) :
 * physique, réservé et disponible, par emplacement, transit et quarantaine
 * compris. Une réservation échue ne compte déjà plus, même si le balayage ne
 * l'a pas encore relâchée : l'écriture la relâche avant de refuser. Un nombre
 * de requêtes fixe, quel que soit le lot ; aucune valeur.
 */
export abstract class StockOnHandReader {
  /** Un SKU sans pièce n'a pas d'entrée, un kit virtuel sans tous ses composants non plus ; les emplacements par nom. */
  abstract onHandOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>>;
}
