/**
 * **Les places voisines autour d'une table.** Les places vont de 1 à `seats`,
 * en cercle : la dernière touche la première. Fonctions pures.
 */

/** Tous côte à côte ? Une seule place l'est toujours. */
export function areAdjacent(seats: number, chosen: ReadonlySet<number>): boolean {
  const starts = [...chosen].filter((seat) => !chosen.has(previous(seat, seats)));
  return starts.length <= 1;
}

/**
 * `count` places libres, voisines si la table le permet. Le plus petit
 * groupe de places qui suffit est pris d'abord, pour garder les grands aux
 * réservations nombreuses ; si aucun ne suffit, les plus grands groupes.
 *
 * Moins de places libres que demandé : toutes celles qui restent.
 */
export function pickSeats(
  seats: number,
  taken: ReadonlySet<number>,
  count: number,
): readonly number[] {
  const runs = freeRuns(seats, taken);
  const fitting = runs
    .filter((run) => run.length >= count)
    .sort((a, b) => a.length - b.length || first(a) - first(b))[0];
  const seatsInOrder =
    fitting ?? runs.sort((a, b) => b.length - a.length || first(a) - first(b)).flat();
  return seatsInOrder.slice(0, count);
}

/** Les suites de places libres, chacune dans le sens du cercle. */
function freeRuns(seats: number, taken: ReadonlySet<number>): number[][] {
  const all = Array.from({ length: seats }, (_, index) => index + 1);
  const free = all.filter((seat) => !taken.has(seat));
  if (free.length === seats) {
    return [all];
  }
  return free
    .filter((seat) => taken.has(previous(seat, seats)))
    .map((start) => {
      const run: number[] = [];
      for (let seat = start; !taken.has(seat); seat = next(seat, seats)) {
        run.push(seat);
      }
      return run;
    });
}

function first(run: readonly number[]): number {
  return run[0] ?? 0;
}

function previous(seat: number, seats: number): number {
  return seat === 1 ? seats : seat - 1;
}

function next(seat: number, seats: number): number {
  return seat === seats ? 1 : seat + 1;
}

/** Les places où l'on peut s'asseoir, dans l'ordre du cercle. */
export function openSeats(seats: number, closed: readonly number[]): readonly number[] {
  return Array.from({ length: seats }, (_, index) => index + 1).filter(
    (seat) => !closed.includes(seat),
  );
}

/** Deux personnes de part et d'autre d'une place désactivée sont voisines. */
export function areOpenNeighbours(open: readonly number[], chosen: ReadonlySet<number>): boolean {
  return areAdjacent(open.length, ranksIn(open, chosen));
}

/** Comme {@link pickSeats}, parmi les seules places ouvertes. */
export function pickOpenSeats(
  open: readonly number[],
  taken: ReadonlySet<number>,
  count: number,
): readonly number[] {
  return pickSeats(open.length, ranksIn(open, taken), count).flatMap((rank) =>
    open.slice(rank - 1, rank),
  );
}

/** Le rang de ces places parmi les ouvertes, à partir de 1. */
function ranksIn(open: readonly number[], seats: ReadonlySet<number>): ReadonlySet<number> {
  return new Set(open.flatMap((seat, index) => (seats.has(seat) ? [index + 1] : [])));
}
