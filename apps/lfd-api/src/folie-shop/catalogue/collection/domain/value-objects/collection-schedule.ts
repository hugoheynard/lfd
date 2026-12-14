import { InvalidCollectionScheduleError } from "../errors/collection-errors.js";

/**
 * **La fenêtre d'affichage d'une collection** (`plan-catalogue.md`, § 5.11) :
 * un début et une fin, chacun facultatif. Sans début, elle s'affiche dès
 * qu'elle est en service ; sans fin, jusqu'à ce qu'on l'archive. La boutique
 * compare la fenêtre au `Clock` ; la collection ne refuse que la forme, une
 * fin qui ne vient pas après le début.
 */
export class CollectionSchedule {
  private constructor(
    readonly startsAt: Date | null,
    readonly endsAt: Date | null,
  ) {}

  static readonly ALWAYS = new CollectionSchedule(null, null);

  /** @throws {InvalidCollectionScheduleError} un bord qui n'est pas un instant, ou une fin au début ou avant. */
  static of(startsAt: Date | null, endsAt: Date | null): CollectionSchedule {
    if (!isInstant(startsAt) || !isInstant(endsAt)) throw new InvalidCollectionScheduleError();
    if (startsAt !== null && endsAt !== null && endsAt.getTime() <= startsAt.getTime()) {
      throw new InvalidCollectionScheduleError();
    }
    return new CollectionSchedule(startsAt, endsAt);
  }

  equals(other: CollectionSchedule): boolean {
    return sameInstant(this.startsAt, other.startsAt) && sameInstant(this.endsAt, other.endsAt);
  }
}

function sameInstant(a: Date | null, b: Date | null): boolean {
  return a === null || b === null ? a === b : a.getTime() === b.getTime();
}

function isInstant(edge: Date | null): boolean {
  return edge === null || Number.isFinite(edge.getTime());
}
