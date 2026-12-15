import type { ReturnSettlement } from "../../../../stock/channels/index.js";
import type { Supplier } from "../../../supplier/domain/entities/supplier.js";
import {
  InvalidRefusalReasonError,
  InvalidReturnedPiecesError,
  InvalidReturnedSkuError,
  ReturnedOrderMismatchError,
  ReturnLineNotFoundError,
  SupplierReturnEmptyError,
  SupplierReturnStateError,
  SupplierReturnTooLongError,
} from "../errors/supplier-return-errors.js";
import type { SupplierCredit } from "../value-objects/supplier-credit.js";
import {
  RETURN_STATUS_WORDS,
  type ReturnLineKey,
  type ReturnPlace,
  type SupplierReturnLine,
  type SupplierReturnReason,
  type SupplierReturnSnapshot,
  type SupplierReturnStatus,
} from "./supplier-return-state.js";

const LINES_MAX = 500;
const PIECES_MAX = 100_000;
const REFUSAL_REASON_MAX_LENGTH = 300;

/** La commande d'où viendraient les pièces. */
export interface OriginOrder {
  readonly id: string;
  readonly reference: string;
  readonly supplierId: string;
  readonly placed: boolean;
}

export interface SupplierReturnDraft {
  readonly id: string;
  readonly reference: string;
  readonly supplier: Supplier;
  readonly order: OriginOrder | null;
  readonly draftedAt: Date;
}

/**
 * **Un retour au fournisseur** (`plan-stock.md`, § 4.8) : des pièces
 * défectueuses ou de trop repartent chez lui.
 *
 * Expédié, ses pièces sont sorties du stock et la valeur de chacune est
 * figée ; rien ne les y ramène. Il se solde une fois, par l'avoir du
 * fournisseur ou par son refus. Le sens des écarts de coût qui en naissent est
 * celui du stock (`CostVariance`).
 */
export class SupplierReturn {
  private constructor(private state: SupplierReturnSnapshot) {}

  /**
   * @throws {SupplierArchivedError} le fournisseur est archivé.
   * @throws {ReturnedOrderMismatchError} la commande est d'un autre, ou n'a jamais été passée.
   */
  static draft(input: SupplierReturnDraft): SupplierReturn {
    const { order, supplier } = input;
    supplier.assertActive();
    if (order !== null && order.supplierId !== supplier.id) {
      throw new ReturnedOrderMismatchError(order.reference, "supplier");
    }
    if (order !== null && !order.placed) {
      throw new ReturnedOrderMismatchError(order.reference, "not_placed");
    }
    return new SupplierReturn({
      id: input.id,
      reference: input.reference,
      supplierId: supplier.id,
      orderId: order?.id ?? null,
      status: "draft",
      draftedAt: input.draftedAt,
      shippedAt: null,
      settledAt: null,
      cancelledAt: null,
      settlement: null,
      lines: [],
    });
  }

  static rehydrate(snapshot: SupplierReturnSnapshot): SupplierReturn {
    return new SupplierReturn(snapshot);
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

  get status(): SupplierReturnStatus {
    return this.state.status;
  }

  get pieces(): number {
    return this.state.lines.reduce((sum, line) => sum + line.pieces, 0);
  }

  /**
   * Pose ce qui repart d'une adresse : une seule ligne par article et par adresse.
   *
   * @returns `false` si rien ne change.
   * @throws {SupplierReturnStateError | SupplierReturnTooLongError}
   * @throws {InvalidReturnedSkuError | InvalidReturnedPiecesError}
   */
  setLine(
    input: { readonly sku: string; readonly pieces: number; readonly reason: SupplierReturnReason },
    place: ReturnPlace,
  ): boolean {
    this.assertIs("draft");
    const sku = returnedSku(input.sku);
    const pieces = returnedPieces(input.pieces);
    const { reason } = input;
    const { lines } = this.state;
    const current = lines.find((line) => isAt(line, { ...place, sku }));
    if (current?.pieces === pieces && current.reason === reason) {
      return false;
    }
    if (current === undefined && lines.length >= LINES_MAX) {
      throw new SupplierReturnTooLongError(this.reference, LINES_MAX);
    }
    const position = current?.position ?? Math.max(0, ...lines.map((line) => line.position)) + 1;
    const line = { ...place, sku, pieces, reason, position, valueMillicents: null };
    this.state = {
      ...this.state,
      lines:
        current === undefined
          ? [...lines, line]
          : lines.map((other) => (other === current ? line : other)),
    };
    return true;
  }

  /** @returns la ligne retirée. @throws {ReturnLineNotFoundError | SupplierReturnStateError} */
  removeLine(key: ReturnLineKey): SupplierReturnLine {
    this.assertIs("draft");
    const line = this.state.lines.find((candidate) => isAt(candidate, key));
    if (line === undefined) {
      throw new ReturnLineNotFoundError(this.reference, key.sku);
    }
    this.state = { ...this.state, lines: this.state.lines.filter((other) => other !== line) };
    return line;
  }

  /**
   * Ce qui doit sortir du stock, dans l'ordre des lignes.
   *
   * @throws {SupplierReturnStateError | SupplierReturnEmptyError}
   */
  linesToShip(): readonly SupplierReturnLine[] {
    this.assertIs("draft");
    if (this.state.lines.length === 0) {
      throw new SupplierReturnEmptyError(this.reference);
    }
    return this.state.lines;
  }

  /** @param values la valeur sortie de chaque ligne, dans l'ordre de {@link linesToShip}. */
  ship(values: readonly bigint[], at: Date): void {
    const lines = this.linesToShip().map((line, index) => ({
      ...line,
      valueMillicents: values[index] ?? null,
    }));
    this.state = { ...this.state, lines, status: "shipped", shippedAt: at };
  }

  /** @throws {SupplierReturnStateError} il n'est pas expédié, ou déjà soldé. */
  assertShipped(): void {
    this.assertIs("shipped");
  }

  /** Le fournisseur a rendu un avoir. @throws {SupplierReturnStateError} */
  creditWith(credit: SupplierCredit, settlement: ReturnSettlement, at: Date): void {
    this.assertIs("shipped");
    this.state = {
      ...this.state,
      status: "settled",
      settledAt: at,
      settlement: { outcome: "credited", credit: credit.settled(settlement) },
    };
  }

  /**
   * Le fournisseur ne rend rien : toute la valeur sortie est perdue.
   *
   * @throws {SupplierReturnStateError | InvalidRefusalReasonError}
   */
  refuse(reason: string, at: Date): void {
    this.assertIs("shipped");
    const refusalReason = reason.trim();
    if (refusalReason.length === 0 || refusalReason.length > REFUSAL_REASON_MAX_LENGTH) {
      throw new InvalidRefusalReasonError(REFUSAL_REASON_MAX_LENGTH);
    }
    const settlement = { outcome: "refused", refusalReason } as const;
    this.state = { ...this.state, status: "settled", settledAt: at, settlement };
  }

  /** Abandonne le brouillon. @returns `false` s'il l'était déjà. @throws {SupplierReturnStateError} */
  cancel(at: Date): boolean {
    if (this.state.status === "cancelled") {
      return false;
    }
    this.assertIs("draft");
    this.state = { ...this.state, status: "cancelled", cancelledAt: at };
    return true;
  }

  toPersistence(): SupplierReturnSnapshot {
    return this.state;
  }

  private assertIs(expected: "draft" | "shipped"): void {
    const { status } = this.state;
    if (status !== expected) {
      throw new SupplierReturnStateError(this.reference, RETURN_STATUS_WORDS[status], expected);
    }
  }
}

function isAt(line: ReturnLineKey, key: ReturnLineKey): boolean {
  return line.sku === key.sku && line.locationId === key.locationId && line.binId === key.binId;
}

function returnedSku(value: string): string {
  const sku = value.trim();
  if (sku.length === 0 || /\s/u.test(sku)) {
    throw new InvalidReturnedSkuError();
  }
  return sku;
}

function returnedPieces(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > PIECES_MAX) {
    throw new InvalidReturnedPiecesError(value, PIECES_MAX);
  }
  return value;
}
