import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import { CurrencyCode } from "../../shared/domain/currency-code.js";
import type { SettledPieces, SupplierInvoiceLine } from "../domain/entities/invoice-line.js";
import type { SupplierInvoiceStatus } from "../domain/entities/supplier-invoice.js";
import {
  InvoicedItemNotFoundError,
  SupplierInvoiceNotFoundError,
} from "../domain/errors/supplier-invoice-errors.js";
import { InvoiceableItemsReader, OrderedItemsReader } from "../domain/ports/invoiceable-items.js";
import {
  SupplierInvoiceReader,
  type StoredSupplierInvoice,
} from "../domain/ports/supplier-invoice.reader.js";
import {
  awaitsReceipt,
  receivedPieces,
  type InvoiceFigures,
} from "../domain/services/invoice-figures.js";
import { gapsOf, sameGap, type InvoiceGap } from "../domain/services/invoice-gaps.js";
import { InvoiceFiguresSource } from "./invoice-figures-source.js";

export class GetSupplierInvoiceQuery {
  constructor(readonly invoiceId: string) {}
}

/** Un écart, et son acceptation si elle vaut encore pour lui. */
export interface InvoiceGapView extends InvoiceGap {
  readonly accepted: { readonly reason: string; readonly acceptedAt: Date } | null;
}

export interface SupplierInvoiceLineView extends SettledPieces {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly sku: string;
  readonly pieces: number;
  readonly unitPriceMinor: number;
  readonly orderedUnitPriceMinor: number;
  readonly totalMinor: number;
  /** Des pièces doivent encore arriver : un écart de prix sur elles ne se valide pas. */
  readonly awaitsReceipt: boolean;
  readonly gaps: readonly InvoiceGapView[];
}

/** Un article reçu des mêmes commandes, qu'aucune facture ne couvre en entier. */
export interface UninvoicedItemView {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly sku: string;
  readonly received: number;
  /** Par d'autres factures validées. */
  readonly invoiced: number;
  readonly uninvoiced: number;
}

export interface SupplierInvoiceView extends Omit<StoredSupplierInvoice, "lines"> {
  readonly currencyExponent: number;
  readonly totalMinor: number;
  readonly lines: readonly Labelled<SupplierInvoiceLineView>[];
  /**
   * Reçus des commandes que la facture vise, et absents de ses lignes. Une
   * information : elle ne retient pas la validation. Au moment de la lecture,
   * validée comprise ; vide pour une facture annulée ou contre-passée.
   */
  readonly receivedNotInvoiced: readonly Labelled<UninvoicedItemView>[];
}

/** Les états où la facture compte, ou comptera. */
const COUNTED: readonly SupplierInvoiceStatus[] = ["draft", "validated"];

/**
 * Une facture et son rapprochement (`plan-stock.md`, § 4.7) : recalculé tant
 * qu'elle n'est pas validée, celui de la validation ensuite.
 */
@QueryHandler(GetSupplierInvoiceQuery)
export class GetSupplierInvoiceHandler implements IQueryHandler<
  GetSupplierInvoiceQuery,
  SupplierInvoiceView
> {
  constructor(
    private readonly reader: SupplierInvoiceReader,
    private readonly items: InvoiceableItemsReader,
    private readonly ordered: OrderedItemsReader,
    private readonly figures: InvoiceFiguresSource,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ invoiceId }: GetSupplierInvoiceQuery): Promise<SupplierInvoiceView> {
    const invoice = await this.reader.one(invoiceId);
    if (invoice === null) {
      throw new SupplierInvoiceNotFoundError(invoiceId);
    }
    const ids = invoice.lines.map((line) => line.orderItemId);
    const figures = await this.figures.of(await this.items.itemsOf(ids));
    const lines = invoice.lines.map((line) => lineView(line, figures.get(line.orderItemId)));
    const missing = COUNTED.includes(invoice.status) ? await this.uninvoicedOf(lines) : [];
    const label = await articleLabeller(this.catalogue, [...lines, ...missing]);
    return {
      ...invoice,
      currencyExponent: CurrencyCode.of(invoice.currencyCode).exponent,
      totalMinor: lines.reduce((sum, line) => sum + line.totalMinor, 0),
      lines: lines.map(label),
      receivedNotInvoiced: missing.map(label),
    };
  }

  private async uninvoicedOf(
    lines: readonly SupplierInvoiceLineView[],
  ): Promise<readonly UninvoicedItemView[]> {
    const orderIds = [...new Set(lines.map((line) => line.orderId))];
    if (orderIds.length === 0) {
      return [];
    }
    const own = new Set(lines.map((line) => line.orderItemId));
    const items = await this.ordered.itemsOfOrders(orderIds);
    const figures = await this.figures.of(new Map([...items].filter(([id]) => !own.has(id))));
    return [...figures.values()].map(uninvoicedView).filter((view) => view.uninvoiced > 0);
  }
}

function uninvoicedView(figures: InvoiceFigures): UninvoicedItemView {
  const { orderItemId, orderId, orderReference, sku } = figures.item;
  const [received, invoiced] = [receivedPieces(figures), figures.invoicedBefore];
  const uninvoiced = Math.max(0, received - invoiced);
  return { orderItemId, orderId, orderReference, sku, received, invoiced, uninvoiced };
}

function lineView(
  line: SupplierInvoiceLine,
  figures: InvoiceFigures | undefined,
): SupplierInvoiceLineView {
  if (figures === undefined) {
    throw new InvoicedItemNotFoundError(line.orderItemId);
  }
  const { item, invoicedBefore } = figures;
  const { pieces, unitPriceMinor } = line;
  const compared: SettledPieces = line.settled ?? {
    ordered: item.ordered,
    received: receivedPieces(figures),
    invoicedBefore,
  };
  const orderedUnitPriceMinor = item.unitPriceMinor;
  const gaps = gapsOf({ pieces, unitPriceMinor, orderedUnitPriceMinor, ...compared });
  return {
    orderItemId: item.orderItemId,
    orderId: item.orderId,
    orderReference: item.orderReference,
    sku: item.sku,
    pieces,
    unitPriceMinor,
    orderedUnitPriceMinor,
    totalMinor: pieces * unitPriceMinor,
    ...compared,
    awaitsReceipt: line.settled === null && awaitsReceipt(figures),
    gaps: gaps.map((gap) => ({ ...gap, accepted: acceptedOf(line, gap) })),
  };
}

function acceptedOf(line: SupplierInvoiceLine, gap: InvoiceGap): InvoiceGapView["accepted"] {
  const accepted = line.acceptedGaps.find((candidate) => sameGap(candidate, gap));
  return accepted === undefined
    ? null
    : { reason: accepted.reason, acceptedAt: accepted.acceptedAt };
}
