import { instantToLocal } from "@lfd/contracts";

import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/index.js";
import type { OrderRateAmounts } from "../../../../orders/domain/value-objects/order-rate-amounts.js";
import {
  frozenTtcGesturesOf,
  pretaxGesturesOf,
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
  /** HT, en millicentimes ; au poids, le prix du kilo. */
  readonly unitPriceMillicents: number;
  /** HT. */
  readonly lineTotalCents: number;
  /** Le cadeau de la commande : 0 €, quoi que portent ses montants. Absent : une ligne payée. */
  readonly offered?: OfferedValue;
}

/** Ce qu'une pièce offerte aurait coûté ; `null` : pas enregistré, le reçu le tait. */
export interface OfferedValue {
  readonly ttcCents: number | null;
  /** Hors taxe. L'un ne se dérive jamais de l'autre. */
  readonly millicents: number | null;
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
  readonly offered?: OfferedValue;
}

/** Un article livré, hors taxe. */
export interface PretaxReceiptLine {
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit?: "weight";
  readonly unitPriceMillicents: number;
  readonly totalHtCents: number;
  readonly offered?: OfferedValue;
}

/**
 * Le détail hors taxe d'une vente dont la commande n'a figé aucun montant TTC par
 * taux (passée avant le 2026-10-27) : ses articles, puis ses gestes, font le HT
 * de la vente.
 */
export interface PretaxReceiptDetail {
  readonly lines: readonly PretaxReceiptLine[];
  readonly articlesCents: number;
  readonly gestures: readonly { readonly label: string; readonly cents: number }[];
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
  /** Présent, il remplace `lines`, `articlesCents` et `gestures`, alors vides. */
  readonly pretax?: PretaxReceiptDetail;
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
  /** Les papiers n'ont pas figé leurs montants TTC : le détail se lit hors taxe. */
  readonly pretaxOnly?: boolean;
}

/** Le détail imprimé, dans l'une ou l'autre convention. */
type ReceiptDetail = Pick<RetailReceipt, "lines" | "articlesCents" | "gestures" | "pretax">;

/**
 * **Le reçu d'une vente à un particulier.** Total, TVA et remboursements
 * viennent de la vente enregistrée ; les papiers du livré n'apportent que le
 * détail, qui doit retomber dessus au centime : sur son TTC, ou sur son HT quand
 * les papiers n'ont pas figé de TTC (`pretaxOnly`). Un TTC reconstitué ligne à
 * ligne ne ferait pas toujours le total : on imprime ce qui a été figé.
 *
 * @throws {RetailReceiptWithoutTtcError}
 * @throws {RetailReceiptMismatchError}
 */
export function retailReceiptOf(input: RetailReceiptInput): RetailReceipt {
  const { sale, seller, method, papers } = input;
  const state = sale.toState();
  const detail =
    input.pretaxOnly === true ? pretaxDetailOf(sale, papers) : ttcDetailOf(sale, papers);
  return {
    orderNumber: state.orderNumber,
    method,
    settledOn: state.settledOn,
    seller,
    ...detail,
    totalCents: state.amounts.ttcCents,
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

function ttcDetailOf(sale: RetailSale, papers: readonly DeliveredPaper[]): ReceiptDetail {
  const { orderNumber, amounts } = sale.toState();
  const lines = mergedLines(papers.flatMap((paper) => linesOf(orderNumber, paper)));
  const gestures = mergedGestures(papers.flatMap((paper) => gesturesOf(orderNumber, paper)));
  const articlesCents = lines.reduce((sum, line) => sum + line.totalTtcCents, 0);
  assertMakes(orderNumber, articlesCents, gestures, amounts.ttcCents);
  return { lines, articlesCents, gestures };
}

function pretaxDetailOf(sale: RetailSale, papers: readonly DeliveredPaper[]): ReceiptDetail {
  const { orderNumber, amounts } = sale.toState();
  const lines = papers.flatMap((paper) => paper.lines.flatMap(pretaxLineOf));
  const gestures = mergedGestures(papers.flatMap(pretaxGesturesOf));
  const articlesCents = lines.reduce((sum, line) => sum + line.totalHtCents, 0);
  assertMakes(orderNumber, articlesCents, gestures, amounts.htCents);
  return {
    lines: [],
    articlesCents: 0,
    gestures: [],
    pretax: { lines, articlesCents, gestures },
  };
}

/** @throws {RetailReceiptMismatchError} */
function assertMakes(
  orderNumber: string,
  articlesCents: number,
  gestures: readonly TtcGesture[],
  saleCents: number,
): void {
  const detailCents = gestures.reduce((sum, gesture) => sum + gesture.cents, articlesCents);
  if (detailCents !== saleCents) {
    throw new RetailReceiptMismatchError(orderNumber, detailCents, saleCents);
  }
}

function pretaxLineOf(line: DeliveredLine): readonly PretaxReceiptLine[] {
  const { sku, productName, quantity, saleUnit, unitPriceMillicents, lineTotalCents } = line;
  if (line.offered !== undefined && quantity > 0) {
    const { offered } = line;
    return [{ sku, productName, quantity, unitPriceMillicents: 0, totalHtCents: 0, offered }];
  }
  return quantity <= 0
    ? []
    : [
        {
          sku,
          productName,
          quantity,
          ...(saleUnit === undefined ? {} : { saleUnit }),
          unitPriceMillicents,
          totalHtCents: lineTotalCents,
        },
      ];
}

/** Un article à zéro n'est pas parti : il n'est pas sur le reçu. */
function linesOf(orderNumber: string, paper: DeliveredPaper): readonly ReceiptLine[] {
  return paper.lines
    .filter((line) => line.quantity > 0)
    .map((line) => {
      const { sku, productName, quantity, offered, unitPriceTtcCents, lineTotalTtcCents } = line;
      if (offered !== undefined) {
        return { sku, productName, quantity, unitPriceTtcCents: 0, totalTtcCents: 0, offered };
      }
      if (unitPriceTtcCents === null || lineTotalTtcCents === null) {
        throw new RetailReceiptWithoutTtcError(orderNumber);
      }
      return {
        sku,
        productName,
        quantity,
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

/**
 * Le même article au même prix, sur deux bons, tient sur une ligne. Un cadeau et un
 * article payé tombé à 0 € restent deux lignes.
 */
function mergedLines(lines: readonly ReceiptLine[]): readonly ReceiptLine[] {
  const merged = new Map<string, ReceiptLine>();
  for (const line of lines) {
    const key = JSON.stringify([
      line.sku,
      line.saleUnit,
      line.unitPriceTtcCents,
      line.offered ?? null,
    ]);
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
