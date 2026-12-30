import type {
  BlockedRevenueClientView,
  BlockedRevenueLineView,
  BlockedRevenueReasonView,
  BlockedRevenueStageView,
  BlockedRevenueView,
} from "@lfd/backoffice-contracts";

import type { BoardClosure } from "../../adjustments/domain/services/closure-board.js";
import type { BoardGroup } from "../../adjustments/domain/services/closure-board-group.js";
import { billedPayerOf } from "../../domain/services/billed-payer.js";
import { simulateInvoiceDossier } from "../../domain/services/invoice-dossier.js";
import type { InvoiceableOrder } from "../../domain/services/monthly-invoicing.js";
import type { ReadAssembly } from "../collection-constitution-support.js";

/** Ce que l'assemblage du fichier sait des bons qu'il écarte. */
export type JudgedCollection = Pick<
  ReadAssembly,
  "assembly" | "invoices" | "follows" | "companyNames"
>;

/** Un montant bloqué, avant regroupement. */
interface Blocked {
  readonly stage: BlockedRevenueStageView;
  readonly reason: BlockedRevenueReasonView;
  readonly companyId: string;
  readonly name: string;
  readonly amountCents: number;
}

const STAGES: readonly BlockedRevenueStageView[] = ["not_invoiced", "not_collectable", "upcoming"];

/**
 * **L'argent bloqué, par raison** — additionne ce que deux calculs disent
 * déjà : le tableau des clôtures (celui de « À pointer » et de l'émission) pour
 * ce qui n'est pas facturé, l'assemblage du fichier bancaire pour ce qui n'est
 * pas prélevable. Rien n'est rejugé ici.
 *
 * **Un bon ne compte qu'une fois.** Le tableau passe d'abord, la clôture la plus
 * récente en tête : une facture retenue en octobre et en novembre porte les
 * mêmes bons. L'assemblage ne compte ensuite que les bons que le tableau n'a
 * pas pris.
 *
 * Les bons de nos restaurants n'y sont pas : ils ne se facturent ni ne se
 * prélèvent, ce n'est pas de l'argent attendu.
 *
 * @param collection `null` : le prélèvement n'est pas encore en service.
 */
export function blockedRevenue(
  closures: readonly BoardClosure[],
  collection: JudgedCollection | null,
): BlockedRevenueView {
  const seen = new Set<string>();
  const newestFirst = [...closures].sort((a, b) => b.closesAt.getTime() - a.closesAt.getTime());
  const blocked = [
    ...newestFirst.flatMap((closure) =>
      closure.groups.flatMap((group) => notInvoiced(group, closure.passed, seen)),
    ),
    ...(collection === null ? [] : notCollectable(collection, seen)),
  ];
  const totalOf = (stage: BlockedRevenueStageView): number =>
    sum(blocked.filter((row) => row.stage === stage).map((row) => row.amountCents));
  const notInvoicedCents = totalOf("not_invoiced");
  const notCollectableCents = totalOf("not_collectable");
  return {
    notInvoicedCents,
    notCollectableCents,
    blockedCents: notInvoicedCents + notCollectableCents,
    upcomingCents: totalOf("upcoming"),
    lines: linesOf(blocked),
    collectionJudged: collection !== null,
  };
}

/**
 * Ce qu'une facture à venir laisse bloqué. Avant la clôture, seule compte la
 * fiche incomplète : un bon pas encore livré ou pas encore validé n'est pas un
 * manque, c'est le cycle qui court.
 */
function notInvoiced(group: BoardGroup, passed: boolean, seen: Set<string>): readonly Blocked[] {
  const incomplete = group.payerBlockers.length > 0;
  if (group.verdict === "resumed" || (!passed && !incomplete)) {
    return [];
  }
  const stage = passed ? "not_invoiced" : "upcoming";
  const row = (reason: BlockedRevenueReasonView, amountCents: number): Blocked => ({
    stage,
    reason,
    companyId: group.payerId,
    name: group.payerName,
    amountCents,
  });
  const left = group.orders.filter(({ order }) => !seen.has(order.orderId));
  const rows: Blocked[] = [];
  const billable = left.filter((entry) => entry.billable).map((entry) => entry.order);
  if (billable.length > 0 && (incomplete || group.verdict === "retained")) {
    claim(billable, seen);
    rows.push(row(reasonOf(group, incomplete), invoiceTotal(billable)));
  }
  if (passed) {
    const aside = left.filter((entry) => !entry.billable).map((entry) => entry.order);
    claim(aside, seen);
    rows.push(
      ...aside.map((order) =>
        row(
          order.settlement === "awaiting_remainder" ? "awaiting_remainder" : "unbillable",
          order.frozen.totalCents,
        ),
      ),
    );
  }
  return rows;
}

/** Une seule raison par facture : la fiche d'abord, sans elle rien d'autre ne suffit. */
function reasonOf(group: BoardGroup, incomplete: boolean): BlockedRevenueReasonView {
  return incomplete ? "payer_incomplete" : (group.orderBlockers[0] ?? "retained_at_closure");
}

/** Ce que l'émission facturerait : la TVA se calcule sur la facture, pas bon par bon. */
function invoiceTotal(orders: readonly InvoiceableOrder[]): number {
  return simulateInvoiceDossier(orders.map((order) => order.frozen)).invoice.vat.totalCents;
}

/**
 * Les bons que le fichier écarterait. Un bon facturé compte avec sa facture,
 * entière et pour son total figé ; un bon sans facture est encore corrigeable.
 */
function notCollectable(collection: JudgedCollection, seen: ReadonlySet<string>): Blocked[] {
  return [...ordersNotCollectable(collection, seen), ...manualNotCollectable(collection)];
}

/** Les factures libres écartées : déjà émises, elles n'ont pas de bon à compter. */
function manualNotCollectable(collection: JudgedCollection): readonly Blocked[] {
  return collection.assembly.manualExclusions.flatMap(({ invoice, reason }): readonly Blocked[] =>
    reason === "in_house_payer"
      ? []
      : [
          {
            stage: "not_collectable",
            reason,
            companyId: invoice.payerId,
            name: collection.companyNames.get(invoice.payerId) ?? invoice.payerId,
            amountCents: invoice.amountCents,
          },
        ],
  );
}

function ordersNotCollectable(
  collection: JudgedCollection,
  seen: ReadonlySet<string>,
): readonly Blocked[] {
  const invoices = new Set<string>();
  return collection.assembly.exclusions.flatMap(({ order, reason }): readonly Blocked[] => {
    if (reason === "in_house_payer" || seen.has(order.orderId)) {
      return [];
    }
    const invoice = collection.invoices.get(order.orderId);
    if (invoice !== undefined && invoices.has(invoice.invoiceId)) {
      return [];
    }
    if (invoice !== undefined) {
      invoices.add(invoice.invoiceId);
    }
    const companyId = billedPayerOf(order, collection.follows);
    return [
      {
        stage: invoice === undefined ? "upcoming" : "not_collectable",
        reason,
        companyId,
        name: collection.companyNames.get(companyId) ?? companyId,
        amountCents: invoice?.totalCents ?? order.totalCents,
      },
    ];
  });
}

function linesOf(blocked: readonly Blocked[]): readonly BlockedRevenueLineView[] {
  const groups = new Map<string, Blocked[]>();
  for (const row of blocked) {
    const key = `${row.stage}:${row.reason}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()]
    .flatMap((rows): readonly BlockedRevenueLineView[] => {
      const [first] = rows;
      return first === undefined
        ? []
        : [
            {
              stage: first.stage,
              reason: first.reason,
              amountCents: sum(rows.map((row) => row.amountCents)),
              clients: clientsOf(rows),
            },
          ];
    })
    .sort(
      (a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage) || b.amountCents - a.amountCents,
    );
}

function clientsOf(rows: readonly Blocked[]): readonly BlockedRevenueClientView[] {
  const clients = new Map<string, BlockedRevenueClientView>();
  for (const { companyId, name, amountCents } of rows) {
    const known = clients.get(companyId)?.amountCents ?? 0;
    clients.set(companyId, { companyId, name, amountCents: known + amountCents });
  }
  return [...clients.values()].sort(
    (a, b) => b.amountCents - a.amountCents || a.name.localeCompare(b.name, "fr"),
  );
}

function claim(orders: readonly InvoiceableOrder[], seen: Set<string>): void {
  for (const order of orders) {
    seen.add(order.orderId);
  }
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
