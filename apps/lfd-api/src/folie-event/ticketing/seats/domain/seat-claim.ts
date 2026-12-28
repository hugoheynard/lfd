import { InvalidSeatClaimError } from "./seat-errors.js";

/** Des places à un tarif. `quota` : celui que le programme donne au moment de prendre. */
export interface SeatLine {
  readonly ticketTypeId: string;
  /** `null` : seules les places de la séance limitent ce tarif. */
  readonly quota: number | null;
  readonly count: number;
}

export interface SeatClaimInput {
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  /** La capacité de la séance, lue au programme dans la même transaction. */
  readonly capacity: number;
  readonly lines: readonly SeatLine[];
}

/**
 * **Des places à prendre dans une séance**, réparties par tarif. La capacité et
 * les quotas viennent du programme à chaque prise : la jauge n'en garde aucune
 * copie (`plan-e2.md`, § 5.1).
 *
 * Les tarifs sont rangés par identifiant : toutes les prises verrouillent leurs
 * lignes dans le même ordre, et deux prises simultanées ne s'attendent pas
 * l'une l'autre en cercle.
 */
export class SeatClaim {
  private constructor(
    readonly legalEntityId: string,
    readonly eventId: string,
    readonly sessionId: string,
    readonly capacity: number,
    readonly lines: readonly SeatLine[],
  ) {}

  /** @throws {InvalidSeatClaimError} aucune place, un compte non entier, un tarif répété. */
  static of({ legalEntityId, eventId, sessionId, capacity, lines }: SeatClaimInput): SeatClaim {
    if (!isWhole(capacity, 0)) {
      throw new InvalidSeatClaimError("La capacité d'une séance est un nombre entier de places.");
    }
    for (const { quota } of lines) {
      if (quota !== null && !isWhole(quota, 0)) {
        throw new InvalidSeatClaimError("Le quota d'un tarif est un nombre entier de places.");
      }
    }
    return new SeatClaim(legalEntityId, eventId, sessionId, capacity, checkedLines(lines));
  }

  /** Toutes les places de la séance, tous tarifs confondus. */
  get total(): number {
    return this.lines.reduce((sum, line) => sum + line.count, 0);
  }
}

export interface ReturnedLine {
  readonly ticketTypeId: string;
  readonly count: number;
  /**
   * Parmi elles, les places PAYÉES — des billets de commande : elles sortent
   * aussi de `sold`, le rang de l'échelle, que le cliquet `high_water` garde.
   * Absent : aucune.
   */
  readonly paid?: number;
}

/** **Des places rendues** à une séance, par tarif, rangées comme une prise. */
export class SeatReturn {
  private constructor(
    readonly legalEntityId: string,
    readonly sessionId: string,
    readonly lines: readonly ReturnedLine[],
  ) {}

  /** @throws {InvalidSeatClaimError} aucune place, un compte non entier, un tarif répété. */
  static of(input: {
    readonly legalEntityId: string;
    readonly sessionId: string;
    readonly lines: readonly ReturnedLine[];
  }): SeatReturn {
    return new SeatReturn(input.legalEntityId, input.sessionId, checkedLines(input.lines));
  }

  get total(): number {
    return this.lines.reduce((sum, line) => sum + line.count, 0);
  }
}

function checkedLines<T extends ReturnedLine>(lines: readonly T[]): readonly T[] {
  if (lines.length === 0) {
    throw new InvalidSeatClaimError("Donnez au moins une place, à un tarif.");
  }
  const seen = new Set<string>();
  for (const line of lines) {
    const { ticketTypeId, count } = line;
    if (!isWhole(count, 1)) {
      throw new InvalidSeatClaimError("Le nombre de places d'un tarif est un entier d'au moins 1.");
    }
    if (line.paid !== undefined && (!isWhole(line.paid, 0) || line.paid > count)) {
      throw new InvalidSeatClaimError(
        "Les places payées rendues sont comprises dans les places rendues.",
      );
    }
    if (seen.has(ticketTypeId)) {
      throw new InvalidSeatClaimError("Un même tarif ne se donne qu'une fois par demande.");
    }
    seen.add(ticketTypeId);
  }
  return [...lines].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
}

function isWhole(value: number, min: number): boolean {
  return Number.isSafeInteger(value) && value >= min;
}
