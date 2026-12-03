import type {
  IssuedInvoiceSummaryView,
  MyIssuedInvoicesView,
  MyIssuedInvoiceView,
} from "@lfd/contracts";

import type { Invoice } from "../../../invoicing/invoice/domain/entities/invoice.js";
import type { InvoicePeriodsReader } from "../domain/ports/invoice-periods.reader.js";
import type { InvoiceSettlementFactsReader } from "../domain/ports/invoice-settlement-facts.reader.js";
import { SEPA_CREDIT_TRANSFER } from "../../../invoicing/invoice/domain/entities/invoice.types.js";
import type { ChorusDepositStandingsReader } from "../domain/ports/chorus-deposit-standings.reader.js";
import { dueFactsOf } from "../../../invoicing/documents/domain/services/facturx-mentions.js";
import { settlementOf } from "../domain/services/invoice-settlement.js";
import { effectiveDueOn } from "../../../invoicing/documents/domain/services/public-invoice-due.js";
import {
  amountDueOf,
  filteredLedger,
  type LedgerEntry,
  type LedgerFilter,
} from "../domain/services/my-invoices-ledger.js";
import { summaryOf } from "./issued-invoice-view-support.js";

/** Les deux ports de lecture qu'une page « Mes factures » appelle, en plus du mur. */
export interface MyInvoicesReaders {
  readonly periods: InvoicePeriodsReader;
  readonly settlements: InvoiceSettlementFactsReader;
  /** Le dépôt Chorus des pièces publiques : leur échéance effective (T3′). */
  readonly chorus: ChorusDepositStandingsReader;
}

type Entry = LedgerEntry & { readonly view: MyIssuedInvoiceView };

/**
 * « Mes factures » d'une société, sur des pièces DÉJÀ passées au mur : le
 * règlement de chacune, le total dû sur TOUTES (§7.3), puis le filtre et
 * l'ordre — les plus récentes d'abord. Deux lectures par lot, quel que soit
 * le nombre de pièces. `today` (jour de Paris) juge le retard d'un virement.
 */
export async function myInvoicesViewOf(
  readers: MyInvoicesReaders,
  visible: readonly Invoice[],
  filter: LedgerFilter,
  today: string,
): Promise<MyIssuedInvoicesView> {
  const ids = visible.map((invoice) => invoice.id);
  const [periods, facts, standings] = await Promise.all([
    readers.periods.periodsOf(ids),
    readers.settlements.factsOf(ids),
    readers.chorus.standingsOf(ids),
  ]);
  const entries = visible.map((invoice): Entry => {
    const state = invoice.toState();
    const known = facts.get(invoice.id);
    const standing = standings.get(invoice.id) ?? null;
    const settlement = settlementOf({
      isCreditNote: invoice.isCreditNote,
      paidOn: state.prepayment?.paidOn ?? null,
      // Une facture publique : l'échéance part du dépôt sur Chorus (T3′).
      dueOn: effectiveDueOn(dueFactsOf(state), standing),
      debits: known?.debits ?? [],
      blocked: known?.blocked ?? false,
      paidByTransfer: state.paymentMeans?.code === SEPA_CREDIT_TRANSFER,
      transferReceivedOn: known?.transferReceivedOn ?? null,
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
