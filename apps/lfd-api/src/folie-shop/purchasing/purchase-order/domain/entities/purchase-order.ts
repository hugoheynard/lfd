import { addDays } from "@lfd/contracts";

import type { Supplier } from "../../../supplier/domain/entities/supplier.js";
import {
  DestinationNotWarehouseError,
  PackOfAnotherSupplierError,
  PurchaseOrderEmptyError,
  PurchaseOrderEndedError,
  PurchaseOrderInShipmentError,
  PurchaseOrderLineNotFoundError,
  PurchaseOrderNotDraftError,
  PurchaseOrderNotPlacedError,
  PurchaseOrderTooLongError,
  PurchaseOrderUnpricedError,
} from "../errors/purchase-order-errors.js";
import { arrivalDay, supplierOrderReference } from "../value-objects/order-values.js";
import {
  linePieces,
  packLine,
  pieceLine,
  reducedLine,
  unitPrice,
  type LineReduction,
  type PackLineInput,
  type PieceLineInput,
  type PurchaseOrderLine,
} from "./purchase-order-line.js";

export type PurchaseOrderStatus = "draft" | "placed" | "cancelled" | "closed";

const LINES_MAX = 200;

/** La commande à plat : ce que l'adaptateur écrit, et ce dont il la reconstitue. */
export interface PurchaseOrderSnapshot {
  readonly id: string;
  readonly reference: string;
  readonly supplierId: string;
  readonly supplierReference: string | null;
  readonly currencyCode: string;
  readonly destinationLocationId: string;
  /** Le jour de Paris, `AAAA-MM-JJ`. */
  readonly estimatedArrivalOn: string;
  readonly status: PurchaseOrderStatus;
  readonly draftedAt: Date;
  readonly placedAt: Date | null;
  /** La saison qu'elle sert ; `null` : aucune. */
  readonly seasonId: string | null;
  readonly lines: readonly PurchaseOrderLine[];
}

/** Ce qu'il faut pour commencer une commande. */
export interface PurchaseOrderDraft {
  readonly id: string;
  readonly reference: string;
  readonly supplier: Supplier;
  /** L'entrepôt de destination, et son nom s'il est un entrepôt en service (`null` sinon). */
  readonly destination: { readonly id: string; readonly name: string | null };
  /** `null` : le jour du brouillon plus les délais du fournisseur. */
  readonly estimatedArrivalOn: string | null;
  readonly supplierReference: string | null;
  /** Absente ou `null` : aucune. */
  readonly seasonId?: string | null;
  /** Le jour de Paris du brouillon. */
  readonly today: string;
  readonly draftedAt: Date;
}

/**
 * **Une commande fournisseur** (`plan-stock.md`, § 4.3) : ce qu'on attend
 * d'un fournisseur, dans quel entrepôt, pour quand. C'est ce qui donne un à
 * venir par entrepôt avant que la marchandise soit en conteneur.
 *
 * ```
 * draft ──passer──▶ placed ──solder, ou tout est reçu──▶ closed
 *   └──abandonner──▶ cancelled ◀──annuler──┘
 * ```
 *
 * Les lignes et leurs prix ne bougent qu'en brouillon, sauf une quantité
 * qu'on réduit une fois la commande passée ; la base refuse le reste. La devise est copiée du fournisseur au brouillon et ne change plus.
 */
export class PurchaseOrder {
  private constructor(
    private state: Omit<PurchaseOrderSnapshot, "lines">,
    private currentLines: PurchaseOrderLine[],
  ) {}

  /**
   * @throws {SupplierArchivedError} le fournisseur est archivé.
   * @throws {DestinationNotWarehouseError} la destination n'est pas un entrepôt en service.
   * @throws {InvalidEstimatedArrivalError | InvalidSupplierOrderReferenceError}
   */
  static draft(input: PurchaseOrderDraft): PurchaseOrder {
    input.supplier.assertActive();
    if (input.destination.name === null) {
      throw new DestinationNotWarehouseError(input.destination.id);
    }
    const estimated = input.estimatedArrivalOn ?? addDays(input.today, input.supplier.leadDays);
    return new PurchaseOrder(
      {
        id: input.id,
        reference: input.reference,
        supplierId: input.supplier.id,
        supplierReference: supplierOrderReference(input.supplierReference),
        currencyCode: input.supplier.currency.code,
        destinationLocationId: input.destination.id,
        estimatedArrivalOn: arrivalDay(estimated),
        status: "draft",
        draftedAt: input.draftedAt,
        placedAt: null,
        seasonId: input.seasonId ?? null,
      },
      [],
    );
  }

  static rehydrate(snapshot: PurchaseOrderSnapshot): PurchaseOrder {
    const { lines, ...state } = snapshot;
    return new PurchaseOrder(state, [...lines]);
  }

  get id(): string {
    return this.state.id;
  }

  get reference(): string {
    return this.state.reference;
  }

  get supplierId(): string {
    return this.state.supplierId;
  }

  /** La devise de ses prix, copiée du fournisseur au brouillon. */
  get currencyCode(): string {
    return this.state.currencyCode;
  }

  get status(): PurchaseOrderStatus {
    return this.state.status;
  }

  get estimatedArrivalOn(): string {
    return this.state.estimatedArrivalOn;
  }

  get supplierReference(): string | null {
    return this.state.supplierReference;
  }

  get seasonId(): string | null {
    return this.state.seasonId;
  }

  get lines(): readonly PurchaseOrderLine[] {
    return this.currentLines;
  }

  /** Les pièces commandées, toutes lignes développées. */
  get pieces(): number {
    return this.currentLines.reduce((sum, line) => sum + linePieces(line), 0);
  }

  /** Ajoute une ligne en pièces d'un SKU, au brouillon. */
  addPieceLine(input: PieceLineInput): PurchaseOrderLine {
    return this.append(pieceLine(input, this.nextPosition()));
  }

  /**
   * Ajoute une ligne en cartons, développée en pièces par SKU, au brouillon.
   *
   * @throws {PackOfAnotherSupplierError} le carton est celui d'un autre fournisseur.
   */
  addPackLine(input: PackLineInput): PurchaseOrderLine {
    if (input.pack.supplierId !== this.state.supplierId) {
      throw new PackOfAnotherSupplierError(input.pack.reference, this.reference);
    }
    return this.append(packLine(input, this.nextPosition()));
  }

  /** @throws {PurchaseOrderLineNotFoundError} la ligne n'est pas dans la commande. */
  removeLine(lineId: string): void {
    this.assertDraft();
    this.requireLine(lineId);
    this.currentLines = this.currentLines.filter((line) => line.id !== lineId);
  }

  /**
   * Pose le prix unitaire d'une ligne, au brouillon.
   *
   * @returns `false` si c'est déjà son prix.
   */
  priceLine(lineId: string, unitPriceMinor: number): boolean {
    this.assertDraft();
    const line = this.requireLine(lineId);
    const price = unitPrice(unitPriceMinor);
    if (line.unitPriceMinor === price) {
      return false;
    }
    this.currentLines = this.currentLines.map((candidate) =>
      candidate.id === lineId ? { ...candidate, unitPriceMinor: price } : candidate,
    );
    return true;
  }

  /**
   * Réduit la quantité d'un SKU d'une ligne, une fois la commande passée.
   *
   * @returns l'ancienne quantité, ou `null` si rien ne change.
   * @throws {PurchaseOrderNotPlacedError} un brouillon se corrige ligne à ligne.
   */
  reduceLine(lineId: string, reduction: LineReduction): number | null {
    this.assertPlaced("ses lignes se corrigent librement");
    const reduced = reducedLine(this.requireLine(lineId), reduction);
    if (reduced === null) {
      return null;
    }
    this.currentLines = this.currentLines.map((line) => (line.id === lineId ? reduced.line : line));
    return reduced.from;
  }

  /**
   * Rattache le brouillon à une saison ; `null` l'en détache.
   *
   * @returns `false` si c'est déjà la sienne.
   */
  assignSeason(seasonId: string | null): boolean {
    this.assertDraft();
    if (seasonId === this.state.seasonId) {
      return false;
    }
    this.state = { ...this.state, seasonId };
    return true;
  }

  /** @returns `false` si c'est déjà la date. */
  changeEstimatedArrival(day: string): boolean {
    this.assertOpen();
    const next = arrivalDay(day);
    if (next === this.state.estimatedArrivalOn) {
      return false;
    }
    this.state = { ...this.state, estimatedArrivalOn: next };
    return true;
  }

  /** @returns `false` si c'est déjà la référence. */
  changeSupplierReference(value: string | null): boolean {
    this.assertOpen();
    const next = supplierOrderReference(value);
    if (next === this.state.supplierReference) {
      return false;
    }
    this.state = { ...this.state, supplierReference: next };
    return true;
  }

  /**
   * Passe la commande : ses lignes se figent.
   *
   * @returns `false` si elle est déjà passée.
   * @throws {PurchaseOrderEmptyError | PurchaseOrderUnpricedError}
   */
  place(at: Date): boolean {
    this.assertOpen();
    if (this.state.status === "placed") {
      return false;
    }
    if (this.currentLines.length === 0) {
      throw new PurchaseOrderEmptyError(this.reference);
    }
    const unpriced = this.currentLines.filter((line) => line.unitPriceMinor === null).length;
    if (unpriced > 0) {
      throw new PurchaseOrderUnpricedError(this.reference, unpriced);
    }
    this.state = { ...this.state, status: "placed", placedAt: at };
    return true;
  }

  /**
   * Abandonne un brouillon, ou annule une commande passée que rien n'emporte.
   *
   * @param carriedBy les références des conteneurs qui emportent une de ses lignes.
   * @returns `false` si elle est déjà annulée.
   * @throws {PurchaseOrderInShipmentError} un conteneur emporte une de ses lignes.
   */
  cancel(carriedBy: readonly string[] = []): boolean {
    if (this.state.status === "cancelled") {
      return false;
    }
    this.assertOpen();
    if (carriedBy.length > 0) {
      throw new PurchaseOrderInShipmentError(this.reference, carriedBy);
    }
    this.state = { ...this.state, status: "cancelled" };
    return true;
  }

  /**
   * Solde une commande passée : ce qui n'est pas venu sort de l'à venir.
   *
   * @returns `false` si elle est déjà soldée.
   * @throws {PurchaseOrderNotPlacedError} un brouillon ne se solde pas.
   */
  close(): boolean {
    if (this.state.status === "closed") {
      return false;
    }
    this.assertPlaced("elle ne se solde pas");
    this.state = { ...this.state, status: "closed" };
    return true;
  }

  /**
   * Solde une commande passée dont tout est arrivé ; un surplus reçu d'un
   * article ne remplace pas ce qui manque d'un autre.
   *
   * @param received les pièces reçues de chaque article, toutes réceptions confondues.
   * @returns `false` s'il reste à recevoir, ou si elle n'est plus en cours.
   */
  closeIfReceived(received: ReadonlyMap<string, number>): boolean {
    const items = this.currentLines.flatMap((line) => line.items);
    const complete = items.every((item) => (received.get(item.id) ?? 0) >= item.pieces);
    return this.state.status === "placed" && complete ? this.close() : false;
  }

  toPersistence(): PurchaseOrderSnapshot {
    return { ...this.state, lines: this.currentLines };
  }

  private append(line: PurchaseOrderLine): PurchaseOrderLine {
    this.currentLines = [...this.currentLines, line];
    return line;
  }

  private nextPosition(): number {
    this.assertDraft();
    if (this.currentLines.length >= LINES_MAX) {
      throw new PurchaseOrderTooLongError(this.reference, LINES_MAX);
    }
    return Math.max(0, ...this.currentLines.map((line) => line.position)) + 1;
  }

  private requireLine(lineId: string): PurchaseOrderLine {
    const line = this.currentLines.find((candidate) => candidate.id === lineId);
    if (line === undefined) {
      throw new PurchaseOrderLineNotFoundError(this.reference, lineId);
    }
    return line;
  }

  private assertDraft(): void {
    this.assertOpen();
    if (this.state.status !== "draft") {
      throw new PurchaseOrderNotDraftError(this.reference);
    }
  }

  private assertPlaced(because: string): void {
    this.assertOpen();
    if (this.state.status !== "placed") {
      throw new PurchaseOrderNotPlacedError(this.reference, because);
    }
  }

  private assertOpen(): void {
    const status = this.state.status;
    if (status === "cancelled" || status === "closed") {
      throw new PurchaseOrderEndedError(this.reference, status);
    }
  }
}
