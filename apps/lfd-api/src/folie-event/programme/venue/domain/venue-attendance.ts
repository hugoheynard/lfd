/** La jauge d'un espace en service ; `null` : pas encore dite. */
export interface SpaceAttendance {
  readonly maxAttendance: number | null;
}

/** Combien de personnes un lieu reçoit au plus, et d'où vient ce nombre. */
export interface VenueAttendance {
  readonly max: number;
  readonly spaceCount: number;
  /** Les espaces sans jauge : tant qu'il y en a, le nombre saisi reste en vigueur. */
  readonly spacesWithoutLimit: number;
}

/** La somme, si TOUS ces espaces ont une jauge ; `null` : aucun espace, ou il en manque une. */
function summed(spaces: readonly SpaceAttendance[]): number | null {
  const limits = spaces.flatMap(({ maxAttendance }) =>
    maxAttendance === null ? [] : [maxAttendance],
  );
  return spaces.length === 0 || limits.length < spaces.length
    ? null
    : limits.reduce((sum, limit) => sum + limit, 0);
}

/**
 * La somme des jauges de ses espaces (décidé par Hugo le 2026-12-23) — si TOUS en ont
 * une. Une somme à trou serait trop basse, et la porte s'en sert : le nombre saisi sur
 * le lieu vaut alors, comme pour un lieu sans espace.
 */
export function venueAttendanceOf(
  entered: number,
  spaces: readonly SpaceAttendance[],
): VenueAttendance {
  return {
    max: summed(spaces) ?? entered,
    spaceCount: spaces.length,
    spacesWithoutLimit: spaces.filter(({ maxAttendance }) => maxAttendance === null).length,
  };
}

/** Combien de personnes un événement reçoit au plus. */
export interface EventAttendance {
  readonly max: number;
  /** Le nombre vient de ses espaces ; sinon, de tout le lieu. */
  readonly fromSpaces: boolean;
}

/**
 * **La jauge exploitable d'un événement** (décidé par Hugo le 2026-12-23) : la somme des
 * espaces où il se tient. Aucun espace choisi, ou une jauge manquante : celle du lieu.
 */
export function eventAttendanceOf(
  venueMax: number,
  chosen: readonly SpaceAttendance[],
): EventAttendance {
  const sum = summed(chosen);
  return sum === null ? { max: venueMax, fromSpaces: false } : { max: sum, fromSpaces: true };
}
