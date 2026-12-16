import { STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import type { ShelfBook } from "../../../shelf/domain/shelf-book.js";
import {
  CountLineNotFoundError,
  CountScanNotSetAsideError,
  CountStatusError,
  InvalidCountedError,
  OutOfCountScopeError,
  SendBackReasonMissingError,
} from "../errors/count-errors.js";
import { assertFinishable, assertOtherPerson, assertStillApplies } from "./count-checks.js";
import { countedOutright, inScope, uncountedLine, withOneMore } from "./count-lines.js";
import { asRead } from "./reading-age.js";
import { openedCount, type CountOpening } from "./count-opening.js";
import {
  gapsOf,
  type CountEntry,
  type CountGap,
  type CountLine,
  type CountReading,
  type CountRole,
  type CountScope,
  type CountSnapshot,
  type CountStatus,
} from "./count-state.js";

const REASON_MAX_LENGTH = 500;

/** Où une pièce est comptée, son adresse nommée. */
export interface CountPlace {
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
}

/** Ce qu'une saisie trouve : les étagères du moment, qui compte, et quand. */
export interface CountMoment {
  readonly book: ShelfBook;
  readonly by: string;
  readonly at: Date;
}

/**
 * **Un inventaire** (`plan-stock.md`, § 5.8).
 *
 * ```
 * counting ──terminé──▶ validated
 *    │  ▲  └──au-dessus du seuil──▶ pending_approval ──approuvé──▶ validated
 *    │  └──────renvoyé au comptage──────┘
 *    └──▶ cancelled (aussi depuis pending_approval)
 * ```
 *
 * L'écart d'une ligne se mesure contre le solde **au moment où on la compte**,
 * pas à l'ouverture ni à la fin : un transfert parti avant ou après ne
 * corrige donc jamais deux fois. Si le solde bouge entre deux lectures d'une
 * même ligne, plus rien ne dit ce que le compté contient, et la ligne se
 * recompte.
 */
export class StockCount {
  private readonly entered: CountEntry[] = [];
  private readonly dismissed: { readonly entryId: string; readonly at: Date }[] = [];

  private constructor(private state: CountSnapshot) {}

  /**
   * @throws {OnlineCountError | TransitCountError | StockLocationNotActiveError}
   * @throws {EmptyCountScopeError | StockBinNotFoundError} un périmètre vide, ou une adresse d'ailleurs.
   */
  static open(input: CountOpening): StockCount {
    return new StockCount(openedCount(input));
  }

  static rehydrate(snapshot: CountSnapshot): StockCount {
    return new StockCount(snapshot);
  }

  get id(): string {
    return this.state.id;
  }
  get reference(): string {
    return this.state.reference;
  }
  get locationId(): string {
    return this.state.locationId;
  }
  get status(): CountStatus {
    return this.state.status;
  }
  get scope(): CountScope {
    return this.state.scope;
  }
  get lines(): readonly CountLine[] {
    return this.state.lines;
  }
  /** Ce qu'on a compté, moins ce que le système croyait au même moment. */
  get gaps(): readonly CountGap[] {
    return gapsOf(this.state.lines);
  }

  /** Les articles dont le solde peut changer si on termine maintenant. */
  get skusAtStake(): ReadonlySet<string> {
    const uncounted = this.state.lines.filter((line) => line.counted === null);
    return new Set([...this.gaps, ...uncounted].map(({ sku }) => sku));
  }

  /**
   * Compte une lecture neuve, ou met de côté un code inconnu.
   *
   * @throws {OutOfCountScopeError} la pièce n'est pas dans ce qu'on compte.
   */
  record(
    reading: CountReading,
    found: { readonly sku: string | null; readonly binCode: string },
    moment: CountMoment,
  ): void {
    this.assertCounting();
    const { sku, binCode } = found;
    const { scanId: entryId, binId, code } = reading;
    if (sku === null) {
      const setAside = [...this.state.setAside, { entryId, binId, code }];
      this.state = { ...this.state, setAside };
    } else {
      const line = withOneMore(this.lineAt({ binId, binCode, sku }), moment.book, moment.at);
      this.writeLine(asRead(line, reading.ageSeconds, moment));
    }
    const { ageSeconds = null } = reading;
    this.enter({ entryId, kind: "scan", binId, code, sku, counted: null, ageSeconds }, moment);
  }

  /**
   * Pose le compté d'un article à une adresse : un comptage neuf, qui remplace
   * les lectures et relit le solde.
   *
   * @throws {InvalidCountedError | OutOfCountScopeError}
   */
  setCounted(
    entryId: string,
    place: CountPlace,
    counted: number,
    moment: CountMoment & { readonly ageSeconds?: number | undefined },
  ): void {
    this.assertCounting();
    if (!Number.isInteger(counted) || counted < 0 || counted > STOCK_QUANTITY_MAX) {
      throw new InvalidCountedError(place.sku);
    }
    const line = countedOutright(this.lineAt(place), counted, moment.book, moment.at);
    this.writeLine(asRead(line, moment.ageSeconds, moment));
    const { binId, sku } = place;
    const { ageSeconds = null } = moment;
    this.enter({ entryId, kind: "manual", binId, code: null, sku, counted, ageSeconds }, moment);
  }

  /** Remet une ligne à compter, depuis zéro. @throws {CountLineNotFoundError} */
  recount(entryId: string, binId: string, sku: string, moment: Omit<CountMoment, "book">): void {
    this.assertCounting();
    const line = this.find(binId, sku);
    if (line === undefined) {
      throw new CountLineNotFoundError(this.reference, sku);
    }
    this.writeLine(uncountedLine(line, line.expected));
    const restart = { kind: "recount", code: null, counted: null, ageSeconds: null } as const;
    this.enter({ ...restart, entryId, binId, sku }, moment);
  }

  /** @returns le code écarté. @throws {CountScanNotSetAsideError} la lecture n'attend rien. */
  dismissScan(entryId: string, by: string, at: Date): string {
    this.assertCounting();
    const scan = this.state.setAside.find((candidate) => candidate.entryId === entryId);
    if (scan === undefined) {
      throw new CountScanNotSetAsideError(this.reference);
    }
    const setAside = this.state.setAside.filter((candidate) => candidate !== scan);
    this.state = { ...this.state, setAside };
    this.dismissed.push({ entryId, at });
    this.involve(by, "counted");
    return scan.code;
  }

  /**
   * Termine le comptage : validé, ou à faire approuver.
   *
   * @param input.missingIsAbsent ce qui n'est pas compté n'y est pas : zéro.
   * @param input.needsApproval juge les écarts ; jamais appelé s'il n'y en a aucun.
   * @throws {CountScansSetAsideError | UncountedLinesError | MovedWhileCountedError}
   * @throws {CountAlreadyCorrectedError | CountNoLongerCoveredError}
   */
  finish(
    input: CountMoment & {
      readonly missingIsAbsent: boolean;
      readonly needsApproval: (gaps: readonly CountGap[]) => boolean;
    },
  ): void {
    this.assertCounting();
    assertFinishable(this.state, input.missingIsAbsent);
    for (const line of this.state.lines.filter((candidate) => candidate.counted === null)) {
      this.writeLine(countedOutright(line, 0, input.book, input.at));
    }
    this.involve(input.by, "finished");
    assertStillApplies(this.state, input.book);
    const { gaps } = this;
    this.state = { ...this.state, finishedAt: input.at };
    if (gaps.length > 0 && input.needsApproval(gaps)) {
      this.state = { ...this.state, status: "pending_approval" };
    } else {
      this.state = { ...this.state, status: "validated", validatedAt: input.at };
    }
  }

  /**
   * Une autre personne accepte les écarts.
   *
   * @throws {OwnCountApprovalError} elle a ouvert, compté ou terminé.
   */
  approve({ book, by, at }: CountMoment): void {
    this.assertPending("il s'approuve une fois terminé, et une seule fois");
    assertOtherPerson(this.state, by);
    assertStillApplies(this.state, book);
    this.state = { ...this.state, status: "validated", validatedAt: at, approvedBy: by };
  }

  /** Renvoie au comptage ; les comptés restent. @throws {SendBackReasonMissingError} */
  sendBack(reason: string): string {
    this.assertPending("il ne se renvoie au comptage qu'en attente d'approbation");
    const why = reason.trim();
    if (why.length === 0 || why.length > REASON_MAX_LENGTH) {
      throw new SendBackReasonMissingError(this.reference);
    }
    this.state = { ...this.state, status: "counting", finishedAt: null, sendBackReason: why };
    return why;
  }

  cancel(at: Date): void {
    if (this.state.status !== "counting" && this.state.status !== "pending_approval") {
      throw new CountStatusError(this.reference, this.state.status, "il ne s'abandonne plus");
    }
    this.state = { ...this.state, status: "cancelled", cancelledAt: at };
  }

  /** Garde le nom des promesses que sa validation a relâchées. */
  noteReleased(holders: readonly string[]): void {
    this.state = { ...this.state, releasedHolders: holders };
  }

  toPersistence(): CountSnapshot {
    return this.state;
  }

  /** Les saisies de ce geste, à écrire une fois. */
  get newEntries(): readonly CountEntry[] {
    return this.entered;
  }

  /** Les lectures écartées par ce geste. */
  get dismissals(): readonly { readonly entryId: string; readonly at: Date }[] {
    return this.dismissed;
  }

  private find(binId: string, sku: string): CountLine | undefined {
    return this.state.lines.find((line) => line.binId === binId && line.sku === sku);
  }

  /** La ligne, ou une neuve pour une pièce trouvée hors liste, dans le périmètre. */
  private lineAt(place: CountPlace): CountLine {
    const { scope } = this.state;
    if (scope.kind !== "all" && !inScope(scope, place.binId, place.sku)) {
      throw new OutOfCountScopeError(this.reference, place.sku, place.binCode, scope.kind);
    }
    return this.find(place.binId, place.sku) ?? uncountedLine(place, 0);
  }

  private writeLine(line: CountLine): void {
    const lines = [...this.state.lines];
    const index = lines.findIndex((other) => other.binId === line.binId && other.sku === line.sku);
    lines.splice(index < 0 ? lines.length : index, 1, line);
    this.state = { ...this.state, lines };
  }

  private enter(entry: Omit<CountEntry, "by" | "at">, { by, at }: Omit<CountMoment, "book">): void {
    this.entered.push({ ...entry, by, at });
    this.involve(by, "counted");
  }

  private involve(staffUserId: string, role: CountRole): void {
    const { participants } = this.state;
    if (!participants.some((one) => one.staffUserId === staffUserId && one.role === role)) {
      this.state = { ...this.state, participants: [...participants, { staffUserId, role }] };
    }
  }

  private assertCounting(): void {
    if (this.state.status !== "counting") {
      throw new CountStatusError(
        this.reference,
        this.state.status,
        "on n'y compte que pendant le comptage",
      );
    }
  }

  private assertPending(rule: string): void {
    if (this.state.status !== "pending_approval") {
      throw new CountStatusError(this.reference, this.state.status, rule);
    }
  }
}
