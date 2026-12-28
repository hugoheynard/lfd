import {
  RankedSeatStock,
  type RanksReached,
} from "../../../seats/domain/ports/ranked-seat-stock.js";
import type { SeatClaim } from "../../../seats/domain/seat-claim.js";
import { SessionFullError } from "../../../seats/domain/seat-errors.js";
import { AddressSeats } from "../../domain/ports/address-seats.js";
import { DueSelectionsReader } from "../../domain/ports/due-selections.reader.js";
import { SelectionOpenings } from "../../domain/ports/selection-openings.js";
import { SelectionReader } from "../../domain/ports/selection.reader.js";
import { SelectionRepository } from "../../domain/ports/selection.repository.js";
import { SelectionSecrets } from "../../domain/ports/selection-secrets.js";
import { isLive } from "../../domain/seat-hold.js";
import { Selection, type SelectionSnapshot } from "../../domain/selection.js";
import { PromoCounters } from "./promo-doubles.js";

/**
 * Les doubles de la sélection, écrits à la main sur les ports. Ils partagent
 * un journal (`log`) : l'ordre des étapes est ce que les tests éprouvent.
 */

/** Les sélections en mémoire, comme en base : une seule non close par adresse et par événement. */
export class Selections extends SelectionRepository {
  readonly rows = new Map<string, SelectionSnapshot>();
  constructor(private readonly log: string[]) {
    super();
  }
  add(selection: Selection): Promise<boolean> {
    const row = selection.snapshot();
    const clash = [...this.rows.values()].some(
      (other) =>
        other.secretHash === row.secretHash ||
        (other.eventId === row.eventId &&
          other.email === row.email &&
          (other.state === "open" || other.state === "paying")),
    );
    if (!clash) this.rows.set(row.id, row);
    this.log.push("sélection ouverte");
    return Promise.resolve(!clash);
  }
  loadForUpdate(selectionId: string): Promise<Selection | null> {
    this.log.push("sélection verrouillée");
    const row = this.rows.get(selectionId);
    return Promise.resolve(row === undefined ? null : Selection.restore(row));
  }
  /** Les compteurs des codes, que l'écriture fait bouger avec l'utilisation, comme en base. */
  readonly promoCounters = new PromoCounters();
  save(selection: Selection): Promise<void> {
    this.log.push("sélection écrite");
    const before = this.rows.get(selection.id)?.promo ?? null;
    try {
      this.promoCounters.follow(before, selection.snapshot().promo);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    this.rows.set(selection.id, selection.snapshot());
    return Promise.resolve();
  }
}

export class Reader extends SelectionReader {
  constructor(private readonly selections: Selections) {
    super();
  }
  byId(selectionId: string): Promise<SelectionSnapshot | null> {
    return Promise.resolve(this.selections.rows.get(selectionId) ?? null);
  }
  bySecretHash(secretHash: string): Promise<SelectionSnapshot | null> {
    const found = [...this.selections.rows.values()].find((row) => row.secretHash === secretHash);
    return Promise.resolve(found ?? null);
  }
}

let drawn = 0;

/** Un secret neuf, comme l'écran d'un acheteur le tire. */
export function newSecret(): string {
  drawn += 1;
  return `secret-${String(drawn)}`;
}

export class Due extends DueSelectionsReader {
  constructor(private readonly selections: Selections) {
    super();
  }
  private dueRows(at: Date): SelectionSnapshot[] {
    return [...this.selections.rows.values()].filter((row) => Selection.restore(row).isDueAt(at));
  }
  due(at: Date, limit: number): Promise<readonly string[]> {
    return Promise.resolve(
      this.dueRows(at)
        .slice(0, limit)
        .map(({ id }) => id),
    );
  }
  dueAtSession(sessionId: string, at: Date): Promise<readonly string[]> {
    return Promise.resolve(
      this.dueRows(at)
        .filter((row) => row.holds.some((hold) => hold.sessionId === sessionId && isLive(hold)))
        .map(({ id }) => id),
    );
  }
  payingDue(at: Date, limit: number): Promise<readonly string[]> {
    return Promise.resolve(
      [...this.selections.rows.values()]
        .filter((row) => Selection.restore(row).isPaymentDueAt(at))
        .slice(0, limit)
        .map(({ id }) => id),
    );
  }
  dueOfBuyer(eventId: string, email: string, at: Date): Promise<readonly string[]> {
    return Promise.resolve(
      this.dueRows(at)
        .filter((row) => row.eventId === eventId && row.email === email)
        .map(({ id }) => id),
    );
  }
}

/** Les sélections d'une connexion, comptées dans les sélections du double. */
export class Openings extends SelectionOpenings {
  constructor(
    private readonly log: string[],
    private readonly selections: Selections,
  ) {
    super();
  }
  countSinceUnderLock(eventId: string, clientIpHash: string, since: Date): Promise<number> {
    this.log.push("connexion verrouillée");
    return Promise.resolve(
      [...this.selections.rows.values()].filter(
        (row) =>
          row.eventId === eventId && row.clientIpHash === clientIpHash && row.createdAt > since,
      ).length,
    );
  }
}

/** Ce que l'adresse tient ailleurs : réglé par le test. */
export class Addresses extends AddressSeats {
  elsewhere: ReadonlyMap<string, number> = new Map();
  constructor(private readonly log: string[]) {
    super();
  }
  heldElsewhereUnderLock(): Promise<ReadonlyMap<string, number>> {
    this.log.push("adresse verrouillée");
    return Promise.resolve(this.elsewhere);
  }
}

/** Une jauge en mémoire qui rend un rang par tarif ; la capacité vient de la prise. */
export class Ranked extends RankedSeatStock {
  taken = 0;
  ranks: RanksReached = new Map();
  constructor(
    private readonly log: string[],
    private readonly gauge: { taken: number },
  ) {
    super();
  }
  take(claim: SeatClaim): Promise<RanksReached> {
    this.log.push("places prises");
    if (this.gauge.taken + claim.total > claim.capacity) {
      return Promise.reject(new SessionFullError());
    }
    this.gauge.taken += claim.total;
    return Promise.resolve(this.ranks);
  }
}

/** Des secrets lisibles : l'empreinte est le secret préfixé. */
export class Secrets extends SelectionSecrets {
  fingerprint(value: string): string {
    return `#${value}`;
  }
  matches(value: string, fingerprint: string): boolean {
    return this.fingerprint(value) === fingerprint;
  }
}
