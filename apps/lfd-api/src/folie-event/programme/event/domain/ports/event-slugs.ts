/** Les adresses de page déjà données, à quelque événement que ce soit. */
export abstract class EventSlugs {
  abstract takenAmong(slugs: readonly string[]): Promise<ReadonlySet<string>>;
}
