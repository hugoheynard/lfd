import type { IssuedInvoiceSummaryView } from "@lfd/contracts";
import type { MyIssuedInvoicesView, MyIssuedInvoiceView } from "@lfd/shop-contracts";

import type { Invoice } from "../../../invoicing/channels/body/index.js";
import type { InvoicePeriodsReader } from "../domain/ports/invoice-periods.reader.js";
import type { InvoiceSettlementFactsReader } from "../domain/ports/invoice-settlement-facts.reader.js";
import type { SeparateInvoiceOrdersReader } from "../domain/ports/separate-invoice-orders.reader.js";
import { SEPA_CREDIT_TRANSFER } from "../../../invoicing/channels/body/index.js";
import type { ChorusStandings } from "../../../invoicing/channels/readings/index.js";
import { dueFactsOf } from "../../../invoicing/channels/documents/index.js";
import { settlementOf } from "../domain/services/invoice-settlement.js";
import { effectiveDueOn } from "../../../invoicing/channels/documents/index.js";
import {
  amountDueOf,
  filteredLedger,
  type LedgerEntry,
  type LedgerFilter,
} from "../domain/services/my-invoices-ledger.js";
import { summaryOf } from "./issued-invoice-view-support.js";
import type { InvoiceCardLinks } from "./services/invoice-card-links.js";

/** Les ports de lecture qu'une page « Mes factures » appelle, en plus du mur. */
export interface MyInvoicesReaders {
  readonly periods: InvoicePeriodsReader;
  readonly settlements: InvoiceSettlementFactsReader;
  /** Le dépôt Chorus des pièces publiques : leur échéance effective (T3′). */
  readonly chorus: ChorusStandings;
  /** Les factures à payer par carte : réglées par leur lien, et l'adresse du lien vivant. */
  readonly cardLinks: InvoiceCardLinks;
  /** La commande de chaque facture à part : deux factures d'une période se distinguent. */
  readonly separateOrders: SeparateInvoiceOrdersReader;
}

type Entry = LedgerEntry & { readonly view: MyIssuedInvoiceView };

/**
 * « Mes factures » d'une société, sur des pièces DÉJÀ passées au mur : le
 * règlement de chacune, le total dû sur TOUTES (§7.3), puis le filtre et
 * l'ordre — les plus récentes d'abord. Un nombre fixe de lectures par lot,
 * quel que soit le nombre de pièces. `today` (jour de Paris) juge le retard
 * d'un virement ou d'une carte. Une facture à payer par carte porte
 * l'adresse de son lien vivant tant qu'elle n'est pas réglée.
 */
export async function myInvoicesViewOf(
  readers: MyInvoicesReaders,
  visible: readonly Invoice[],
  filter: LedgerFilter,
  today: string,
): Promise<MyIssuedInvoicesView> {
  const ids = visible.map((invoice) => invoice.id);
  const [periods, facts, standings, cardLinks, separateOrders] = await Promise.all([
    readers.periods.periodsOf(ids),
    readers.settlements.factsOf(ids),
    readers.chorus.of(ids),
    readers.cardLinks.of(visible),
    readers.separateOrders.orderNumbersOf(ids),
  ]);
  const entries = visible.map((invoice): Entry => {
    const state = invoice.toState();
    const known = facts.get(invoice.id);
    const standing = standings.get(invoice.id) ?? null;
    const cardLink = cardLinks.get(invoice.id);
    const separateOrderNumber = separateOrders.get(invoice.id);
    const settlement = settlementOf({
      isCreditNote: invoice.isCreditNote,
      nothingDue: invoice.isNothingDue,
      creditedInFull: known?.creditedInFull ?? false,
      paidOn: state.prepayment?.paidOn ?? null,
      // Une facture publique : l'échéance part du dépôt sur Chorus (T3′).
      dueOn: effectiveDueOn(dueFactsOf(state), standing),
      debits: known?.debits ?? [],
      blocked: known?.blocked ?? false,
      paidByTransfer: state.paymentMeans?.code === SEPA_CREDIT_TRANSFER,
      transferReceivedOn: known?.transferReceivedOn ?? null,
      ...(cardLink === undefined ? {} : { cardLink: { settledOn: cardLink.settledOn } }),
      today,
    });
    return {
      number: state.number,
      isCreditNote: invoice.isCreditNote,
      issuedOn: state.issuedOn,
      totalTtcCents: invoice.totalTtcCents,
      settlement,
      view: {
        ...clientSummaryOf(invoice, periods.get(invoice.id) ?? null, standing, []),
        settlement,
        ...(separateOrderNumber === undefined ? {} : { separateOrderNumber }),
        payByCardUrl: cardLink?.payUrl ?? null,
      },
    };
  });
  return {
    invoices: filteredLedger(entries, filter).map((entry) => entry.view),
    amountDue: amountDueOf(entries),
  };
}

/** Le résumé que voit le client : sans les identifiants de commande, que seule la fiche staff lit. */
function clientSummaryOf(...args: Parameters<typeof summaryOf>): IssuedInvoiceSummaryView {
  const { orderIds: _staffOnly, ...summary } = summaryOf(...args);
  return summary;
}
