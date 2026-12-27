import type {
  ClosureInvoicePaymentView,
  ClosureInvoiceRowView,
  MonthlyInvoiceView,
  MonthlyPeriodQuoteView,
} from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";

import type { BoardClosure } from "../../adjustments/domain/services/closure-board.js";
import type { BoardGroup } from "../../adjustments/domain/services/closure-board-group.js";
import { upcomingInvoiceOf } from "../../adjustments/domain/services/upcoming-invoice.js";
import type { CollectionMeans } from "../../domain/value-objects/collection-means.js";
import type { PayerNames } from "../../domain/ports/payer-names.reader.js";
import { lastDayOf } from "../../domain/services/invoicing-closures.js";

/** Les trois montants figés d'une pièce émise (`InvoiceHeaders`). */
export interface IssuedAmounts {
  readonly htCents: number;
  readonly vatCents: number;
  readonly ttcCents: number;
}

/** Ce que la table d'une clôture assemble — tout est lu, rien n'est recalculé ici que la facture à venir. */
export interface ClosureInvoiceRowsInput {
  readonly closesAt: Date;
  /** La clôture du tableau du pointage pour `closesAt` ; `undefined` : aucune. */
  readonly board: BoardClosure | undefined;
  readonly issued: readonly MonthlyInvoiceView[];
  readonly issuedAmounts: ReadonlyMap<string, IssuedAmounts>;
  readonly shelvedQuotes: readonly MonthlyPeriodQuoteView[];
  readonly names: ReadonlyMap<string, PayerNames>;
}

/**
 * **Les factures d'une clôture, une ligne par facture**
 * (`plan-page-procedure-de-prelevement.md`, § 13) : les émises avec leurs
 * montants figés, les devis rangés, puis les factures à venir du tableau du
 * pointage, chiffrées par `simulateInvoiceDossier` sur leurs seuls bons
 * facturables — l'arithmétique de l'émission (`requestOf`).
 *
 * Un groupe « repris » n'a pas de ligne : ses bons sont partis sur une facture
 * suivante, qui a la sienne là où elle a été émise (§ 13.4, B2).
 */
export function closureInvoiceRows(
  input: ClosureInvoiceRowsInput,
): readonly ClosureInvoiceRowView[] {
  const upcoming = (input.board?.groups ?? [])
    .filter((group) => group.verdict !== "resumed")
    .map((group) => upcomingRow(group, input));
  return [
    ...byClient([
      ...input.issued.map((invoice) => issuedRow(invoice, input)),
      ...input.shelvedQuotes.map((quote) => shelvedRow(quote, input)),
    ]),
    ...byClient(upcoming),
  ];
}

function issuedRow(
  invoice: MonthlyInvoiceView,
  input: ClosureInvoiceRowsInput,
): ClosureInvoiceRowView {
  const amounts = input.issuedAmounts.get(invoice.invoiceId);
  return {
    key: `issued:${invoice.invoiceId}`,
    payerCompanyId: invoice.payerCompanyId,
    ...namesOf(invoice.payerCompanyId, invoice.payerName, input.names),
    day: invoice.issuedOn,
    dayKind: "issued",
    orderCount: invoice.orderCount,
    orderIds: [],
    htCents: amounts?.htCents ?? null,
    vatCents: amounts?.vatCents ?? null,
    ttcCents: amounts?.ttcCents ?? invoice.totalCents,
    status: "issued",
    payment:
      invoice.collectionMeans === undefined
        ? null
        : { means: invoice.collectionMeans, mandateReference: invoice.mandateReference },
    commitmentNumber: null,
    ...(invoice.separateOrder === undefined ? {} : { separateOrder: invoice.separateOrder }),
    number: invoice.number,
    notice: invoice.notice ?? null,
    ...NO_BLOCKERS,
  };
}

function shelvedRow(
  quote: MonthlyPeriodQuoteView,
  input: ClosureInvoiceRowsInput,
): ClosureInvoiceRowView {
  return {
    key: `quote:${quote.quoteId}`,
    payerCompanyId: quote.payerCompanyId,
    ...namesOf(quote.payerCompanyId, quote.payerName, input.names),
    day: instantToLocal(new Date(quote.createdAt)).day,
    dayKind: "shelved",
    orderCount: quote.orderCount,
    orderIds: [],
    // Un devis n'est pas une facture : il ne porte que son TTC (§ 13.4, S6).
    htCents: null,
    vatCents: null,
    ttcCents: quote.totalCents,
    status: "quote_shelved",
    payment: null,
    commitmentNumber: null,
    number: `${quote.number} · v${quote.version}`,
    notice: null,
    ...NO_BLOCKERS,
  };
}

function upcomingRow(group: BoardGroup, input: ClosureInvoiceRowsInput): ClosureInvoiceRowView {
  const { billable, htCents, vatCents, ttcCents } = upcomingInvoiceOf(group);
  const retained = group.verdict === "retained";
  return {
    key: upcomingKeyOf(group),
    payerCompanyId: group.payerId,
    ...namesOf(group.payerId, group.payerName, input.names),
    ...dayOf(group, input),
    orderCount: billable.length,
    orderIds: billable.map((order) => order.orderId),
    htCents,
    vatCents,
    ttcCents,
    status: retained ? "retained" : group.periodQuote ? "period_quote" : "to_issue",
    payment:
      group.collectionMeans === null
        ? null
        : {
            means: upcomingMeansOf(group.collectionMeans),
            mandateReference: group.mandateReference,
          },
    commitmentNumber: group.budgetCommitmentNumber,
    ...(group.separateOrder === undefined ? {} : { separateOrder: { ...group.separateOrder } }),
    number: null,
    notice: null,
    orderBlockers: [...group.orderBlockers],
    payerBlockers: group.payerBlockers.map(({ code, message }) => ({ code, message })),
    retainedMessage: group.retainedMessage,
  };
}

/** La clé d'une facture à venir : ce qui la distingue des autres du même payeur. */
function upcomingKeyOf(group: BoardGroup): string {
  const usual = `upcoming:${group.payerId}:${group.mandateReference ?? ""}:${group.budgetCommitmentNumber ?? ""}`;
  return group.separateOrder === undefined ? usual : `${usual}:${group.separateOrder.orderId}`;
}

/**
 * Avant le passage de la clôture, toute facture à venir est prévue la veille
 * de la clôture ; après, une facture retenue est à émettre avant le passage de
 * la clôture suivante du payeur (§ 13.4, S3).
 */
function dayOf(
  group: BoardGroup,
  input: ClosureInvoiceRowsInput,
): Pick<ClosureInvoiceRowView, "day" | "dayKind"> {
  if (input.board?.passed !== true || group.verdict !== "retained") {
    return { day: lastDayOf(input.closesAt), dayKind: "planned" };
  }
  const until = group.retainedUntil;
  return { day: until === null ? null : instantToLocal(until).day, dayKind: "before" };
}

/** Les noms d'aujourd'hui ; à défaut, la raison sociale que la pièce ou l'issue a figée. */
function namesOf(
  payerId: string,
  frozenName: string,
  names: ReadonlyMap<string, PayerNames>,
): Pick<ClosureInvoiceRowView, "tradeName" | "legalName"> {
  const known = names.get(payerId);
  return known === undefined
    ? { tradeName: "", legalName: frozenName }
    : { tradeName: known.tradeName, legalName: known.legalName };
}

function byClient(rows: readonly ClosureInvoiceRowView[]): readonly ClosureInvoiceRowView[] {
  return [...rows].sort(
    (a, b) =>
      displayName(a).localeCompare(displayName(b), "fr") || a.key.localeCompare(b.key, "fr"),
  );
}

function displayName(row: ClosureInvoiceRowView): string {
  return row.tradeName.trim() === "" ? row.legalName : row.tradeName;
}

const NO_BLOCKERS = { orderBlockers: [], payerBlockers: [], retainedMessage: null } as const;

/**
 * Le moyen que la facture à émettre figera : celui du payeur, sauf la carte
 * par lien, qui se fige en carte (code 48) — la valeur que la ligne d'une
 * facture émise sert déjà.
 */
function upcomingMeansOf(means: CollectionMeans): ClosureInvoicePaymentView["means"] {
  switch (means) {
    case "sepa_debit":
    case "bank_transfer":
      return means;
    case "card_link":
      return "card";
    default: {
      const unknown: never = means;
      return unknown;
    }
  }
}
