import type { ReceivedPriceGap } from "../../../../stock/channels/index.js";
import { CurrencyCode } from "../../../shared/domain/currency-code.js";
import type { SupplierInvoiceLine } from "../entities/invoice-line.js";
import type { ValidatedInvoiceLine } from "../entities/supplier-invoice-state.js";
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
  const lines = reconciled.map(({ line, figures: own }) => ({
    ...line,
    settled: {
      ordered: own.item.ordered,
      received: receivedPieces(own),
      invoicedBefore: own.invoicedBefore,
    },
  }));
  return {
    lines,
    priceGaps: settledPriceGaps({ currencyCode: invoice.currencyCode, lines }, figures),
  };
}

/**
 * Les écarts de prix d'une facture rapprochée, imputés aux réceptions : les
 * mêmes à sa validation et à sa contre-passation. Le rapprochement figé
 * borne les pièces, et une réception plus récente se range après les autres :
 * elle ne change donc pas l'imputation.
 *
 * @throws {InvoicedItemNotFoundError}
 */
export function settledPriceGaps(
  invoice: {
    readonly currencyCode: string;
    readonly lines: readonly SupplierInvoiceLine[];
  },
  figures: ReadonlyMap<string, InvoiceFigures>,
): readonly ReceivedPriceGap[] {
  const { exponent } = CurrencyCode.of(invoice.currencyCode);
  return invoice.lines.flatMap((line) => {
    const own = requireFigures(line, figures);
    const unitGapMinor = line.unitPriceMinor - own.item.unitPriceMinor;
    if (unitGapMinor === 0 || line.settled === null) {
      return [];
    }
    const { received, invoicedBefore } = line.settled;
    const pieces = Math.min(line.pieces, Math.max(0, received - invoicedBefore));
    return imputeToReceipts(pieces, { receipts: own.receipts, invoicedBefore }).map((imputed) => ({
      ...imputed,
      orderItemId: line.orderItemId,
      unitGapMinor,
      currencyExponent: exponent,
    }));
  });
}

/**
 * Les factures validées **après** celle-ci sur un même article, la plus
 * récente d'abord. Le déjà-facturé figé les range, pas leur heure : deux
 * validations croisées passent l'une après l'autre sous le verrou des
 * commandes, dans un ordre que leurs horloges ne disent pas.
 */
export function invoicesAfter(
  invoice: { readonly id: string; readonly lines: readonly SupplierInvoiceLine[] },
  validated: readonly ValidatedInvoiceLine[],
): readonly string[] {
  const after = validated.filter((other) => {
    const own = invoice.lines.find((line) => line.orderItemId === other.orderItemId);
    return (
      other.invoiceId !== invoice.id &&
      other.invoicedBefore > (own?.settled?.invoicedBefore ?? Number.POSITIVE_INFINITY)
    );
  });
  const ranked = [...after].sort(
    (a, b) =>
      b.validatedAt.getTime() - a.validatedAt.getTime() || b.invoicedBefore - a.invoicedBefore,
  );
  return [...new Set(ranked.map((line) => line.number))];
}

function requireFigures(
  line: SupplierInvoiceLine,
  figures: ReadonlyMap<string, InvoiceFigures>,
): InvoiceFigures {
  const own = figures.get(line.orderItemId);
  if (own === undefined) {
    throw new InvoicedItemNotFoundError(line.orderItemId);
  }
  return own;
}

function reconcile(
  line: SupplierInvoiceLine,
  figures: ReadonlyMap<string, InvoiceFigures>,
): ReconciledInvoiceLine {
  const own = requireFigures(line, figures);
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
