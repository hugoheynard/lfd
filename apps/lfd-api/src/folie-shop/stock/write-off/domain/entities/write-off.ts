import { InvalidStockQuantityError } from "../../../ledger/domain/errors/ledger-errors.js";
import { itemRef, STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { shelfKey } from "../../../shelf/domain/shelf-book.js";
import {
  DuplicateWriteOffLineError,
  EmptyWriteOffError,
  OwnWriteOffApprovalError,
  TransitWriteOffError,
  WriteOffDecidedError,
  WriteOffNoteMissingError,
  WriteOffRejectionReasonError,
} from "../errors/write-off-errors.js";

export const WRITE_OFF_REASONS = ["damaged", "stolen", "lost", "sample", "other"] as const;
export type WriteOffReason = (typeof WRITE_OFF_REASONS)[number];

export const WRITE_OFF_STATUSES = ["pending_approval", "posted", "rejected"] as const;
export type WriteOffStatus = (typeof WRITE_OFF_STATUSES)[number];

const TEXT_MAX_LENGTH = 500;

export interface WriteOffLine {
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
  readonly quantity: number;
}

/** La perte à plat. */
export interface WriteOffSnapshot {
  readonly id: string;
  readonly reference: string;
  readonly locationId: string;
  readonly reason: WriteOffReason;
  readonly note: string | null;
  readonly status: WriteOffStatus;
  readonly lines: readonly WriteOffLine[];
  readonly declaredBy: string;
  readonly declaredAt: Date;
  /** Quand elle est sortie du stock. */
  readonly postedAt: Date | null;
  /** Qui l'a approuvée ; `null` sous le seuil. */
  readonly approvedBy: string | null;
  readonly rejectedAt: Date | null;
  readonly rejectedBy: string | null;
  readonly rejectionReason: string | null;
}

export interface WriteOffDeclaration {
  readonly id: string;
  readonly reference: string;
  readonly location: StockLocation;
  /** L'entrepôt qui héberge l'en-ligne, à qui sont ses adresses ; sinon `null`. */
  readonly host: StockLocation | null;
  readonly reason: WriteOffReason;
  readonly note: string | null;
  readonly lines: readonly Omit<WriteOffLine, "binCode">[];
  readonly needsApproval: boolean;
  readonly by: string;
  readonly at: Date;
}

/**
 * **Une perte** (`plan-stock.md`, § 5.8) : des pièces cassées, volées,
 * égarées, données en échantillon. Sous le seuil d'approbation elle est
 * écrite aussitôt ; au-dessus, elle attend une autre personne, et rien n'est
 * sorti tant qu'elle n'a pas dit oui.
 */
export class WriteOff {
  private constructor(private state: WriteOffSnapshot) {}

  /**
   * @throws {TransitWriteOffError | StockLocationNotActiveError | StockBinNotFoundError}
   * @throws {EmptyWriteOffError | DuplicateWriteOffLineError | WriteOffNoteMissingError}
   * @throws {InvalidItemRefError | InvalidStockQuantityError}
   */
  static declare(input: WriteOffDeclaration): WriteOff {
    const { location, host } = input;
    if (location.kind === "transit") {
      throw new TransitWriteOffError(location.name);
    }
    const bins = (location.kind === "online" ? host : location)?.bins ?? [];
    return new WriteOff({
      id: input.id,
      reference: input.reference,
      locationId: location.id,
      reason: input.reason,
      note: checkedNote(input.reason, input.note),
      status: input.needsApproval ? "pending_approval" : "posted",
      lines: checkedLines(input.lines).map((line) => {
        location.assertHolds(line.binId, host);
        const binCode = bins.find((bin) => bin.id === line.binId)?.code ?? line.binId;
        return { ...line, binCode };
      }),
      declaredBy: input.by,
      declaredAt: input.at,
      postedAt: input.needsApproval ? null : input.at,
      approvedBy: null,
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
    });
  }

  static rehydrate(snapshot: WriteOffSnapshot): WriteOff {
    return new WriteOff(snapshot);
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
  get status(): WriteOffStatus {
    return this.state.status;
  }
  get lines(): readonly WriteOffLine[] {
    return this.state.lines;
  }
  get pieces(): number {
    return this.state.lines.reduce((sum, line) => sum + line.quantity, 0);
  }

  /** @throws {WriteOffDecidedError | OwnWriteOffApprovalError} */
  approve(by: string, at: Date): void {
    this.assertPending();
    if (by === this.state.declaredBy) {
      throw new OwnWriteOffApprovalError(this.reference);
    }
    this.state = { ...this.state, status: "posted", postedAt: at, approvedBy: by };
  }

  /** @returns le motif gardé. @throws {WriteOffDecidedError | WriteOffRejectionReasonError} */
  reject(reason: string, by: string, at: Date): string {
    this.assertPending();
    const rejectionReason = reason.trim();
    if (rejectionReason.length === 0 || rejectionReason.length > TEXT_MAX_LENGTH) {
      throw new WriteOffRejectionReasonError(this.reference);
    }
    const decision = { rejectedAt: at, rejectedBy: by, rejectionReason };
    this.state = { ...this.state, status: "rejected", ...decision };
    return rejectionReason;
  }

  toPersistence(): WriteOffSnapshot {
    return this.state;
  }

  private assertPending(): void {
    if (this.state.status !== "pending_approval") {
      const word = this.state.status === "posted" ? "écrite" : "refusée";
      throw new WriteOffDecidedError(this.reference, word);
    }
  }
}

function checkedLines<T extends Omit<WriteOffLine, "binCode">>(lines: readonly T[]): readonly T[] {
  if (lines.length === 0) {
    throw new EmptyWriteOffError();
  }
  const seen = new Set<string>();
  for (const { binId, sku, quantity } of lines) {
    itemRef(sku);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > STOCK_QUANTITY_MAX) {
      throw new InvalidStockQuantityError(sku, quantity);
    }
    if (seen.has(shelfKey(binId, sku))) {
      throw new DuplicateWriteOffLineError(sku);
    }
    seen.add(shelfKey(binId, sku));
  }
  return lines;
}

/** Facultative, sauf pour « autre » : un motif fourre-tout sans explication ne dit rien. */
function checkedNote(reason: WriteOffReason, input: string | null): string | null {
  const note = input?.trim() ?? "";
  if (note.length > TEXT_MAX_LENGTH || (reason === "other" && note.length === 0)) {
    throw new WriteOffNoteMissingError();
  }
  return note.length === 0 ? null : note;
}
