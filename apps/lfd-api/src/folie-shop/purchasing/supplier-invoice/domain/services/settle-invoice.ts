import type { ReceivedPriceGap } from "../../../../stock/channels/index.js";
import { CurrencyCode } from "../../../shared/domain/currency-code.js";
import type { SupplierInvoiceLine } from "../entities/invoice-line.js";
import {
  InvoicedItemNotFoundError,
  InvoiceGapsPendingError,
  PriceGapAwaitsReceiptError,
} from "../errors/supplier-invoice-errors.js";
import {
  awaitsReceipt,
  imputeToReceipts,
  lineGaps,
  receivedPieces,
  type InvoiceFigures,
} from "./invoice-figures.js";
import { sameGap, type InvoiceGap, type InvoiceGapKind } from "./invoice-gaps.js";

/** Un écart en mots, pour un refus ; sans montant, l'écran le montre. */
const GAP_WORDS: Readonly<Record<InvoiceGapKind, (pieces: number) => string>> = {
  unreceived: (pieces) => `${pieces} pièce(s) facturée(s) non reçue(s)`,
  price: (pieces) => `un prix différent de la commande sur ${pieces} pièce(s)`,
  uninvoiced: (pieces) => `${pieces} pièce(s) reçue(s) non facturée(s)`,
};

interface ReconciledInvoiceLine {
  readonly line: SupplierInvoiceLine;
  readonly figures: InvoiceFigures;
  readonly gaps: readonly InvoiceGap[];
}

export interface SettledInvoice {
  readonly lines: readonly SupplierInvoiceLine[];
  readonly priceGaps: readonly ReceivedPriceGap[];
}

/**
 * **Ce que la validation d'une facture décide** (`plan-stock.md`, § 4.7) :
 * aucun écart de prix sur des pièces encore attendues, chaque écart accepté
 * tel qu'il est maintenant, puis le rapprochement figé et les écarts de prix
 * imputés aux réceptions.
 *
 * @throws {PriceGapAwaitsReceiptError | InvoiceGapsPendingError | InvoicedItemNotFoundError}
 */
export function settleLines(
  invoice: {
    readonly number: string;
    readonly currencyCode: string;
    readonly lines: readonly SupplierInvoiceLine[];
  },
  figures: ReadonlyMap<string, InvoiceFigures>,
): SettledInvoice {
  const reconciled = invoice.lines.map((line) => reconcile(line, figures));
  assertPriceGapsReceived(reconciled);
  assertGapsAccepted(invoice.number, reconciled);
  const { exponent } = CurrencyCode.of(invoice.currencyCode);
  return {
    lines: reconciled.map(({ line, figures: own }) => ({
      ...line,
      settled: {
        ordered: own.item.ordered,
        received: receivedPieces(own),
        invoicedBefore: own.invoicedBefore,
      },
    })),
    priceGaps: reconciled.flatMap((entry) => priceGapsOf(entry, exponent)),
  };
}

function reconcile(
  line: SupplierInvoiceLine,
  figures: ReadonlyMap<string, InvoiceFigures>,
): ReconciledInvoiceLine {
  const own = figures.get(line.orderItemId);
  if (own === undefined) {
    throw new InvoicedItemNotFoundError(line.orderItemId);
  }
  return { line, figures: own, gaps: lineGaps(line, own) };
}

/** Des pièces qui arriveraient ensuite entreraient au prix de la commande, sans leur écart. */
function assertPriceGapsReceived(reconciled: readonly ReconciledInvoiceLine[]): void {
  const held = reconciled.filter(
    ({ gaps, figures }) =>
      gaps.some((gap) => gap.kind === "price") &&
      gaps.some((gap) => gap.kind === "unreceived") &&
      awaitsReceipt(figures),
  );
  if (held.length > 0) {
    throw new PriceGapAwaitsReceiptError(held.map(({ figures }) => figures.item));
  }
}

function assertGapsAccepted(number: string, reconciled: readonly ReconciledInvoiceLine[]): void {
  const pending = reconciled.flatMap(({ line, figures, gaps }) =>
    gaps
      .filter((gap) => !line.acceptedGaps.some((accepted) => sameGap(accepted, gap)))
      .map(
        (gap) =>
          `« ${figures.item.sku} » (${figures.item.orderReference}), ${GAP_WORDS[gap.kind](gap.pieces)}`,
      ),
  );
  if (pending.length > 0) {
    throw new InvoiceGapsPendingError(number, pending);
  }
}

function priceGapsOf(
  { line, figures }: ReconciledInvoiceLine,
  currencyExponent: number,
): readonly ReceivedPriceGap[] {
  const unitGapMinor = line.unitPriceMinor - figures.item.unitPriceMinor;
  if (unitGapMinor === 0) {
    return [];
  }
  return imputeToReceipts(line.pieces, figures).map(({ receiptId, pieces }) => ({
    receiptId,
    orderItemId: line.orderItemId,
    pieces,
    unitGapMinor,
    currencyExponent,
  }));
}
