/** D'où viendra la commande : un panier récurrent, ou le planificateur des pros. */
export type ExpectedOrderSource = "basket" | "planner";

/**
 * Où en est la commande attendue :
 *
 * - `expected` : elle se passera d'elle-même ;
 * - `incomplete` : le client n'a pas choisi son mode et son heure, elle ne se
 *   passera pas en l'état (planificateur seulement) ;
 * - `refused` : la passation l'a refusée ;
 * - `missed` : son heure limite est passée sans commande.
 */
export type ExpectedOrderState = "expected" | "incomplete" | "refused" | "missed";

/** Une commande qu'une société attend pour un jour, et qui n'existe pas encore. */
export interface ExpectedOrder {
  readonly companyId: string;
  readonly source: ExpectedOrderSource;
  readonly state: ExpectedOrderState;
  /** La phrase du refus, pour l'équipe ; `null` sans refus. */
  readonly reason: string | null;
}

/**
 * **« Quelles sociétés attendent une commande pour ce jour, sans l'avoir ? »**
 * — la lecture que le bloc publie pour les relances, déclarée et implémentée
 * par lui.
 *
 * Un panier en pause ou arrêté n'annonce rien ; une échéance sautée non plus :
 * le client a dit qu'il ne voulait rien ce jour-là. Une société peut avoir
 * plusieurs réponses.
 */
export abstract class ExpectedOrders {
  /** @param day le jour servi, `AAAA-MM-JJ`. */
  abstract forDay(day: string): Promise<readonly ExpectedOrder[]>;
}
