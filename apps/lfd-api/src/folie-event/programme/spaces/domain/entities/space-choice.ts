import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import {
  NothingToFollowError,
  SpaceNotSelectableError,
  TooManySpacesError,
} from "../errors/space-errors.js";

/** Qui choisit : un événement, ou un événement récurrent pour toutes ses dates. */
export interface SpaceHolder {
  readonly type: "event" | "recurring_event";
  readonly id: string;
}

export interface SpaceChoiceSnapshot {
  readonly holder: SpaceHolder;
  readonly legalEntityId: string;
  /** `null` : pas de choix propre, on suit l'événement récurrent. */
  readonly spaceIds: readonly string[] | null;
  /** 0 : jamais écrit. */
  readonly version: number;
}

/** Un espace du lieu, proposé au choix. */
export interface OfferedSpace {
  readonly id: string;
  readonly archived: boolean;
}

const MAX_SPACES = 20;

/**
 * **Où se tient un événement.** Seulement des espaces de son lieu ; un espace archivé
 * reste permis à qui l'avait déjà. Une date sans choix propre suit son événement
 * récurrent : le changer là-bas change toutes les dates qui le suivent.
 */
export class SpaceChoice {
  private constructor(
    readonly holder: SpaceHolder,
    readonly legalEntityId: string,
    private current: readonly string[] | null,
    private currentVersion: number,
  ) {}

  static none(holder: SpaceHolder, legalEntityId: string): SpaceChoice {
    return new SpaceChoice(holder, legalEntityId, null, 0);
  }

  static rehydrate(row: SpaceChoiceSnapshot): SpaceChoice {
    return new SpaceChoice(row.holder, row.legalEntityId, row.spaceIds, row.version);
  }

  /** `false` : il disait déjà cela. */
  choose(
    spaceIds: readonly string[],
    offered: readonly OfferedSpace[],
    seenVersion: number,
    label: string,
  ): boolean {
    const next = [...new Set(spaceIds)].sort();
    if (next.length > MAX_SPACES) {
      throw new TooManySpacesError(MAX_SPACES);
    }
    for (const id of next) {
      const space = offered.find((one) => one.id === id);
      const held = this.current?.includes(id) ?? false;
      if (space === undefined || (space.archived && !held)) {
        throw new SpaceNotSelectableError();
      }
    }
    return this.become(next, seenVersion, label);
  }

  /**
   * Oublie le choix propre d'une date.
   *
   * @throws {NothingToFollowError} l'événement n'est d'aucun événement récurrent.
   */
  follow(belongsToRecurring: boolean, seenVersion: number, label: string): boolean {
    if (!belongsToRecurring) {
      throw new NothingToFollowError();
    }
    return this.become(null, seenVersion, label);
  }

  toPersistence(): SpaceChoiceSnapshot {
    return {
      holder: this.holder,
      legalEntityId: this.legalEntityId,
      spaceIds: this.current,
      version: this.currentVersion,
    };
  }

  private become(next: readonly string[] | null, seenVersion: number, label: string): boolean {
    if (JSON.stringify(next) === JSON.stringify(this.current)) {
      return false;
    }
    assertSeenVersion(this.currentVersion, seenVersion, label);
    this.current = next;
    this.currentVersion += 1;
    return true;
  }
}

/**
 * Où l'événement se tient vraiment : son choix, sinon celui de son événement récurrent.
 * Un espace d'un ancien lieu ne compte plus.
 */
export function effectiveSpaces<T extends { readonly id: string }>(
  own: readonly string[] | null,
  recurring: readonly string[] | null,
  ofVenue: readonly T[],
): readonly T[] {
  const ids = new Set(own ?? recurring ?? []);
  return ofVenue.filter(({ id }) => ids.has(id));
}
