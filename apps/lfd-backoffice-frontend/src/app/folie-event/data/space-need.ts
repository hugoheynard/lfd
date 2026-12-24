import type { FolieEventSpaceOptionView } from '@lfd/backoffice-contracts';

/** Ce que tiennent ces espaces ensemble ; `null` : une jauge n'est pas dite. */
export function roomIn(spaces: readonly FolieEventSpaceOptionView[]): number | null {
  return spaces.reduce<number | null>(
    (sum, { maxAttendance }) =>
      sum === null || maxAttendance === null ? null : sum + maxAttendance,
    0,
  );
}

/**
 * **Les espaces qui tiennent ces billets, au plus juste** : on garde ceux déjà cochés, et on
 * complète avec le moins de places en trop. Ni archivé, ni pris à la même heure, ni sans jauge.
 * `null` : le lieu entier n'y suffit pas, ou une jauge cochée manque.
 */
export function spacesFor(
  sold: number,
  selected: ReadonlySet<string>,
  spaces: readonly FolieEventSpaceOptionView[],
): readonly FolieEventSpaceOptionView[] | null {
  const kept = spaces.filter(({ id }) => selected.has(id));
  const room = roomIn(kept);
  if (room === null) {
    return null;
  }
  const missing = sold - room;
  if (missing <= 0) {
    return kept;
  }
  // Pour chaque total de places, le plus petit groupe qui y arrive ; au-delà du besoin, on s'arrête.
  let groups = new Map<number, readonly FolieEventSpaceOptionView[]>([[0, []]]);
  for (const space of spaces) {
    const { maxAttendance } = space;
    if (selected.has(space.id) || space.archived || space.busy || maxAttendance === null) {
      continue;
    }
    const next = new Map(groups);
    for (const [total, group] of groups) {
      const known = next.get(total + maxAttendance);
      if (total < missing && (known === undefined || known.length > group.length + 1)) {
        next.set(total + maxAttendance, [...group, space]);
      }
    }
    groups = next;
  }
  const enough = [...groups.keys()].filter((total) => total >= missing);
  const added = groups.get(Math.min(...enough));
  return added === undefined ? null : [...kept, ...added];
}

/** « La Fruitière et La Petite Cuisine ». */
export function namesOf(spaces: readonly { readonly name: string }[]): string {
  return new Intl.ListFormat('fr', { type: 'conjunction' }).format(spaces.map(({ name }) => name));
}
