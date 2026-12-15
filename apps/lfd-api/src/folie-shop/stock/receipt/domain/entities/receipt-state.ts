import type { AnnouncedShipment, OrderItemReference } from "../../../channels/purchasing/index.js";
import {
  ExchangeRateMissingError,
  NothingReceivedError,
  ScansSetAsideError,
  ShipmentNotReceivableError,
  UnexpectedItemsPendingError,
} from "../errors/receipt-errors.js";
import { imputeToLines, type Counted } from "../services/receipt-imputation.js";
import { EURO, type ExchangeRateSnapshot } from "../value-objects/exchange-rate.js";
import type { SetAsideScan } from "./receipt-scan.js";

export const RECEIPT_STATUSES = ["counting", "validated"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

/** Une ligne : un article de commande, annoncé par le conteneur ou rattaché. */
export interface ReceiptLine extends OrderItemReference {
  readonly id: string;
  /** Zéro pour une ligne rattachée : le conteneur ne l'annonçait pas. */
  readonly expected: number;
  readonly attached: boolean;
  readonly cartonPieces: number;
}

/** Le compté d'un SKU. `offOrder` : déclaré hors commande. */
export interface ReceiptCount extends Counted {
  readonly sku: string;
  readonly offOrder: boolean;
}

export interface ReceiptSnapshot {
  readonly id: string;
  readonly shipmentId: string;
  readonly shipmentReference: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly status: ReceiptStatus;
  readonly openedAt: Date;
  readonly validatedAt: Date | null;
  /** Dans l'ordre de passage des commandes, les rattachées à la fin. */
  readonly lines: readonly ReceiptLine[];
  readonly counts: readonly ReceiptCount[];
  readonly rates: readonly ExchangeRateSnapshot[];
  /** Les cartons de la liste de colisage déjà comptés. */
  readonly countedCartons: readonly string[];
  readonly setAside: readonly SetAsideScan[];
}

/** Une ligne et le compté qui lui revient. */
export type CountedLine = ReceiptLine & Counted;

/** Ce qu'il faut pour ouvrir une réception. */
export interface ReceiptOpening {
  readonly id: string;
  readonly shipment: AnnouncedShipment;
  readonly binId: string;
  readonly openedAt: Date;
  readonly nextId: () => string;
}

/** @throws {ShipmentNotReceivableError} le conteneur n'est pas arrivé, ou est déjà reçu. */
export function openedReceipt(input: ReceiptOpening): ReceiptSnapshot {
  const { shipment } = input;
  if (!shipment.awaitsReceipt) {
    throw new ShipmentNotReceivableError(shipment.reference, shipment.stateLabel);
  }
  return {
    id: input.id,
    shipmentId: shipment.id,
    shipmentReference: shipment.reference,
    warehouseId: shipment.warehouseId,
    binId: input.binId,
    status: "counting",
    openedAt: input.openedAt,
    validatedAt: null,
    lines: shipment.lines.map(({ pieces, ...item }) => ({
      ...item,
      id: input.nextId(),
      expected: pieces,
      attached: false,
      cartonPieces: 0,
    })),
    counts: [],
    rates: [],
    countedCartons: [],
    setAside: [],
  };
}

/** Les lignes et leur compté imputé. */
export function countedLines(state: ReceiptSnapshot): readonly CountedLine[] {
  const counts = new Map(state.counts.map((count) => [count.sku, count]));
  const imputed = imputeToLines(state.lines, counts);
  return state.lines.map((line) => ({
    ...line,
    ...(imputed.get(line.id) ?? { good: 0, damaged: 0 }),
  }));
}

/** Les SKU comptés sans ligne : déclarés hors commande, ou encore à traiter. */
export function countsWithoutLine(state: ReceiptSnapshot): readonly ReceiptCount[] {
  const lined = new Set(state.lines.map((line) => line.sku));
  return state.counts.filter((count) => piecesOf(count) > 0 && !lined.has(count.sku));
}

/** Les devises des lignes, hors euro, et leur taux s'il est saisi. */
export function currenciesOf(
  state: ReceiptSnapshot,
): readonly { readonly code: string; readonly rate: ExchangeRateSnapshot | null }[] {
  const codes = new Set(state.lines.map((line) => line.currencyCode));
  codes.delete(EURO);
  return [...codes].sort().map((code) => ({
    code,
    rate: state.rates.find((rate) => rate.currencyCode === code) ?? null,
  }));
}

/** Les devises dont il faut encore le taux : celles des lignes qui ont reçu des pièces. */
export function missingRates(state: ReceiptSnapshot): readonly string[] {
  const received = new Set(
    countedLines(state)
      .filter((line) => piecesOf(line) > 0)
      .map((line) => line.currencyCode),
  );
  return currenciesOf(state)
    .filter(({ code, rate }) => received.has(code) && rate === null)
    .map(({ code }) => code);
}

/**
 * Refuse de valider une réception incomplète (§ 5.6).
 *
 * @throws {ScansSetAsideError} une lecture n'a désigné aucun article.
 * @throws {UnexpectedItemsPendingError} une pièce n'est ni rattachée ni déclarée.
 * @throws {NothingReceivedError} rien n'est compté.
 * @throws {ExchangeRateMissingError} une devise reçue n'a pas son taux.
 */
export function assertComplete(state: ReceiptSnapshot): void {
  if (state.setAside.length > 0) {
    throw new ScansSetAsideError(state.setAside.map((scan) => scan.code));
  }
  const pending = countsWithoutLine(state).filter((count) => !count.offOrder);
  if (pending.length > 0) {
    throw new UnexpectedItemsPendingError(pending.map((count) => count.sku));
  }
  if (state.counts.every((count) => piecesOf(count) === 0)) {
    throw new NothingReceivedError(state.shipmentReference);
  }
  const missing = missingRates(state);
  if (missing.length > 0) {
    throw new ExchangeRateMissingError(missing);
  }
}

export function piecesOf(counted: Counted): number {
  return counted.good + counted.damaged;
}
