import type { NamedPayer } from "../../../domain/entities/payer-billing-mode-history.js";
import { PayerCardInvoicingHistory } from "../../../domain/entities/payer-card-invoicing-history.js";
import { PayerCardInvoicingReader } from "../../../domain/ports/payer-card-invoicing.reader.js";
import { PayerCardInvoicingRepository } from "../../../domain/ports/payer-card-invoicing.repository.js";
import { PayerCardOrdersAwaitingInvoiceReader } from "../../../domain/ports/payer-card-orders-awaiting-invoice.reader.js";
import type { PayerCardGroupingEntry } from "../../../domain/services/card-grouping-timeline.js";

/**
 * Doublés de la facture carte d'un payeur (G1). Le dépôt et le lecteur
 * partagent UN magasin, comme la table ; `save` n'écrit que ce que
 * l'historique dit neuf ou annulé — la discipline de l'adaptateur append-only.
 */
export class PayerCardInvoicingStore {
  readonly rows: (PayerCardGroupingEntry & {
    readonly legalEntityId: string;
    readonly payerCompanyId: string;
  })[] = [];
  saves = 0;
}

export class InMemoryPayerCardInvoicing extends PayerCardInvoicingRepository {
  constructor(private readonly store: PayerCardInvoicingStore) {
    super();
  }

  load(legalEntityId: string, payer: NamedPayer): Promise<PayerCardInvoicingHistory> {
    const entries = this.store.rows.filter(
      (row) => row.legalEntityId === legalEntityId && row.payerCompanyId === payer.id,
    );
    return Promise.resolve(PayerCardInvoicingHistory.reconstitute(legalEntityId, payer, entries));
  }

  save(history: PayerCardInvoicingHistory): Promise<void> {
    const record = history.toPersistence();
    this.store.saves += 1;
    for (const entry of record.entries) {
      const row = {
        ...entry,
        legalEntityId: record.legalEntityId,
        payerCompanyId: record.payerCompanyId,
      };
      if (record.freshIds.includes(entry.id)) {
        this.store.rows.push(row);
      } else if (record.cancelledIds.includes(entry.id)) {
        const index = this.store.rows.findIndex((stored) => stored.id === entry.id);
        this.store.rows[index] = row;
      }
    }
    return Promise.resolve();
  }
}

export class StorePayerCardInvoicingReader extends PayerCardInvoicingReader {
  constructor(private readonly store: PayerCardInvoicingStore) {
    super();
  }

  entriesOf(
    legalEntityId: string,
    payerCompanyId: string,
  ): Promise<readonly PayerCardGroupingEntry[]> {
    return Promise.resolve(
      this.store.rows.filter(
        (row) => row.legalEntityId === legalEntityId && row.payerCompanyId === payerCompanyId,
      ),
    );
  }
}

/**
 * Les payeurs qui ont une commande carte encaissée sans facture — ce qu'on lui
 * donne. Note qui a été interrogé, pour prouver que la lecture suit le verrou.
 */
export class FixedCardOrdersAwaitingInvoice extends PayerCardOrdersAwaitingInvoiceReader {
  readonly asked: string[] = [];

  constructor(
    private readonly awaiting: ReadonlySet<string>,
    private readonly onAsk: (payerCompanyId: string) => void = () => undefined,
  ) {
    super();
  }

  hasCardOrderAwaitingInvoice(payerCompanyId: string): Promise<boolean> {
    this.asked.push(payerCompanyId);
    this.onAsk(payerCompanyId);
    return Promise.resolve(this.awaiting.has(payerCompanyId));
  }
}
