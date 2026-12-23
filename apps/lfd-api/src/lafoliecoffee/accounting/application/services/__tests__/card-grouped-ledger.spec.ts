import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
import { SELLER_FACTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import type { CardInvoiceCandidate } from "../../../domain/services/card-invoicing.js";
import { documentEntries, type LedgerLine } from "../../../domain/services/ledger-entries.js";
import { paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { frozenOrder } from "../../../domain/services/__tests__/collection-fixtures.js";
import { IssueCardInvoiceCommand } from "../../commands/issue-card-invoice.command.js";
import { cardWorld } from "../../commands/__tests__/card-invoice-doubles.js";
import { groupedWorld } from "../../commands/__tests__/card-grouped-world.js";

/**
 * **L'export comptable (VE3) d'une facture regroupée** (`plan-facture-carte-regroupee.md`,
 * § 8.7) : la facture acquittée de trois commandes écrit, compte par compte,
 * les mêmes montants que leurs trois factures carte. L'export ne lit que la
 * ventilation de la pièce (`documentEntries`), jamais son paiement : une 380
 * prépayée n'y a pas d'écriture de plus.
 */

const AT = paris("2026-09-30", "23:57");

/**
 * Une commande d'une ligne : son prix unitaire (millicentimes, quantité 1) et
 * son HT, donnés ensemble — 5,5 % de chacun tombe pile.
 */
function order(id: string, unitPriceMillicents: number, lineCents: number): CardInvoiceCandidate {
  const paidAt = paris("2026-09-15", "09:00");
  const base = frozenOrder(`ORD-${id}`, paidAt);
  const vatCents = Math.round(lineCents * 0.055);
  const frozen = {
    ...base,
    lines: base.lines.map((line) => ({
      ...line,
      unitPriceMillicents,
      lineTotalCents: lineCents,
    })),
    vatShares: [{ rate: 5.5, amountCents: vatCents }],
    vatCents,
    totalCents: lineCents + vatCents,
  };
  return {
    orderId: id,
    orderNumber: `ORD-${id}`,
    companyId: "c_port",
    billedCompanyId: null,
    placedAt: paidAt,
    clientele: "pro",
    cancelled: false,
    paymentStatus: "paid",
    totalCents: frozen.totalCents,
    billableCents: frozen.totalCents,
    paidAt,
    handedOverAt: paidAt,
    receivedOn: "2026-09-15",
    settledOn: "2026-09-15",
    invoiced: false,
    chargedCents: frozen.totalCents,
    refundedCents: 0,
    adjustmentRefundedCents: 0,
    adjustmentPending: false,
    adjustmentStopped: false,
    follows: [],
    frozen,
    deliveryNoteNumbers: [],
  };
}

/** Les écritures d'une pièce, comme l'export les écrit (comptes du journal VE3). */
function entriesOf(invoice: Invoice | undefined): readonly LedgerLine[] {
  const state = invoice?.toState();
  if (state === undefined) {
    return [];
  }
  return documentEntries({
    kind: "invoice",
    number: state.number,
    issuedOn: state.issuedOn,
    customerAccount: "CPORT",
    label: "Le Port",
    channel: "stripe_lfc",
    totalHtCents: state.vat.taxableBaseCents,
    totalVatCents: state.vat.vatCents,
    totalTtcCents: state.vat.totalCents,
    categories: state.vat.categories.map((category) => ({
      ratePercent: category.rate,
      taxableBaseCents: category.taxableBaseCents,
      vatCents: category.vatCents,
    })),
    salesAccounts: [{ ratePercent: 5.5, account: "70110000" }],
  });
}

/** Débit − crédit, par compte. */
function balances(lines: readonly LedgerLine[]): ReadonlyMap<string, number> {
  const byAccount = new Map<string, number>();
  for (const line of lines) {
    const signed = (line.debitCents ?? 0) - (line.creditCents ?? 0);
    byAccount.set(line.account, (byAccount.get(line.account) ?? 0) + signed);
  }
  return byAccount;
}

describe("la facture regroupée à l'export comptable (VE3)", () => {
  it("écrit, compte par compte, ce qu'écriraient les factures carte de ses commandes", async () => {
    const orders = [
      order("o_1", 1_000_000, 1_000),
      order("o_2", 2_000_000, 2_000),
      order("o_3", 3_000_000, 3_000),
    ];

    const grouped = groupedWorld(AT);
    for (const candidate of orders) {
      grouped.reader.orders.set(candidate.orderId, candidate);
    }
    grouped.orders.byPayer.set("c_port", ["o_1", "o_2", "o_3"]);
    await grouped.payer.issue({
      legalEntity: { id: SELLER_FACTS.legalEntityId, name: "La Folie Douce" },
      payerCompanyId: "c_port",
      period: { startsAt: paris("2026-09-01"), closesAt: paris("2026-10-01") },
      issuedOn: "2026-09-30",
      at: AT,
    });

    const single = cardWorld(AT);
    for (const candidate of orders) {
      single.reader.orders.set(candidate.orderId, candidate);
      await single.handler.execute(new IssueCardInvoiceCommand(candidate.orderId));
    }

    expect(grouped.invoices.inserted).toHaveLength(1);
    expect(single.invoices.inserted).toHaveLength(3);
    expect(balances(entriesOf(grouped.invoices.inserted[0]))).toEqual(
      balances(single.invoices.inserted.flatMap((invoice) => entriesOf(invoice))),
    );
  });
});
