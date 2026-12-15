import type { ReceivedPriceGap } from "../../../../stock/channels/index.js";
import {
  LINE_PIECES_MAX,
  unitPrice,
} from "../../../purchase-order/domain/entities/purchase-order-line.js";
import { CurrencyCode } from "../../../shared/domain/currency-code.js";
import type { Supplier } from "../../../supplier/domain/entities/supplier.js";
import {
  InvalidGapReasonError,
  InvalidInvoicedPiecesError,
  InvoiceCurrencyMismatchError,
  InvoicedOrderNotPlacedError,
  InvoiceGapChangedError,
  InvoiceLineNotFoundError,
  InvoiceOfAnotherSupplierError,
  SupplierInvoiceClosedError,
  SupplierInvoiceEmptyError,
  SupplierInvoiceTooLongError,
} from "../errors/supplier-invoice-errors.js";
import { lineGaps, type InvoiceFigures } from "../services/invoice-figures.js";
import type { InvoiceGapKind } from "../services/invoice-gaps.js";
import { settleLines } from "../services/settle-invoice.js";
import { invoiceDay, invoiceNumber } from "../value-objects/invoice-values.js";
import type { InvoiceableItem, SupplierInvoiceLine } from "./invoice-line.js";

export const SUPPLIER_INVOICE_STATUSES = ["draft", "validated", "cancelled"] as const;
export type SupplierInvoiceStatus = (typeof SUPPLIER_INVOICE_STATUSES)[number];

const STATUS_WORDS: Readonly<Record<SupplierInvoiceStatus, string>> = {
  draft: "en brouillon",
  validated: "validée",
  cancelled: "annulée",
};
const LINES_MAX = 500;
const REASON_MAX_LENGTH = 300;

export interface SupplierInvoiceSnapshot {
  readonly id: string;
  readonly supplierId: string;
  readonly number: string;
  /** Le jour que porte la facture, `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly currencyCode: string;
  readonly status: SupplierInvoiceStatus;
  readonly draftedAt: Date;
  readonly validatedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly lines: readonly SupplierInvoiceLine[];
}

export interface SupplierInvoiceDraft {
  readonly id: string;
  readonly supplier: Supplier;
  readonly number: string;
  readonly issuedOn: string;
  readonly currencyCode: string;
  /** Le jour de Paris du geste. */
  readonly today: string;
  readonly draftedAt: Date;
}

/** Un écart qu'on accepte : lequel, sur combien de pièces on l'a lu, et pourquoi. */
export interface GapAcceptance {
  readonly kind: InvoiceGapKind;
  readonly pieces: number;
  readonly reason: string;
  readonly at: Date;
}

/**
 * **Une facture fournisseur** (`plan-stock.md`, § 4.7) : ce que le fournisseur
 * nous demande, rapproché de ce qu'on a commandé et reçu.
 *
 * Elle ne se valide que si chaque écart est nul ou accepté avec un motif. Une
 * acceptation vaut pour l'écart tel qu'on l'a lu : s'il change avant la
 * validation (des pièces arrivent, une autre facture se valide), elle est
 * redemandée. Elle ne paie rien ; validée, elle ne change plus.
 */
export class SupplierInvoice {
  private constructor(private state: SupplierInvoiceSnapshot) {}

  /**
   * @throws {SupplierArchivedError} le fournisseur est archivé.
   * @throws {InvalidInvoiceNumberError | InvalidInvoiceDayError | UnknownCurrencyError}
   */
  static draft(input: SupplierInvoiceDraft): SupplierInvoice {
    input.supplier.assertActive();
    return new SupplierInvoice({
      id: input.id,
      supplierId: input.supplier.id,
      number: invoiceNumber(input.number),
      issuedOn: invoiceDay(input.issuedOn, input.today),
      currencyCode: CurrencyCode.of(input.currencyCode).code,
      status: "draft",
      draftedAt: input.draftedAt,
      validatedAt: null,
      cancelledAt: null,
      lines: [],
    });
  }

  static rehydrate(snapshot: SupplierInvoiceSnapshot): SupplierInvoice {
    return new SupplierInvoice(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  get supplierId(): string {
    return this.state.supplierId;
  }

  get number(): string {
    return this.state.number;
  }

  get issuedOn(): string {
    return this.state.issuedOn;
  }

  get currencyCode(): string {
    return this.state.currencyCode;
  }

  get status(): SupplierInvoiceStatus {
    return this.state.status;
  }

  get orderItemIds(): readonly string[] {
    return this.state.lines.map((line) => line.orderItemId);
  }

  get pieces(): number {
    return this.state.lines.reduce((sum, line) => sum + line.pieces, 0);
  }

  /** @returns `false` si rien ne change. */
  changeDetails(details: {
    readonly number: string;
    readonly issuedOn: string;
    readonly today: string;
  }): boolean {
    this.assertDraft();
    const number = invoiceNumber(details.number);
    const issuedOn = invoiceDay(details.issuedOn, details.today);
    if (number === this.state.number && issuedOn === this.state.issuedOn) {
      return false;
    }
    this.state = { ...this.state, number, issuedOn };
    return true;
  }

  /**
   * Pose ce que la facture demande pour un article de commande : une seule
   * ligne par article. Changer la ligne retire les écarts acceptés sur elle.
   *
   * @returns `false` si rien ne change.
   * @throws {InvoiceOfAnotherSupplierError | InvoicedOrderNotPlacedError | InvoiceCurrencyMismatchError}
   * @throws {InvalidInvoicedPiecesError | InvalidUnitPriceError | SupplierInvoiceTooLongError}
   */
  setLine(
    item: InvoiceableItem,
    input: { readonly pieces: number; readonly unitPriceMinor: number },
  ): boolean {
    this.assertDraft();
    this.assertInvoices(item);
    const pieces = invoicedPieces(input.pieces);
    const unitPriceMinor = unitPrice(input.unitPriceMinor);
    const { lines } = this.state;
    const current = lines.find((line) => line.orderItemId === item.orderItemId);
    if (current?.pieces === pieces && current.unitPriceMinor === unitPriceMinor) {
      return false;
    }
    if (current === undefined && lines.length >= LINES_MAX) {
      throw new SupplierInvoiceTooLongError(this.number, LINES_MAX);
    }
    const line: SupplierInvoiceLine = {
      orderItemId: item.orderItemId,
      position: current?.position ?? Math.max(0, ...lines.map((other) => other.position)) + 1,
      pieces,
      unitPriceMinor,
      acceptedGaps: [],
      settled: null,
    };
    this.replaceLines(
      current === undefined
        ? [...lines, line]
        : lines.map((other) => (other === current ? line : other)),
    );
    return true;
  }

  /** @throws {InvoiceLineNotFoundError | SupplierInvoiceClosedError} */
  removeLine(orderItemId: string): void {
    this.assertDraft();
    const line = this.lineOf(orderItemId);
    this.replaceLines(this.state.lines.filter((other) => other !== line));
  }

  /**
   * Accepte un écart, tel qu'il se lit maintenant.
   *
   * @returns `false` si ce même écart est déjà accepté avec ce motif.
   * @throws {InvoiceGapChangedError} l'écart n'existe pas, ou plus sur ces pièces.
   * @throws {InvalidGapReasonError | InvoiceLineNotFoundError | SupplierInvoiceClosedError}
   */
  acceptGap(figures: InvoiceFigures, acceptance: GapAcceptance): boolean {
    this.assertDraft();
    const line = this.lineOf(figures.item.orderItemId);
    const reason = gapReason(acceptance.reason);
    const gap = lineGaps(line, figures).find(({ kind }) => kind === acceptance.kind);
    if (gap === undefined || gap.pieces !== acceptance.pieces) {
      throw new InvoiceGapChangedError(figures.item.sku);
    }
    const before = line.acceptedGaps.find(({ kind }) => kind === gap.kind);
    if (
      before?.pieces === gap.pieces &&
      before.unitGapMinor === gap.unitGapMinor &&
      before.reason === reason
    ) {
      return false;
    }
    const acceptedGaps = [
      ...line.acceptedGaps.filter((other) => other !== before),
      { ...gap, reason, acceptedAt: acceptance.at },
    ];
    this.replaceLines(
      this.state.lines.map((other) => (other === line ? { ...line, acceptedGaps } : other)),
    );
    return true;
  }

  /**
   * Valide la facture et fige son rapprochement.
   *
   * @param figures lus sous le verrou des commandes, pour chaque article.
   * @returns les écarts de prix à porter au stock, imputés aux réceptions.
   * @throws {SupplierInvoiceEmptyError | PriceGapAwaitsReceiptError | InvoiceGapsPendingError}
   */
  validate(figures: ReadonlyMap<string, InvoiceFigures>, at: Date): readonly ReceivedPriceGap[] {
    this.assertDraft();
    if (this.state.lines.length === 0) {
      throw new SupplierInvoiceEmptyError(this.number);
    }
    const { lines, priceGaps } = settleLines(this.state, figures);
    this.state = { ...this.state, lines, status: "validated", validatedAt: at };
    return priceGaps;
  }

  /** Abandonne le brouillon ; son numéro redevient libre. @returns `false` s'il l'était déjà. */
  cancel(at: Date): boolean {
    if (this.state.status === "cancelled") {
      return false;
    }
    this.assertDraft();
    this.state = { ...this.state, status: "cancelled", cancelledAt: at };
    return true;
  }

  toPersistence(): SupplierInvoiceSnapshot {
    return this.state;
  }

  private replaceLines(lines: readonly SupplierInvoiceLine[]): void {
    this.state = { ...this.state, lines };
  }

  private lineOf(orderItemId: string): SupplierInvoiceLine {
    const line = this.state.lines.find((candidate) => candidate.orderItemId === orderItemId);
    if (line === undefined) {
      throw new InvoiceLineNotFoundError(this.number);
    }
    return line;
  }

  private assertInvoices(item: InvoiceableItem): void {
    if (item.supplierId !== this.supplierId) {
      throw new InvoiceOfAnotherSupplierError(item.orderReference);
    }
    if (!item.placed) {
      throw new InvoicedOrderNotPlacedError(item.orderReference);
    }
    if (item.currencyCode !== this.currencyCode) {
      throw new InvoiceCurrencyMismatchError(
        item.orderReference,
        item.currencyCode,
        this.currencyCode,
      );
    }
  }

  private assertDraft(): void {
    if (this.state.status !== "draft") {
      throw new SupplierInvoiceClosedError(this.number, STATUS_WORDS[this.state.status]);
    }
  }
}

function invoicedPieces(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > LINE_PIECES_MAX) {
    throw new InvalidInvoicedPiecesError(value, LINE_PIECES_MAX);
  }
  return value;
}

function gapReason(value: string): string {
  const reason = value.trim();
  if (reason.length === 0 || reason.length > REASON_MAX_LENGTH) {
    throw new InvalidGapReasonError(REASON_MAX_LENGTH);
  }
  return reason;
}
