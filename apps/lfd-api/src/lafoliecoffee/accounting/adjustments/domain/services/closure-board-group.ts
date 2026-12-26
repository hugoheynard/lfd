import type { CollectionMeans } from "../../../domain/value-objects/collection-means.js";
import type {
  PointageClosureVerdict,
  PointageGapCode,
  PointageOrderBlockerCode,
} from "@lfd/backoffice-contracts";

import type { BillingCycle } from "../../../domain/services/billing-cycle.js";
import type { InvoiceIssuanceBlocker } from "../../../domain/services/invoice-issuance-blockers.js";
import type {
  InvoiceableOrder,
  PayerInvoicePlan,
} from "../../../domain/services/monthly-invoicing.js";
import type { SeparateOrder } from "../../../domain/services/separate-invoices.js";
import { pointageGapsOf } from "./pointage-gaps.js";

/** Un bon d'une facture de la vue : le bon, son jour de solde, ses écarts. */
export interface BoardOrder {
  readonly order: InvoiceableOrder;
  /**
   * Le bon entre dans la facture (`PayerInvoicePlan.billable`) ; `false` : signalé
   * et laissé hors d'elle. Le montant d'une facture à venir se lit sur ceux-là.
   */
  readonly billable: boolean;
  readonly settledOn: string | null;
  readonly gaps: readonly PointageGapCode[];
}

/** Une facture d'une clôture, telle que la vue la juge. */
export interface BoardGroup {
  readonly payerId: string;
  readonly payerName: string;
  /**
   * Comment le payeur règle sur la période : prélèvement ou virement ;
   * `null` pour une facture reprise depuis, dont la vue ne relit pas le moyen.
   */
  readonly collectionMeans: CollectionMeans | null;
  readonly mandateReference: string | null;
  readonly budgetCommitmentNumber: string | null;
  /** La commande que cette facture porte à part ; absente : la facture habituelle. */
  readonly separateOrder?: SeparateOrder;
  readonly period: BillingCycle;
  readonly orders: readonly BoardOrder[];
  readonly toPointCount: number;
  readonly verdict: PointageClosureVerdict;
  readonly orderBlockers: readonly PointageOrderBlockerCode[];
  readonly payerBlockers: readonly InvoiceIssuanceBlocker[];
  readonly periodQuote: boolean;
  /** Retenue : à émettre avant cet instant. */
  readonly retainedUntil: Date | null;
  readonly resumedOn: string | null;
  readonly retainedMessage: string | null;
}

/** Ce qu'il faut, en plus du groupe, pour le juger. */
export interface GroupJudgement {
  readonly payerName: string;
  /** La commande à part du groupe, nommée ; absente : la facture habituelle. */
  readonly separateOrder?: SeparateOrder;
  readonly collectionMeans: CollectionMeans;
  readonly period: BillingCycle;
  readonly settledOn: ReadonlyMap<string, string | null>;
  readonly openStops: ReadonlySet<string>;
  readonly payerBlockers: readonly InvoiceIssuanceBlocker[];
  readonly periodQuote: boolean;
  /** Le passage de la clôture suivante du payeur ; `null` : inconnu. */
  readonly nextIssuesAt: Date | null;
}

/**
 * **Ce qui, sur ses bons, retient la facture d'un groupe** — le verdict de v1
 * (`le-pointage-et-les-rattrapages.md`, « Les sérieux ») : le pointage, les
 * propositions qui attendent leur validation (§ 29), et les bloqueurs par bon
 * que l'émission lève (`order_unsettled`,
 * `order_delivery_unknown`), sur les bons qu'elle prendrait. Les manques du
 * vendeur et de l'acheteur sont dits à part, sur le payeur.
 */
export function orderBlockersOf(
  billable: readonly InvoiceableOrder[],
): readonly PointageOrderBlockerCode[] {
  const codes: PointageOrderBlockerCode[] = [];
  if (billable.some((order) => order.receivedOn === null)) {
    codes.push("order_delivery_unknown");
  }
  if (billable.some((order) => order.settlement === "unsettled")) {
    codes.push("order_unsettled");
  }
  if (billable.some((order) => order.notPointed === true)) {
    codes.push("order_not_pointed");
  }
  if (billable.some((order) => order.adjustmentPendingSince !== null)) {
    codes.push("adjustment_pending");
  }
  return codes;
}

/**
 * Une facture à venir (ou d'une clôture pas encore passée) : elle partira, ou
 * sera retenue — par un bloqueur de ses bons, ou faute d'un seul bon
 * facturable (l'émission la signale alors).
 */
export function pendingGroup(group: PayerInvoicePlan, judgement: GroupJudgement): BoardGroup {
  const orderBlockers = orderBlockersOf(group.billable);
  const retained = orderBlockers.length > 0 || group.billable.length === 0;
  return {
    ...groupFrame(group, judgement),
    verdict: retained ? "retained" : "will_leave",
    orderBlockers,
    periodQuote: !retained && judgement.periodQuote,
    retainedUntil: retained ? judgement.nextIssuesAt : null,
    resumedOn: null,
    retainedMessage: null,
  };
}

/**
 * Une facture retenue à une clôture passée, dont des bons attendent encore :
 * à émettre avant la clôture suivante du payeur, sinon ils partiront sur sa
 * facture (art. 289-I-3, dit à l'écran, § 28).
 */
export function retainedGroup(
  group: PayerInvoicePlan,
  judgement: GroupJudgement,
  message: string | null,
): BoardGroup {
  return {
    ...groupFrame(group, judgement),
    verdict: "retained",
    orderBlockers: orderBlockersOf(group.billable),
    periodQuote: false,
    retainedUntil: judgement.nextIssuesAt,
    resumedOn: null,
    retainedMessage: message,
  };
}

/** Le cadre commun d'un groupe : qui, quelle période, quels bons et leurs écarts. */
function groupFrame(
  group: PayerInvoicePlan,
  judgement: GroupJudgement,
): Pick<
  BoardGroup,
  | "payerId"
  | "payerName"
  | "collectionMeans"
  | "mandateReference"
  | "budgetCommitmentNumber"
  | "separateOrder"
  | "period"
  | "orders"
  | "toPointCount"
  | "payerBlockers"
> {
  const billable = new Set(group.billable.map((order) => order.orderId));
  const orders = [...group.billable, ...group.unbillable];
  return {
    payerId: group.payerId,
    payerName: judgement.payerName,
    collectionMeans: judgement.collectionMeans,
    mandateReference: group.mandate?.reference ?? null,
    budgetCommitmentNumber: blankToNull(group.budgetCommitment?.number ?? ""),
    ...(judgement.separateOrder === undefined ? {} : { separateOrder: judgement.separateOrder }),
    period: judgement.period,
    orders: orders.map((order) => ({
      order,
      billable: billable.has(order.orderId),
      settledOn: judgement.settledOn.get(order.orderId) ?? null,
      gaps: pointageGapsOf(order, judgement.openStops.has(order.orderId)),
    })),
    toPointCount: group.billable.filter((order) => order.notPointed === true).length,
    payerBlockers: judgement.payerBlockers,
  };
}

function blankToNull(value: string): string | null {
  return value === "" ? null : value;
}
