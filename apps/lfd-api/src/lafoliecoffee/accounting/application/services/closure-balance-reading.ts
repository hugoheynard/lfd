import type {
  ClosureBalanceView,
  ClosureInvoiceRowView,
  CollectionExclusionReasonView,
  MonthlyInvoiceView,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { InvoiceCardSettlements } from "../../../../invoicing/channels/readings/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceOrderStatesReader } from "../../domain/ports/invoice-order-states.reader.js";
import { InvoiceSettlementFactsReader } from "../../domain/ports/invoice-settlement-facts.reader.js";
import { parisDay } from "../../domain/services/pending-order-cycle.js";
import { CollectionAssemblyReaders } from "../collection-constitution-ports.js";
import type { ReadAssembly } from "../collection-constitution-support.js";
import { clientNameOf, closureBalance, type CollectionVerdicts } from "./closure-balance.js";
import { judgedCollection } from "./judged-collection.js";

/**
 * **Ce que le bilan d'une clôture lit**, en plus de ses factures : leurs
 * prélèvements, leurs virements et leurs règlements par carte, l'état de leurs
 * bons, et ce que le fichier en ferait aujourd'hui. Rien de plus tant qu'aucune facture n'est émise : la
 * prévision se lit sur les lignes à venir.
 */
@Injectable()
export class ClosureBalanceReading {
  constructor(
    private readonly settlements: InvoiceSettlementFactsReader,
    private readonly orders: InvoiceOrderStatesReader,
    private readonly readers: CollectionAssemblyReaders,
    private readonly clock: Clock,
    private readonly cardSettlements: InvoiceCardSettlements,
  ) {}

  async read(
    legalEntityId: string,
    issued: readonly MonthlyInvoiceView[],
    rows: readonly ClosureInvoiceRowView[],
  ): Promise<ClosureBalanceView> {
    const now = this.clock.now();
    if (issued.length === 0) {
      return closureBalance([], rows, null, parisDay(now));
    }
    const ids = issued.map((invoice) => invoice.invoiceId);
    const [facts, states, judged, cardSettled] = await Promise.all([
      this.settlements.factsOf(ids),
      this.orders.statesOf(ids),
      judgedCollection(this.readers, legalEntityId, now),
      this.cardSettlements.of(ids),
    ]);
    const names = new Map(rows.map((row) => [row.payerCompanyId, clientNameOf(row)]));
    const invoices = issued.map((invoice) => ({
      invoiceId: invoice.invoiceId,
      payerCompanyId: invoice.payerCompanyId,
      name: names.get(invoice.payerCompanyId) ?? invoice.payerName,
      totalCents: invoice.totalCents,
      // Une facture publique n'est jamais en retard avant son dépôt sur Chorus.
      dueOn: invoice.chorus === undefined ? invoice.dueOn : invoice.chorus.effectiveDueOn,
      means: invoice.collectionMeans ?? "sepa_debit",
      facts: facts.get(invoice.invoiceId),
      orderStates: states.get(invoice.invoiceId) ?? [],
      cardSettled: cardSettled.has(invoice.invoiceId),
    }));
    return closureBalance(
      invoices,
      rows,
      judged === null ? null : verdictsOf(judged),
      parisDay(now),
    );
  }
}

function verdictsOf(judged: ReadAssembly): CollectionVerdicts {
  const excluded = new Map<string, CollectionExclusionReasonView>();
  for (const { order, reason } of judged.assembly.exclusions) {
    const invoice = judged.invoices.get(order.orderId);
    if (invoice !== undefined) {
      excluded.set(invoice.invoiceId, reason);
    }
  }
  const settled = [...judged.assembly.debits.values()]
    .flat()
    .flatMap((debit) => (debit.settles.kind === "invoices" ? debit.settles.invoices : []));
  return {
    excluded,
    collectable: new Set(settled.map((invoice) => invoice.invoiceId)),
    currentMeansOf: (payerId) => judged.means.latest(payerId),
  };
}
