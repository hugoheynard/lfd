import { STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import {
  ArrivalDayMissingError,
  EmptyTransferError,
  InvalidTransferCountError,
  TransferLineNotFoundError,
  TransferScanNotSetAsideError,
  TransferStatusError,
} from "../errors/transfer-errors.js";
import { transferDay } from "../value-objects/transfer-values.js";
import { assertCounted, assertPicked } from "./transfer-checks.js";
import { draftedTransfer, openLine, type TransferDraft } from "./transfer-draft.js";
import {
  countedOf,
  type ArrivalCount,
  type ScanPhase,
  type TransferLine,
  type TransferPick,
  type TransferReading,
  type TransferScan,
  type TransferScanDismissal,
  type TransferSnapshot,
  type TransferStatus,
} from "./transfer-state.js";

/** Le comptage ouvert dans chaque état. */
const PHASE_STATUS: Readonly<Record<ScanPhase, TransferStatus>> = {
  picking: "prepared",
  arrival: "shipped",
};

/**
 * **Un transfert** (`plan-stock.md`, § 5.7) : des pièces qui vont d'un
 * emplacement à un autre, par le transit.
 *
 * ```
 * draft ⇄ prepared ──expédié──▶ shipped ──réceptionné──▶ received
 *    └────────┴──▶ cancelled
 * ```
 *
 * Préparé, ses pièces sont réservées à l'origine, et ses lignes ne bougent
 * plus : on ne sort que ce qui est réservé, exactement. Quand une pièce ne se
 * trouve pas, le transfert revient au brouillon, où sa ligne se corrige. Ce
 * qui a déjà été pris reste noté.
 *
 * L'origine et la destination ne changent jamais : un autre trajet est un
 * autre transfert.
 */
export class Transfer {
  private readonly recorded: TransferScan[] = [];
  private readonly dismissed: TransferScanDismissal[] = [];

  private constructor(private state: TransferSnapshot) {}

  /**
   * @throws {InvalidTransferEndError | SameTransferEndsError | HostedRouteError} un trajet qui n'en est pas un.
   * @throws {InvalidTransferDayError | DuplicateTransferSkuError | InvalidStockQuantityError}
   */
  static draft(input: TransferDraft): Transfer {
    return new Transfer(draftedTransfer(input));
  }

  static rehydrate(snapshot: TransferSnapshot): Transfer {
    return new Transfer(snapshot);
  }

  get id(): string {
    return this.state.id;
  }
  get reference(): string {
    return this.state.reference;
  }
  get originId(): string {
    return this.state.originId;
  }
  get destinationId(): string {
    return this.state.destinationId;
  }
  get status(): TransferStatus {
    return this.state.status;
  }
  get expectedArrivalOn(): string | null {
    return this.state.expectedArrivalOn;
  }
  get lines(): readonly TransferLine[] {
    return this.state.lines;
  }
  /** Ce qui a été pris, adresse par adresse. */
  get picks(): readonly TransferPick[] {
    return this.state.picks;
  }
  /** Les pièces demandées, tous SKU confondus. */
  get pieces(): number {
    return this.state.lines.reduce((sum, line) => sum + line.quantity, 0);
  }

  /** Pose la quantité d'un SKU. @returns `false` si c'est déjà la sienne. */
  setLine(sku: string, quantity: number): boolean {
    this.assertIn(["draft"], "ses lignes ne changent qu'au brouillon");
    const line = openLine(sku, quantity);
    const index = this.state.lines.findIndex((other) => other.sku === sku);
    if (this.state.lines[index]?.quantity === quantity) {
      return false;
    }
    const lines = [...this.state.lines];
    lines.splice(index < 0 ? lines.length : index, 1, line);
    this.state = { ...this.state, lines };
    return true;
  }

  /** Retire un SKU, et ce qui en était déjà pris. @throws {TransferLineNotFoundError} */
  removeLine(sku: string): void {
    this.assertIn(["draft"], "ses lignes ne changent qu'au brouillon");
    if (!this.has(sku)) {
      throw new TransferLineNotFoundError(this.reference, sku);
    }
    this.state = {
      ...this.state,
      lines: this.state.lines.filter((line) => line.sku !== sku),
      picks: this.state.picks.filter((pick) => pick.sku !== sku),
    };
  }

  /** Le jour prévu se corrige jusqu'à l'arrivée. @returns `false` si c'est déjà le sien. */
  changeExpectedArrival(day: string): boolean {
    this.assertIn(["draft", "prepared", "shipped"], "son arrivée prévue ne change plus");
    const expectedArrivalOn = transferDay(day);
    if (expectedArrivalOn === this.state.expectedArrivalOn) {
      return false;
    }
    this.state = { ...this.state, expectedArrivalOn };
    return true;
  }

  /** Le geste réserve les pièces dans la même transaction. @throws {EmptyTransferError} */
  prepare(at: Date): void {
    this.assertIn(["draft"], "il ne se prépare plus");
    if (this.state.lines.length === 0) {
      throw new EmptyTransferError(this.reference);
    }
    this.state = { ...this.state, status: "prepared", preparedAt: at };
  }

  /** Revient au brouillon : le geste relâche les réservations. */
  reopen(): void {
    this.assertIn(["prepared"], "seul un transfert préparé revient au brouillon");
    this.state = { ...this.state, status: "draft", preparedAt: null };
  }

  /** @returns `true` si des réservations sont à relâcher. */
  cancel(at: Date): boolean {
    this.assertIn(["draft", "prepared"], "il ne s'annule plus");
    const held = this.state.status === "prepared";
    this.state = { ...this.state, status: "cancelled", cancelledAt: at };
    return held;
  }

  /**
   * Compte une lecture neuve, ou met de côté un code inconnu. Une pièce que
   * le transfert ne demande pas se compte aussi : l'écart se verra, et
   * retiendra le geste suivant.
   */
  record(reading: TransferReading, sku: string | null, scannedAt: Date): void {
    this.assertCounting(reading.phase);
    this.recorded.push({ ...reading, sku, scannedAt });
    if (sku === null) {
      this.state = { ...this.state, setAside: [...this.state.setAside, reading] };
    } else if (reading.binId === null) {
      this.writeCount({ sku, counted: countedOf(this.state, sku) + 1 });
    } else {
      const { binId } = reading;
      this.writePick({ binId, sku, quantity: this.pickedAt(binId, sku) + 1 });
    }
  }

  /** @throws {TransferScanNotSetAsideError} la lecture n'attend rien. */
  dismissScan(phase: ScanPhase, scanId: string, at: Date): TransferReading {
    this.assertCounting(phase);
    const scan = this.state.setAside.find(
      (candidate) => candidate.phase === phase && candidate.scanId === scanId,
    );
    if (scan === undefined) {
      throw new TransferScanNotSetAsideError(this.reference);
    }
    const setAside = this.state.setAside.filter((candidate) => candidate !== scan);
    this.state = { ...this.state, setAside };
    this.dismissed.push({ phase, scanId, at });
    return scan;
  }

  /**
   * Pose à la main ce qui est pris d'un SKU à une adresse ; zéro l'efface. Les
   * adresses non citées ne bougent pas.
   *
   * @returns `false` si rien ne change.
   */
  setPicks(picks: readonly TransferPick[]): boolean {
    this.assertCounting("picking");
    let changed = false;
    for (const pick of picks) {
      this.assertAsked(pick.sku, pick.quantity);
      if (this.pickedAt(pick.binId, pick.sku) !== pick.quantity) {
        this.writePick(pick);
        changed = true;
      }
    }
    return changed;
  }

  /** Pose à la main le compté d'un SKU à l'arrivée. @returns `false` si c'est déjà le sien. */
  setCount(sku: string, counted: number): boolean {
    this.assertCounting("arrival");
    this.assertAsked(sku, counted);
    if (countedOf(this.state, sku) === counted) {
      return false;
    }
    this.writeCount({ sku, counted });
    return true;
  }

  /**
   * Le carton part, avec exactement ce qui est demandé.
   *
   * @throws {ArrivalDayMissingError} sans jour prévu, la destination ne saurait pas quand l'attendre.
   */
  ship(at: Date): void {
    this.assertIn(["prepared"], "il s'expédie une fois préparé, et une seule fois");
    assertPicked(this.state);
    if (this.state.expectedArrivalOn === null) {
      throw new ArrivalDayMissingError(this.reference);
    }
    this.state = { ...this.state, status: "shipped", shippedAt: at };
  }

  /** Ferme le transfert sur le compté ; ce qui manque est perdu en route. */
  receive(input: {
    readonly binId: string;
    readonly everythingLost: boolean;
    readonly at: Date;
  }): void {
    this.assertIn(["shipped"], "il se réceptionne une fois expédié, et une seule fois");
    assertCounted(this.state, input.everythingLost);
    this.state = {
      ...this.state,
      status: "received",
      receivedAt: input.at,
      receivingBinId: input.binId,
      lines: this.state.lines.map((line) => {
        const received = countedOf(this.state, line.sku);
        const lost = line.quantity - received;
        return { ...line, received, lost, lossReason: lost > 0 ? "lost_in_transit" : null };
      }),
    };
  }

  toPersistence(): TransferSnapshot {
    return this.state;
  }

  /** Les lectures enregistrées par ce geste, à écrire une fois. */
  get newScans(): readonly TransferScan[] {
    return this.recorded;
  }

  /** Les lectures écartées par ce geste. */
  get dismissals(): readonly TransferScanDismissal[] {
    return this.dismissed;
  }

  private has(sku: string): boolean {
    return this.state.lines.some((line) => line.sku === sku);
  }

  private pickedAt(binId: string, sku: string): number {
    const pick = this.state.picks.find((other) => other.binId === binId && other.sku === sku);
    return pick?.quantity ?? 0;
  }

  private writePick(pick: TransferPick): void {
    const others = this.state.picks.filter(
      (other) => other.binId !== pick.binId || other.sku !== pick.sku,
    );
    this.state = { ...this.state, picks: pick.quantity === 0 ? others : [...others, pick] };
  }

  private writeCount(count: ArrivalCount): void {
    const others = this.state.counts.filter((other) => other.sku !== count.sku);
    this.state = { ...this.state, counts: [...others, count] };
  }

  /** Une saisie à la main vise un SKU du transfert ; zéro efface même un SKU lu par erreur. */
  private assertAsked(sku: string, quantity: number): void {
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > STOCK_QUANTITY_MAX) {
      throw new InvalidTransferCountError(sku);
    }
    if (quantity > 0 && !this.has(sku)) {
      throw new TransferLineNotFoundError(this.reference, sku);
    }
  }

  private assertCounting(phase: ScanPhase): void {
    this.assertIn(
      [PHASE_STATUS[phase]],
      phase === "picking"
        ? "on y prend des pièces tant qu'il est préparé"
        : "on y compte l'arrivée une fois expédié, et jusqu'à sa réception",
    );
  }

  private assertIn(allowed: readonly TransferStatus[], rule: string): void {
    if (!allowed.includes(this.state.status)) {
      throw new TransferStatusError(this.reference, this.state.status, rule);
    }
  }
}
