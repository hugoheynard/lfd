/** Les adresses déjà données, anciennes comprises et toutes sociétés confondues. */
export abstract class EventSlugs {
  /** Ne dit que « prise ou libre » : qui la tient ne regarde pas l'appelant. */
  abstract isTaken(slug: string): Promise<boolean>;
}
