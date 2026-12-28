/** Ce qu'un enregistrement de liste a changé, en mots, pour le journal. */
export interface LineChanges {
  readonly added: readonly string[];
  readonly changed: readonly string[];
  readonly archived: readonly string[];
}

/** Un envoi rejoué : les mêmes lignes dans le même ordre, les neuves ayant reçu leur identifiant. */
export function sayTheSame<T>(
  before: readonly T[],
  after: readonly T[],
  say: (line: T) => string,
): boolean {
  return (
    before.length === after.length && before.every((line, i) => say(line) === say(after[i] ?? line))
  );
}

/**
 * Compare deux listes par identifiant. `null` : elles disent la même chose,
 * dans le même ordre.
 */
export function lineChanges<T extends { readonly id: string }>(
  before: readonly T[],
  after: readonly T[],
  say: (line: T) => string,
): LineChanges | null {
  const old = new Map(before.map((line) => [line.id, say(line)]));
  const kept = new Set(after.map((line) => line.id));
  const changes: LineChanges = {
    added: after.filter((line) => !old.has(line.id)).map(say),
    changed: after.flatMap((line) => {
      const was = old.get(line.id);
      return was === undefined || was === say(line) ? [] : [`${was} → ${say(line)}`];
    }),
    archived: before.filter((line) => !kept.has(line.id)).map(say),
  };
  const sameOrder = before.map((line) => line.id).join() === after.map((line) => line.id).join();
  const quiet = changes.added.length + changes.changed.length + changes.archived.length === 0;
  return quiet && sameOrder ? null : changes;
}
