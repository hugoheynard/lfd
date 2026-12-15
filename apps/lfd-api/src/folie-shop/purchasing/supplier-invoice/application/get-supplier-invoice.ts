import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CurrencyCode } from "../../shared/domain/currency-code.js";
import type { SettledPieces, SupplierInvoiceLine } from "../domain/entities/invoice-line.js";
import {
  InvoicedItemNotFoundError,
  SupplierInvoiceNotFoundError,
} from "../domain/errors/supplier-invoice-errors.js";
import { InvoiceableItemsReader } from "../domain/ports/invoiceable-items.js";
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

export interface SupplierInvoiceView extends Omit<StoredSupplierInvoice, "lines"> {
  readonly currencyExponent: number;
  readonly totalMinor: number;
  readonly lines: readonly SupplierInvoiceLineView[];
}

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
    private readonly figures: InvoiceFiguresSource,
  ) {}

  async execute({ invoiceId }: GetSupplierInvoiceQuery): Promise<SupplierInvoiceView> {
    const invoice = await this.reader.one(invoiceId);
    if (invoice === null) {
      throw new SupplierInvoiceNotFoundError(invoiceId);
    }
    const ids = invoice.lines.map((line) => line.orderItemId);
    const figures = await this.figures.of(await this.items.itemsOf(ids));
    const lines = invoice.lines.map((line) => lineView(line, figures.get(line.orderItemId)));
    return {
      ...invoice,
      currencyExponent: CurrencyCode.of(invoice.currencyCode).exponent,
      totalMinor: lines.reduce((sum, line) => sum + line.totalMinor, 0),
      lines,
    };
  }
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
