import type {
  BlockedRevenueClientView,
  ClosureBalanceCaseName,
  ClosureBalanceCaseView,
  ClosureBalanceView,
  ClosureInvoiceRowView,
  CollectionExclusionReasonView,
} from "@lfd/backoffice-contracts";

import type { OrderCollectionStateName } from "../../domain/entities/order-collection.js";
import type { InvoiceCollectionFacts } from "../../domain/ports/invoice-settlement-facts.reader.js";
import type { InvoiceCollectionMeans } from "../../domain/services/collection-assembly.js";
import type { CollectionMeans } from "../../domain/value-objects/collection-means.js";
import { settlementOf } from "../../domain/services/invoice-settlement.js";

/** Une facture émise de la clôture, et ce qu'on sait de son encaissement. */
export interface BalancedInvoice {
  readonly invoiceId: string;
  readonly payerCompanyId: string;
  readonly name: string;
  readonly totalCents: number;
  readonly dueOn: string | null;
  readonly means: InvoiceCollectionMeans;
  /** Absent : aucun prélèvement, aucun virement, aucun bon fermé. */
  readonly facts: InvoiceCollectionFacts | undefined;
  /** L'état de chacun de ses bons à régler. */
  readonly orderStates: readonly OrderCollectionStateName[];
  /** Un paiement par carte la règle (`InvoiceCardSettlements`) — lu pour le moyen carte seul. */
  readonly cardSettled: boolean;
}

/** Ce que le fichier ferait aujourd'hui des factures encore à prélever. */
export interface CollectionVerdicts {
  readonly collectable: ReadonlySet<string>;
  readonly excluded: ReadonlyMap<string, CollectionExclusionReasonView>;
  /** Le moyen que la fiche du payeur porte aujourd'hui. */
  readonly currentMeansOf: (payerId: string) => CollectionMeans;
}

interface Placement {
  readonly name: ClosureBalanceCaseName;
  readonly reason: CollectionExclusionReasonView | null;
}

/** L'ordre des cases : ce qui rentre, ce qui ne rentre pas, ce qui n'est plus attendu. */
const CASES: readonly ClosureBalanceCaseName[] = [
  "in_collection",
  "transfer_received",
  "transfer_expected",
  "transfer_overdue",
  "settled",
  "not_collectable",
  "rejected",
  "to_check",
  "written_off",
  "cancelled",
  "nothing_due",
];

const MISSING: ReadonlySet<ClosureBalanceCaseName> = new Set([
  "transfer_overdue",
  "not_collectable",
  "rejected",
  "to_check",
  "written_off",
]);

/**
 * **Le bilan d'une clôture.** Les factures émises se rangent par
 * {@link placeOf} ; celles qui partiront, par le moyen et le mandat que leur
 * ligne annonce. Une facture retenue ou un devis n'entre pas au total : elle
 * n'est pas facturée.
 *
 * @param verdicts `null` : le prélèvement n'est pas encore en service.
 */
export function closureBalance(
  issued: readonly BalancedInvoice[],
  rows: readonly ClosureInvoiceRowView[],
  verdicts: CollectionVerdicts | null,
  today: string,
): ClosureBalanceView {
  const upcoming = rows.filter((row) => row.status === "to_issue");
  const placed = [
    ...issued.map((invoice) => ({
      ...placeOf(invoice, verdicts, today),
      companyId: invoice.payerCompanyId,
      clientName: invoice.name,
      amountCents: invoice.totalCents,
    })),
    ...upcoming.map((row) => ({
      ...forecastOf(row),
      companyId: row.payerCompanyId,
      clientName: clientNameOf(row),
      amountCents: row.ttcCents,
    })),
  ];
  const centsOf = (status: ClosureInvoiceRowView["status"]): number =>
    sum(rows.filter((row) => row.status === status).map((row) => row.ttcCents));
  return {
    totalCents: sum(placed.map((row) => row.amountCents)),
    invoiceCount: placed.length,
    forecastCents: centsOf("to_issue"),
    missingCents: sum(placed.filter((row) => MISSING.has(row.name)).map((row) => row.amountCents)),
    cases: casesOf(placed),
    retainedCents: centsOf("retained"),
    quotedCents: centsOf("period_quote") + centsOf("quote_shelved"),
  };
}

/** L'enseigne, à défaut la raison sociale. */
export function clientNameOf(row: Pick<ClosureInvoiceRowView, "tradeName" | "legalName">): string {
  return row.tradeName.trim() === "" ? row.legalName : row.tradeName;
}

/**
 * **La case d'une facture émise — la première règle qui s'applique gagne.**
 *
 * 0. Au moyen carte : réglée par son lien, sinon à regarder.
 * 1. Son règlement, quand il est dit : rien à payer, virement, ligne d'un lot
 *    vivant ou retour de la banque (`settlementOf`, la table de « Mes factures »).
 * 2. Sinon elle attend d'être prélevée : le verdict du fichier aujourd'hui.
 * 3. Sinon ses bons sont fermés, tous de la même façon.
 * 4. Sinon son payeur est passé au virement depuis : elle se règle ainsi.
 * 5. Sinon `to_check` — une partie réglée autrement, un mandat chez une autre
 *    société. Mieux vaut une case à regarder qu'une facture rangée au hasard.
 */
export function placeOf(
  invoice: BalancedInvoice,
  verdicts: CollectionVerdicts | null,
  today: string,
): Placement {
  switch (invoice.means) {
    case "card":
      return invoice.cardSettled ? place("settled") : CARD_PLACE;
    case "sepa_debit":
    case "bank_transfer":
    case "nothing_due":
      return settledPlaceOf(invoice, verdicts, today);
    default: {
      const unknown: never = invoice.means;
      return unknown;
    }
  }
}

/**
 * Une facture à la carte (code 48) ne se prélève pas, et n'attend pas de
 * virement : réglée quand son lien l'a payée, elle est sinon IMPAYÉE et se
 * regarde (`to_check`, compté au manque) — à l'inverse du virement, tenu pour
 * reçu. Une carte acquittée n'est pas une facture de clôture.
 */
const CARD_PLACE: Placement = { name: "to_check", reason: null };

function settledPlaceOf(
  invoice: BalancedInvoice,
  verdicts: CollectionVerdicts | null,
  today: string,
): Placement {
  const transfer = invoice.means === "bank_transfer";
  const settlement = settlementOf({
    isCreditNote: false,
    nothingDue: invoice.means === "nothing_due",
    paidOn: null,
    dueOn: invoice.dueOn,
    debits: invoice.facts?.debits ?? [],
    blocked: invoice.facts?.blocked ?? false,
    paidByTransfer: transfer,
    transferReceivedOn: invoice.facts?.transferReceivedOn ?? null,
    today,
  });
  switch (settlement?.status) {
    case "nothing_due":
      return place("nothing_due");
    case "transfer_expected":
      return place("transfer_expected");
    case "transfer_overdue":
      return place("transfer_overdue");
    case "settled":
      return place(transfer ? "transfer_received" : "settled");
    case "card_paid":
      return place("settled");
    // Une facture à payer par carte est rangée avant (`placeOf`) ; la table reste totale.
    case "card_expected":
    case "card_overdue":
      return CARD_PLACE;
    case "collected":
      return place("in_collection");
    case "collection_rejected":
      return place("rejected");
    case "closed":
      return place("written_off");
    case "collection_planned":
    case "recollection_planned":
    case "processing":
    case undefined:
      return hasLiveDebit(invoice) && settlement?.status === "collection_planned"
        ? place("in_collection")
        : awaitingPlaceOf(invoice, verdicts, today);
  }
}

function hasLiveDebit(invoice: BalancedInvoice): boolean {
  return invoice.orderStates.includes("batched");
}

function awaitingPlaceOf(
  invoice: BalancedInvoice,
  verdicts: CollectionVerdicts | null,
  today: string,
): Placement {
  const reason = verdicts?.excluded.get(invoice.invoiceId);
  if (reason !== undefined) {
    return { name: "not_collectable", reason };
  }
  if (verdicts?.collectable.has(invoice.invoiceId) === true) {
    return place("in_collection");
  }
  const closed = closedPlaceOf(invoice.orderStates);
  if (closed !== null) {
    return closed;
  }
  if (!invoice.orderStates.every((state) => state === "due" || state === "excluded")) {
    return place("to_check");
  }
  if (verdicts === null) {
    return place("in_collection");
  }
  return verdicts.currentMeansOf(invoice.payerCompanyId) === "bank_transfer"
    ? placeOf({ ...invoice, means: "bank_transfer" }, verdicts, today)
    : place("to_check");
}

/** Tous ses bons fermés de la même façon ; `null` : pas tous, ou pas de la même. */
function closedPlaceOf(states: readonly OrderCollectionStateName[]): Placement | null {
  const only = new Set(states);
  if (states.length === 0) {
    return null;
  }
  if (only.size === 1 && only.has("cancelled")) {
    return place("cancelled");
  }
  if (only.size === 1 && only.has("written_off")) {
    return place("written_off");
  }
  return [...only].every(
    (state) => state === "settled_otherwise" || state === "settled_by_transfer",
  )
    ? place("settled")
    : null;
}

/** Une facture à venir : son moyen, et le mandat que l'émission y mettrait. */
function forecastOf(row: ClosureInvoiceRowView): Placement {
  const means = row.payment?.means;
  if (row.ttcCents === 0 || means === "nothing_due") {
    return place("nothing_due");
  }
  switch (means) {
    case "bank_transfer":
      return place("transfer_expected");
    case "card":
      return CARD_PLACE;
    case "sepa_debit":
    case undefined:
      return row.payment?.mandateReference == null
        ? { name: "not_collectable", reason: "no_mandate" }
        : place("in_collection");
    default: {
      const unknown: never = means;
      return unknown;
    }
  }
}

function place(name: ClosureBalanceCaseName): Placement {
  return { name, reason: null };
}

interface PlacedInvoice extends Placement {
  readonly companyId: string;
  readonly clientName: string;
  readonly amountCents: number;
}

function casesOf(placed: readonly PlacedInvoice[]): readonly ClosureBalanceCaseView[] {
  const groups = new Map<string, PlacedInvoice[]>();
  for (const row of placed) {
    const key = `${row.name}:${row.reason ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()]
    .flatMap((rows): readonly ClosureBalanceCaseView[] => {
      const [first] = rows;
      return first === undefined
        ? []
        : [
            {
              name: first.name,
              reason: first.reason,
              amountCents: sum(rows.map((row) => row.amountCents)),
              invoiceCount: rows.length,
              clients: clientsOf(rows),
            },
          ];
    })
    .sort((a, b) => CASES.indexOf(a.name) - CASES.indexOf(b.name) || b.amountCents - a.amountCents);
}

function clientsOf(rows: readonly PlacedInvoice[]): readonly BlockedRevenueClientView[] {
  const clients = new Map<string, BlockedRevenueClientView>();
  for (const { companyId, clientName, amountCents } of rows) {
    const known = clients.get(companyId)?.amountCents ?? 0;
    clients.set(companyId, { companyId, name: clientName, amountCents: known + amountCents });
  }
  return [...clients.values()].sort(
    (a, b) => b.amountCents - a.amountCents || a.name.localeCompare(b.name, "fr"),
  );
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
