import type {
  InvoiceRecapCycleView,
  InvoiceRecapDeclarationView,
  InvoiceRecapDownloadView,
  InvoiceRecapPaymentMeans,
  InvoiceRecapRowView,
  InvoiceRecapSettlement,
  InvoiceRecapUnpaidReason,
} from "@lfd/backoffice-contracts";

import type { Invoice } from "../../../invoicing/channels/body/index.js";
import {
  BANK_CARD,
  SEPA_CREDIT_TRANSFER,
  SEPA_DIRECT_DEBIT,
  type InvoicePaymentMeans,
} from "../../../invoicing/channels/body/index.js";
import type { BillingCycle } from "../domain/services/billing-cycle.js";
import { periodLabelOf, periodMonthOf } from "../domain/services/invoicing-closures.js";

/** `AAAA-MM` → le premier jour du mois et celui du mois suivant (`AAAA-MM-JJ`). */
export function monthBounds(month: string): { readonly fromDay: string; readonly toDay: string } {
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  return {
    fromDay: `${month}-01`,
    toDay: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`,
  };
}

const MEANS_BY_CODE: Readonly<Record<InvoicePaymentMeans["code"], InvoiceRecapPaymentMeans>> = {
  [SEPA_DIRECT_DEBIT]: "sepa_debit",
  [BANK_CARD]: "card",
  [SEPA_CREDIT_TRANSFER]: "bank_transfer",
};

/** Ce que l'on sait du règlement d'une pièce, hors d'elle-même. */
export interface RecapSettlementFacts {
  /** Un rejet bancaire non résolu sur sa ligne de prélèvement. */
  readonly unresolvedReturn: boolean;
  /** Ce que le staff déclare, retraits compris (`declaredStateOf`) ; `null` : rien. */
  readonly declared: "unpaid" | "paid" | null;
  /**
   * Une facture à payer par carte (48 sans déjà payé) que son lien n'a pas
   * réglée : aucune ligne `invoice_card_settlement` (`InvoiceCardSettlements`).
   */
  readonly awaitingCard: boolean;
}

/**
 * Réglée sauf signal contraire — un virement est tenu pour reçu (Hugo,
 * 2026-12-02). La déclaration du staff fait foi ; sans elle, une facture à
 * payer par carte que son lien n'a pas réglée est impayée (le règlement carte
 * est un fait bancaire qu'on lit, pas un virement qu'on présume), puis un
 * rejet bancaire non résolu la dit impayée.
 */
export function settlementOf(
  isCreditNote: boolean,
  facts: RecapSettlementFacts,
): {
  readonly settlement: InvoiceRecapSettlement;
  readonly unpaidReason: InvoiceRecapUnpaidReason | null;
} {
  if (isCreditNote) {
    return { settlement: "not_applicable", unpaidReason: null };
  }
  if (facts.declared === "unpaid") {
    return { settlement: "unpaid", unpaidReason: "declared" };
  }
  if (facts.declared === "paid") {
    return { settlement: "paid", unpaidReason: null };
  }
  if (facts.awaitingCard) {
    return { settlement: "unpaid", unpaidReason: "card_unpaid" };
  }
  if (facts.unresolvedReturn) {
    return { settlement: "unpaid", unpaidReason: "bank_return" };
  }
  return { settlement: "paid", unpaidReason: null };
}

/** Les totaux de la page : le net facturé, et ce qui est dit impayé. */
export function recapTotalsOf(rows: readonly InvoiceRecapRowView[]): {
  readonly netTtcCents: number;
  readonly unpaidTtcCents: number;
} {
  return rows.reduce(
    (totals, row) => ({
      netTtcCents:
        totals.netTtcCents + (row.kind === "credit_note" ? -row.totalTtcCents : row.totalTtcCents),
      unpaidTtcCents: totals.unpaidTtcCents + (row.settlement === "unpaid" ? row.totalTtcCents : 0),
    }),
    { netTtcCents: 0, unpaidTtcCents: 0 },
  );
}

/** Ce qui nomme le PDF d'une pièce, avant numérotation. */
export interface RecapFileStem {
  readonly payerCompanyId: string;
  readonly isCreditNote: boolean;
  /** `AAAA-MM`. */
  readonly month: string;
  readonly stem: string;
}

/** Les caractères qu'un système de fichiers refuse, et les blancs répétés. */
function fileSafe(text: string): string {
  return text
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** `Enseigne-Raison sociale-MMAA` ; l'enseigne absente, ou égale à la raison sociale, est omise. */
export function fileStemOf(
  invoice: Invoice,
  tradeName: string | null,
  period: BillingCycle | null,
): RecapFileStem {
  const state = invoice.toState();
  const month = period === null ? state.issuedOn.slice(0, 7) : periodMonthOf(period.closesAt);
  const legal = fileSafe(`${state.buyer.name} ${state.buyer.legalForm}`);
  const trade = tradeName === null ? "" : fileSafe(tradeName);
  const names = trade === "" || trade === legal ? [legal] : [trade, legal];
  const mmyy = `${month.slice(5, 7)}${month.slice(2, 4)}`;
  return {
    payerCompanyId: state.buyer.companyId,
    isCreditNote: invoice.isCreditNote,
    month,
    stem: [...names, mmyy].join("-"),
  };
}

/**
 * Les noms de fichier d'une vue, dans l'ordre des pièces : `-n` numérote les
 * pièces d'un même client, d'un même mois et d'une même sorte quand il y en a
 * plusieurs — un rythme plus fin que le mensuel, ou des factures carte.
 */
export function fileNamesOf(stems: readonly RecapFileStem[]): readonly string[] {
  const keyOf = (stem: RecapFileStem): string =>
    `${stem.payerCompanyId}|${stem.month}|${String(stem.isCreditNote)}`;
  const totals = new Map<string, number>();
  stems.forEach((stem) => totals.set(keyOf(stem), (totals.get(keyOf(stem)) ?? 0) + 1));
  const seen = new Map<string, number>();
  return stems.map((stem) => {
    const key = keyOf(stem);
    const rank = (seen.get(key) ?? 0) + 1;
    seen.set(key, rank);
    const numbered = (totals.get(key) ?? 1) > 1 ? `${stem.stem}-${String(rank)}` : stem.stem;
    return `${numbered}${stem.isCreditNote ? "-avoir" : ""}.pdf`;
  });
}

/** Une ligne du récapitulatif. */
export function recapRowOf(
  invoice: Invoice,
  tradeName: string | null,
  period: BillingCycle | null,
  cycle: InvoiceRecapCycleView | null,
  facts: RecapSettlementFacts,
  file: {
    readonly fileName: string;
    readonly downloads: readonly InvoiceRecapDownloadView[];
    readonly declarations: readonly InvoiceRecapDeclarationView[];
  },
): InvoiceRecapRowView {
  const state = invoice.toState();
  return {
    invoiceId: state.id,
    number: state.number,
    kind: invoice.isCreditNote ? "credit_note" : "invoice",
    clientName: tradeName,
    legalName: `${state.buyer.name} ${state.buyer.legalForm}`.trim(),
    issuedOn: state.issuedOn,
    periodLabel: period === null ? null : periodLabelOf(period),
    totalTtcCents: state.vat.totalCents,
    paymentMeans: state.paymentMeans === null ? "none" : MEANS_BY_CODE[state.paymentMeans.code],
    cycle,
    ...settlementOf(invoice.isCreditNote, facts),
    // La règle est celle du bloc de la facture : le récap la lit, il ne la recopie pas.
    acquitted: invoice.isAcquitted,
    fileName: file.fileName,
    downloads: file.downloads,
    declarations: file.declarations,
    documentAvailable: state.documentKey !== null,
  };
}
