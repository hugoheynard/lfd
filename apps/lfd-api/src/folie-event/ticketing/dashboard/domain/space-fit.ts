import type { FolieEventSpaceFit } from "@lfd/backoffice-contracts";

/**
 * **Les espaces attribués suffisent-ils aux billets vendus ?** On vend d'abord, on
 * attribue ensuite : rien ne se refuse ici, l'équipe est prévenue.
 *
 * @param spaces les espaces de l'événement ; absent : son lieu n'en a aucun.
 */
export function spaceFit(
  sold: number,
  spaces: readonly { readonly maxAttendance: number | null }[] | undefined,
): FolieEventSpaceFit {
  if (spaces === undefined) {
    return "unknown";
  }
  if (spaces.length === 0) {
    return "unassigned";
  }
  const room = roomIn(spaces);
  return room === null ? "unknown" : sold <= room ? "fits" : "short";
}

/** `null` : une jauge n'est pas dite, la somme mentirait. */
export function roomIn(
  spaces: readonly { readonly maxAttendance: number | null }[],
): number | null {
  return spaces.reduce<number | null>(
    (sum, { maxAttendance }) =>
      sum === null || maxAttendance === null ? null : sum + maxAttendance,
    0,
  );
}
