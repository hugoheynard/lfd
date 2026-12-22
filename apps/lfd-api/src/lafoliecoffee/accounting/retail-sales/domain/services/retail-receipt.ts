import { instantToLocal } from "@lfd/contracts";

import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/index.js";
import type { OrderRateAmounts } from "../../../../orders/domain/value-objects/order-rate-amounts.js";
import {
  frozenTtcGesturesOf,
  type PricedPaper,
  type TtcGesture,
} from "../../../../orders/domain/services/order-sheet-pdf-totals.js";
import type { RetailSale, RetailSaleMovementKind } from "../entities/retail-sale.js";
import {
  RetailReceiptMismatchError,
  RetailReceiptWithoutTtcError,
} from "../errors/retail-receipt-errors.js";

/** Une ligne d'un papier du livré : la commande, ou un de ses bons remis. */
export interface DeliveredLine {
  readonly sku: string;
  readonly productName: string;
  /** Des pièces, ou des grammes au poids. */
  readonly quantity: number;
  readonly saleUnit?: "weight";
  readonly unitPriceTtcCents: number | null;
  readonly lineTotalTtcCents: number | null;
}

/** Un papier chiffré du livré : le bon de commande et le bon de livraison client en sont. */
export type DeliveredPaper = Omit<PricedPaper, "lines"> & {
  readonly lines: readonly DeliveredLine[];
};

/** Un article livré, taxe comprise. */
export interface ReceiptLine {
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit?: "weight";
  readonly unitPriceTtcCents: number;
  readonly totalTtcCents: number;
}

/** Un remboursement, ou l'annulation d'un remboursement ; le montant est positif. */
export interface ReceiptMovement {
  readonly kind: RetailSaleMovementKind;
  /** `AAAA-MM-JJ`, à Paris. */
  readonly day: string;
  readonly ttcCents: number;
}

/** Ce que le reçu imprime. Sa référence est le numéro de commande : il n'a pas le sien. */
export interface RetailReceipt {
  readonly orderNumber: string;
  readonly method: "pickup" | "delivery";
  /** `AAAA-MM-JJ` — le jour du retrait ou de la livraison. */
  readonly settledOn: string;
  readonly seller: PrintableIdentityView;
  readonly lines: readonly ReceiptLine[];
  readonly articlesCents: number;
  /** Remises, bon de fidélité, port — signés, dans l'ordre du bon de commande. */
  readonly gestures: readonly TtcGesture[];
  readonly totalCents: number;
  readonly rates: readonly OrderRateAmounts[];
  readonly movements: readonly ReceiptMovement[];
  /** Ce qui reste payé, remboursements vivants déduits. */
  readonly netPaidCents: number;
  /** L'instant de la dernière écriture : la date du fichier, jamais celle du rendu. */
  readonly asOf: Date;
}

/** Ce qu'il faut pour l'établir. */
export interface RetailReceiptInput {
  readonly sale: RetailSale;
  readonly seller: PrintableIdentityView;
  readonly method: "pickup" | "delivery";
  /** Les papiers dont la vente est la somme : la commande, ou ses bons remis. */
  readonly papers: readonly DeliveredPaper[];
}

/**
 * **Le reçu d'une vente à un particulier.** Total, TVA et remboursements
 * viennent de la vente enregistrée ; les papiers du livré n'apportent que le
 * détail, qui doit retomber dessus au centime.
 *
 * @throws {RetailReceiptWithoutTtcError}
 * @throws {RetailReceiptMismatchError}
 */
export function retailReceiptOf(input: RetailReceiptInput): RetailReceipt {
  const { sale, seller, method, papers } = input;
  const state = sale.toState();
  const lines = mergedLines(papers.flatMap((paper) => linesOf(state.orderNumber, paper)));
  const gestures = mergedGestures(papers.flatMap((paper) => gesturesOf(state.orderNumber, paper)));
  const articlesCents = lines.reduce((sum, line) => sum + line.totalTtcCents, 0);
  const detailCents = gestures.reduce((sum, gesture) => sum + gesture.cents, articlesCents);
  const totalCents = state.amounts.ttcCents;
  if (detailCents !== totalCents) {
    throw new RetailReceiptMismatchError(state.orderNumber, detailCents, totalCents);
  }
  return {
    orderNumber: state.orderNumber,
    method,
    settledOn: state.settledOn,
    seller,
    lines,
    articlesCents,
    gestures,
    totalCents,
    rates: state.amounts.rates,
    movements: sale.movements.map((movement) => ({
      kind: movement.kind,
      day: instantToLocal(movement.recordedAt).day,
      ttcCents: movement.amounts.ttcCents,
    })),
    netPaidCents: sale.remaining.ttcCents,
    asOf: sale.movements.at(-1)?.recordedAt ?? state.recordedAt,
  };
}

/** Un article à zéro n'est pas parti : il n'est pas sur le reçu. */
function linesOf(orderNumber: string, paper: DeliveredPaper): readonly ReceiptLine[] {
  return paper.lines
    .filter((line) => line.quantity > 0)
    .map((line) => {
      const { unitPriceTtcCents, lineTotalTtcCents } = line;
      if (unitPriceTtcCents === null || lineTotalTtcCents === null) {
        throw new RetailReceiptWithoutTtcError(orderNumber);
      }
      return {
        sku: line.sku,
        productName: line.productName,
        quantity: line.quantity,
        ...(line.saleUnit === undefined ? {} : { saleUnit: line.saleUnit }),
        unitPriceTtcCents,
        totalTtcCents: lineTotalTtcCents,
      };
    });
}

function gesturesOf(orderNumber: string, paper: DeliveredPaper): readonly TtcGesture[] {
  const gestures = frozenTtcGesturesOf(paper);
  if (gestures === null) {
    throw new RetailReceiptWithoutTtcError(orderNumber);
  }
  return gestures;
}

/** Le même article au même prix, sur deux bons, tient sur une ligne. */
function mergedLines(lines: readonly ReceiptLine[]): readonly ReceiptLine[] {
  const merged = new Map<string, ReceiptLine>();
  for (const line of lines) {
    const key = JSON.stringify([line.sku, line.saleUnit, line.unitPriceTtcCents]);
    const known = merged.get(key);
    merged.set(key, {
      ...line,
      quantity: (known?.quantity ?? 0) + line.quantity,
      totalTtcCents: (known?.totalTtcCents ?? 0) + line.totalTtcCents,
    });
  }
  return [...merged.values()];
}

function mergedGestures(gestures: readonly TtcGesture[]): readonly TtcGesture[] {
  const merged = new Map<string, number>();
  for (const { label, cents } of gestures) {
    merged.set(label, (merged.get(label) ?? 0) + cents);
  }
  return [...merged].map(([label, cents]) => ({ label, cents }));
}
