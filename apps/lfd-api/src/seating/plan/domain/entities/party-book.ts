import { PartyTooSmallError, SeatingPartyNotFoundError } from "../errors/plan-errors.js";

export interface Party {
  readonly id: string;
  readonly locked: boolean;
  readonly bookingRefs: readonly string[];
}

const SMALLEST_PARTY = 2;

/**
 * **Les tablées d'un plan.** Une réservation est d'une tablée au plus, et une
 * tablée en réunit toujours deux au moins : tombée à une, elle disparaît.
 */
export class PartyBook {
  private byId: ReadonlyMap<string, Party>;

  constructor(parties: readonly Party[]) {
    this.byId = keep(parties);
  }

  get all(): readonly Party[] {
    return [...this.byId.values()];
  }

  /** `null` : la réservation n'est réunie à personne. */
  of(bookingRef: string): Party | null {
    return this.all.find(({ bookingRefs }) => bookingRefs.includes(bookingRef)) ?? null;
  }

  /** @throws {SeatingPartyNotFoundError} */
  get(id: string): Party {
    const party = this.byId.get(id);
    if (party === undefined) {
      throw new SeatingPartyNotFoundError();
    }
    return party;
  }

  /** Ces réservations, chacune avec la tablée VERROUILLÉE qui la contient. */
  withLocked(bookingRefs: readonly string[]): readonly string[] {
    const refs = bookingRefs.flatMap((ref) => {
      const party = this.of(ref);
      return party?.locked === true ? party.bookingRefs : [ref];
    });
    return [...new Set(refs)];
  }

  /** Oublie les réservations parties. */
  retain(isLive: (bookingRef: string) => boolean): void {
    this.byId = keep(
      this.all.map((party) => ({ ...party, bookingRefs: party.bookingRefs.filter(isLive) })),
    );
  }

  /**
   * Réunit ces réservations et les tablées entières qu'elles avaient. Le
   * résultat garde l'identifiant de la première, et le verrou de l'une d'elles.
   *
   * @throws {PartyTooSmallError}
   */
  form(
    bookingRefs: readonly string[],
    freshId: string,
  ): { readonly party: Party; readonly changed: boolean } {
    const asked = [...new Set(bookingRefs)];
    if (asked.length < SMALLEST_PARTY) {
      throw new PartyTooSmallError();
    }
    const merged = [...new Set(asked.map((ref) => this.of(ref)).filter((party) => party !== null))];
    const refs = new Set([...merged.flatMap((party) => party.bookingRefs), ...asked]);
    const [first] = merged;
    if (first !== undefined && first.bookingRefs.length === refs.size) {
      return { party: first, changed: false };
    }
    const party = {
      id: first?.id ?? freshId,
      locked: merged.some(({ locked }) => locked),
      bookingRefs: [...refs],
    };
    this.byId = keep([...this.all.filter((other) => !merged.includes(other)), party]);
    return { party, changed: true };
  }

  /** `false` : c'était déjà ainsi. */
  setLocked(id: string, locked: boolean): boolean {
    const party = this.get(id);
    if (party.locked === locked) {
      return false;
    }
    this.byId = new Map(this.byId).set(id, { ...party, locked });
    return true;
  }

  /**
   * `false` : cette réservation n'est déjà d'aucune tablée.
   *
   * @throws {SeatingPartyNotFoundError} elle est d'une autre tablée.
   */
  detach(id: string, bookingRef: string): boolean {
    const party = this.of(bookingRef);
    if (party === null) {
      return false;
    }
    if (party.id !== id) {
      throw new SeatingPartyNotFoundError();
    }
    this.retain((ref) => ref !== bookingRef);
    return true;
  }
}

function keep(parties: readonly Party[]): ReadonlyMap<string, Party> {
  return new Map(
    parties
      .filter(({ bookingRefs }) => bookingRefs.length >= SMALLEST_PARTY)
      .map((party) => [party.id, party]),
  );
}
