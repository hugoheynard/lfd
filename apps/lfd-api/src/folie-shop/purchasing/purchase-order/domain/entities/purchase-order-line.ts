import { assertOrderable, type SkuStanding } from "../../../shared/domain/orderable-skus.js";
import type { SupplierPack } from "../../../supplier-pack/domain/entities/supplier-pack.js";
import {
  InvalidOrderQuantityError,
  InvalidReducedQuantityError,
  InvalidUnitPriceError,
  OrderLineBelowShippedError,
  OrderLineNotReducedError,
  SkuNotInLineError,
} from "../errors/purchase-order-errors.js";

/** Les bornes d'une ligne : elles gardent un total de commande entier et sûr en JavaScript. */
export const LINE_PIECES_MAX = 100_000;
export const PACK_COUNT_MAX = 10_000;
/** En unité mineure : un million de dollars, ou cent millions de yens, la pièce. */
export const UNIT_PRICE_MAX = 100_000_000;

/** La ligne développée en pièces d'un SKU : c'est elle que les conteneurs et la réception compteront. */
export interface PurchaseOrderItem {
  readonly id: string;
  readonly sku: string;
  readonly pieces: number;
}

/**
 * Une ligne telle qu'on l'a commandée : en pièces d'un SKU (`packId` à
 * `null`), ou en cartons. Le prix est par pièce, dans la devise de la
 * commande, en unité mineure ; `null` : pas encore posé.
 */
export interface PurchaseOrderLine {
  readonly id: string;
  /** L'ordre d'ajout, à partir de 1. */
  readonly position: number;
  readonly packId: string | null;
  readonly packCount: number | null;
  readonly unitPriceMinor: number | null;
  readonly items: readonly PurchaseOrderItem[];
}

/** Une ligne en pièces d'un SKU. */
export interface PieceLineInput {
  readonly lineId: string;
  readonly itemId: string;
  readonly sku: string;
  readonly pieces: number;
  readonly standings: ReadonlyMap<string, SkuStanding>;
}

/** Une ligne en cartons ; `nextItemId` donne l'identifiant de chaque SKU développé. */
export interface PackLineInput {
  readonly lineId: string;
  readonly nextItemId: () => string;
  readonly pack: SupplierPack;
  readonly packCount: number;
  readonly standings: ReadonlyMap<string, SkuStanding>;
}

/** @throws {InvalidOrderQuantityError | UnknownSkuError | DiscontinuedSkuError} */
export function pieceLine(input: PieceLineInput, position: number): PurchaseOrderLine {
  const sku = input.sku.trim();
  assertOrderable([sku], input.standings);
  return {
    id: input.lineId,
    position,
    packId: null,
    packCount: null,
    unitPriceMinor: null,
    items: [
      { id: input.itemId, sku, pieces: bounded("La quantité", input.pieces, LINE_PIECES_MAX) },
    ],
  };
}

/**
 * Développe le carton en pièces par SKU, au moment de la commande : le
 * contenu commandé est celui-là, quoi qu'il arrive au carton ensuite.
 *
 * @throws {SupplierPackArchivedError} le carton est archivé.
 * @throws {InvalidOrderQuantityError | UnknownSkuError | DiscontinuedSkuError}
 */
export function packLine(input: PackLineInput, position: number): PurchaseOrderLine {
  input.pack.assertActive();
  const packCount = bounded("Le nombre de cartons", input.packCount, PACK_COUNT_MAX);
  assertOrderable(
    input.pack.lines.map((line) => line.sku),
    input.standings,
  );
  bounded("Le total de pièces de la ligne", input.pack.piecesPerPack * packCount, LINE_PIECES_MAX);
  return {
    id: input.lineId,
    position,
    packId: input.pack.id,
    packCount,
    unitPriceMinor: null,
    items: input.pack.lines.map((line) => ({
      id: input.nextItemId(),
      sku: line.sku,
      pieces: line.pieces * packCount,
    })),
  };
}

/** @throws {InvalidUnitPriceError} un prix négatif, fractionnaire ou hors borne. */
export function unitPrice(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > UNIT_PRICE_MAX) {
    throw new InvalidUnitPriceError(value, UNIT_PRICE_MAX);
  }
  return value;
}

/** « Le fournisseur ne livrera que 80 » : la quantité d'un SKU d'une ligne passée, en pièces. */
export interface LineReduction {
  readonly sku: string;
  readonly pieces: number;
  /** Les pièces de chaque article de commande déjà mises en conteneur, par identifiant. */
  readonly shipped: ReadonlyMap<string, number>;
}

/**
 * La ligne avec moins de pièces d'un SKU ; zéro : il ne viendra pas du tout.
 *
 * @returns `null` si c'est déjà sa quantité.
 * @throws {SkuNotInLineError | InvalidReducedQuantityError}
 * @throws {OrderLineNotReducedError} la quantité monterait.
 * @throws {OrderLineBelowShippedError} elle descendrait sous ce qui est en conteneur.
 */
export function reducedLine(
  line: PurchaseOrderLine,
  reduction: LineReduction,
): { readonly line: PurchaseOrderLine; readonly from: number } | null {
  const { sku, pieces, shipped } = reduction;
  const item = line.items.find((candidate) => candidate.sku === sku);
  if (item === undefined) {
    throw new SkuNotInLineError(sku);
  }
  if (!Number.isInteger(pieces) || pieces < 0) {
    throw new InvalidReducedQuantityError(pieces);
  }
  if (pieces === item.pieces) {
    return null;
  }
  if (pieces > item.pieces) {
    throw new OrderLineNotReducedError(sku, item.pieces);
  }
  const inShipments = shipped.get(item.id) ?? 0;
  if (pieces < inShipments) {
    throw new OrderLineBelowShippedError(sku, pieces, inShipments);
  }
  const items = line.items.map((candidate) =>
    candidate.id === item.id ? { ...candidate, pieces } : candidate,
  );
  return { line: { ...line, items }, from: item.pieces };
}

/** Les pièces d'une ligne, tous SKU confondus. */
export function linePieces(line: PurchaseOrderLine): number {
  return line.items.reduce((sum, item) => sum + item.pieces, 0);
}

function bounded(what: string, value: number, max: number): number {
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new InvalidOrderQuantityError(what, value, max);
  }
  return value;
}
