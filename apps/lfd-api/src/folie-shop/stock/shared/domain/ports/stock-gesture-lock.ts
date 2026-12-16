/**
 * Range l'un derrière l'autre deux gestes qui partent de la **même
 * proposition** (`plan-stock.md`, § 10.1, § 10.4) : le second la recalcule
 * après le premier, et voit ce qu'il a déjà créé. Sans lui, deux personnes
 * qui cliquent ensemble ouvrent deux fois le même brouillon.
 *
 * À prendre EN PREMIER dans la transaction, avant tout verrou de stock.
 */
export abstract class StockGestureLock {
  /** Attend le verrou ; il se libère à la fin de la transaction en cours. */
  abstract hold(gesture: string): Promise<void>;
}
