import type { AttachableItem, HeldPurchase } from "../../../channels/purchasing/index.js";
import {
  CurrencyNotInReceiptError,
  InvalidCountError,
  NothingCountedError,
  OrderItemNotAttachableError,
  ReceiptValidatedError,
  ScanNotSetAsideError,
  SkuAnnouncedError,
} from "../errors/receipt-errors.js";
import { cartonPiecesWithin, type Counted } from "../services/receipt-imputation.js";
import { ExchangeRate } from "../value-objects/exchange-rate.js";
import type {
  ReceiptScan,
  ScanDismissal,
  ScanReading,
  ScanTarget,
  SetAsideOutcome,
  SetAsideScan,
} from "./receipt-scan.js";
import {
  assertComplete,
  countedLines,
  countsWithoutLine,
  currenciesOf,
  openedReceipt,
  piecesOf,
  type ReceiptCount,
  type ReceiptLine,
  type ReceiptOpening,
  type ReceiptSnapshot,
} from "./receipt-state.js";
import { valuedLines, type ValuedReceipt } from "./valued-receipt.js";

/** Le plus qu'un SKU se compte dans un conteneur : garde une quantité entière en base. */
export const COUNT_MAX = 1_000_000;

/**
 * **La réception d'un conteneur** (`plan-stock.md`, § 5.6) : ce qu'on compte,
 * face à ce qui était annoncé. Un brouillon partagé jusqu'à la validation,
 * qui est définitive.
 *
 * Le compté se tient **par SKU** : la lecture désigne un SKU, jamais une
 * commande. La ligne qui reçoit chaque pièce s'en déduit
 * (`receipt-imputation.ts`), pour que l'ordre des lectures ne change rien.
 */
export class Receipt {
  private readonly recorded: ReceiptScan[] = [];
  private readonly dismissed: ScanDismissal[] = [];
  private valuation: ValuedReceipt | null = null;

  private constructor(private state: ReceiptSnapshot) {}

  /** @throws {ShipmentNotReceivableError} le conteneur n'est pas arrivé, ou est déjà reçu. */
  static open(input: ReceiptOpening): Receipt {
    return new Receipt(openedReceipt(input));
  }

  static rehydrate(snapshot: ReceiptSnapshot): Receipt {
    return new Receipt(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  get shipmentId(): string {
    return this.state.shipmentId;
  }

  get shipmentReference(): string {
    return this.state.shipmentReference;
  }

  get warehouseId(): string {
    return this.state.warehouseId;
  }

  get binId(): string {
    return this.state.binId;
  }

  /** Les articles de commande des lignes, rattachées comprises. */
  get orderItemIds(): readonly string[] {
    return this.state.lines.map((line) => line.orderItemId);
  }

  /** Les SKU déclarés hors commande. */
  get offOrder(): readonly ReceiptCount[] {
    return countsWithoutLine(this.state).filter((count) => count.offOrder);
  }

  get damagedPieces(): number {
    return this.state.counts.reduce((sum, count) => sum + count.damaged, 0);
  }

  /** @returns `false` si c'est déjà son adresse. */
  changeBin(binId: string): boolean {
    this.assertCounting();
    if (binId === this.state.binId) {
      return false;
    }
    this.state = { ...this.state, binId };
    return true;
  }

  /**
   * Compte une lecture neuve, ou la met de côté. Un carton de la liste de
   * colisage n'existe qu'une fois : relu, il ne se recompte pas.
   */
  record(reading: ScanReading, target: ScanTarget | SetAsideOutcome, scannedAt: Date): void {
    this.assertCounting();
    if (typeof target === "string") {
      this.recorded.push({ ...reading, outcome: target, target: null, scannedAt });
      this.state = {
        ...this.state,
        setAside: [...this.state.setAside, { ...reading, outcome: target }],
      };
      return;
    }
    const again = target.kind === "carton" && this.state.countedCartons.includes(target.id);
    this.recorded.push({
      ...reading,
      outcome: again ? "carton_already_counted" : "counted",
      target: { kind: target.kind, id: target.id },
      scannedAt,
    });
    if (!again) {
      this.add(reading, target);
    }
  }

  /** @throws {ScanNotSetAsideError} la lecture n'attend rien. */
  dismissScan(scanId: string, at: Date): SetAsideScan {
    this.assertCounting();
    const scan = this.state.setAside.find((candidate) => candidate.scanId === scanId);
    if (scan === undefined) {
      throw new ScanNotSetAsideError(this.shipmentReference);
    }
    const setAside = this.state.setAside.filter((candidate) => candidate !== scan);
    this.state = { ...this.state, setAside };
    this.dismissed.push({ scanId, at });
    return scan;
  }

  /**
   * Pose le compté d'un SKU, à la main : il remplace ce que les lectures
   * avaient donné.
   *
   * @returns `false` si c'est déjà son compté.
   * @throws {InvalidCountError}
   */
  correctCount(sku: string, counted: Counted): boolean {
    this.assertCounting();
    const current = this.countOf(sku);
    if (current.good === counted.good && current.damaged === counted.damaged) {
      return false;
    }
    this.setCount({ ...current, ...counted });
    const own = this.state.lines.filter((line) => line.sku === sku);
    const kept = cartonPiecesWithin(own, piecesOf(counted));
    const cartonPieces = new Map(own.map((line, index) => [line.id, kept[index] ?? 0]));
    this.setCartonPieces((line) => cartonPieces.get(line.id) ?? line.cartonPieces);
    return true;
  }

  /**
   * Rattache une pièce non annoncée à une commande : elle en prend le prix.
   * Rattachée ailleurs ou déclarée hors commande, elle change d'avis.
   *
   * @param item l'article que les achats proposent ; `undefined` : ils ne le proposent pas.
   * @returns `false` si elle y est déjà rattachée.
   */
  attach(sku: string, item: AttachableItem | undefined, lineId: string): boolean {
    const count = this.unexpected(sku);
    if (item?.sku !== sku) {
      throw new OrderItemNotAttachableError(sku);
    }
    const { remaining: _remaining, ...reference } = item;
    if (this.state.lines.some((line) => line.orderItemId === item.orderItemId)) {
      return false;
    }
    const line = { ...reference, id: lineId, expected: 0, attached: true, cartonPieces: 0 };
    this.setCount({ ...count, offOrder: false });
    this.state = { ...this.state, lines: [...this.linesWithoutAttached(sku), line] };
    return true;
  }

  /** @returns `false` si c'est déjà déclaré. */
  declareOffOrder(sku: string): boolean {
    const count = this.unexpected(sku);
    if (count.offOrder) {
      return false;
    }
    this.setCount({ ...count, offOrder: true });
    this.state = { ...this.state, lines: this.linesWithoutAttached(sku) };
    return true;
  }

  /** @returns `false` si c'est déjà son taux. */
  setRate(rate: ExchangeRate): boolean {
    this.assertCounting();
    const held = currenciesOf(this.state).find((currency) => currency.code === rate.currencyCode);
    if (held === undefined) {
      throw new CurrencyNotInReceiptError(rate.currencyCode);
    }
    if (held.rate !== null && rate.equals(ExchangeRate.rehydrate(held.rate))) {
      return false;
    }
    const others = this.state.rates.filter((other) => other.currencyCode !== rate.currencyCode);
    this.state = { ...this.state, rates: [...others, rate.toPersistence()] };
    return true;
  }

  /** Refuse une réception incomplète, avant de rien verrouiller chez les achats. */
  assertReady(): void {
    this.assertCounting();
    assertComplete(this.state);
  }

  /** Valorise chaque ligne reçue et ferme la réception : définitif (§ 5.6). */
  validate(purchase: HeldPurchase, at: Date): ValuedReceipt {
    this.assertReady();
    this.valuation = valuedLines(countedLines(this.state), this.state.rates, purchase);
    this.state = { ...this.state, status: "validated", validatedAt: at };
    return this.valuation;
  }

  toPersistence(): ReceiptSnapshot {
    return this.state;
  }

  /** Les lectures enregistrées par ce geste, à écrire une fois. */
  get newScans(): readonly ReceiptScan[] {
    return this.recorded;
  }

  /** Les lectures écartées par ce geste. */
  get dismissals(): readonly ScanDismissal[] {
    return this.dismissed;
  }

  /** La valeur entrée, si ce geste a validé la réception ; `null` sinon. */
  get valued(): ValuedReceipt | null {
    return this.valuation;
  }

  private add(reading: ScanReading, target: ScanTarget): void {
    for (const { sku, pieces } of target.contents) {
      const count = this.countOf(sku);
      this.setCount({ ...count, [reading.condition]: count[reading.condition] + pieces });
    }
    if (target.kind === "carton") {
      const pieces = new Map(target.contents.map((line) => [line.orderItemId, line.pieces]));
      this.setCartonPieces((line) => line.cartonPieces + (pieces.get(line.orderItemId) ?? 0));
      this.state = { ...this.state, countedCartons: [...this.state.countedCartons, target.id] };
    }
  }

  private countOf(sku: string): ReceiptCount {
    return (
      this.state.counts.find((count) => count.sku === sku) ?? {
        sku,
        good: 0,
        damaged: 0,
        offOrder: false,
      }
    );
  }

  private setCount(count: ReceiptCount): void {
    if (![count.good, count.damaged].every(isCount)) {
      throw new InvalidCountError(count.sku, COUNT_MAX);
    }
    const others = this.state.counts.filter((other) => other.sku !== count.sku);
    this.state = { ...this.state, counts: [...others, count] };
  }

  private setCartonPieces(of: (line: ReceiptLine) => number): void {
    const lines = this.state.lines.map((line) => ({ ...line, cartonPieces: of(line) }));
    this.state = { ...this.state, lines };
  }

  /** Le compté d'un SKU que le conteneur n'annonçait pas. */
  private unexpected(sku: string): ReceiptCount {
    this.assertCounting();
    if (this.state.lines.some((line) => line.sku === sku && !line.attached)) {
      throw new SkuAnnouncedError(sku, this.shipmentReference);
    }
    const count = this.countOf(sku);
    if (piecesOf(count) === 0) {
      throw new NothingCountedError(sku);
    }
    return count;
  }

  private linesWithoutAttached(sku: string): readonly ReceiptLine[] {
    return this.state.lines.filter((line) => line.sku !== sku);
  }

  private assertCounting(): void {
    if (this.state.status !== "counting") {
      throw new ReceiptValidatedError(this.shipmentReference);
    }
  }
}

function isCount(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= COUNT_MAX;
}
