import type { LegalEntitySubject } from "../../../domain/events/legal-entity.events.js";
import {
  CardGroupedClosureInvoicing,
  type CardGroupedIssue,
} from "../../../domain/ports/card-grouped-closure-invoicing.js";
import type { InvoicingCalendar } from "../../../domain/services/invoicing-calendar.js";
import {
  CardGroupedInvoiceOutcomes,
  CardGroupedOutcomeReader,
  type CardGroupedOutcome,
  type CardGroupedOutcomeKey,
} from "../../../domain/ports/card-grouped-invoice-outcomes.js";
import { CardGroupedOrdersReader } from "../../../domain/ports/card-grouped-orders.reader.js";
import { CardGroupingSettingsReader } from "../../../domain/ports/card-grouping-settings.reader.js";
import type { BillingCycle } from "../../../domain/services/billing-cycle.js";
import type { PayerCardGroupingEntry } from "../../../domain/services/card-grouping-timeline.js";
import type { PayerCardInvoicingStore } from "./card-invoicing-doubles.js";

/**
 * Doublés de la facture carte regroupée (G2, G3), chacun héritant de son
 * port. L'issue a UN magasin que le lecteur et l'écrivain partagent, comme
 * la table — et sa règle : une issue `issued` ne se défait pas.
 */
export class CardGroupedOutcomeStore {
  readonly rows: {
    readonly key: CardGroupedOutcomeKey;
    outcome: CardGroupedOutcome;
    invoiceId: string | null;
    message: string | null;
  }[] = [];

  find(key: CardGroupedOutcomeKey): CardGroupedOutcomeStore["rows"][number] | undefined {
    return this.rows.find(
      (row) =>
        row.key.legalEntityId === key.legalEntityId &&
        row.key.payerCompanyId === key.payerCompanyId &&
        row.key.periodClosesAt.getTime() === key.periodClosesAt.getTime(),
    );
  }
}

export class StoreCardGroupedOutcomeReader extends CardGroupedOutcomeReader {
  constructor(private readonly store: CardGroupedOutcomeStore) {
    super();
  }

  outcomeOf(key: CardGroupedOutcomeKey): Promise<CardGroupedOutcome | null> {
    return Promise.resolve(this.store.find(key)?.outcome ?? null);
  }
}

export class MemoryCardGroupedOutcomes extends CardGroupedInvoiceOutcomes {
  constructor(private readonly store: CardGroupedOutcomeStore) {
    super();
  }

  recordIssued(key: CardGroupedOutcomeKey, invoiceId: string): Promise<void> {
    this.write(key, "issued", invoiceId, null);
    return Promise.resolve();
  }

  recordEmpty(key: CardGroupedOutcomeKey): Promise<void> {
    this.write(key, "empty", null, null);
    return Promise.resolve();
  }

  recordBlocked(key: CardGroupedOutcomeKey, message: string): Promise<boolean> {
    const known = this.store.find(key);
    if (known?.outcome === "blocked" && known.message === message) {
      return Promise.resolve(false);
    }
    this.write(key, "blocked", null, message);
    return Promise.resolve(true);
  }

  private write(
    key: CardGroupedOutcomeKey,
    outcome: CardGroupedOutcome,
    invoiceId: string | null,
    message: string | null,
  ): void {
    const known = this.store.find(key);
    if (known === undefined) {
      this.store.rows.push({ key, outcome, invoiceId, message });
      return;
    }
    if (known.outcome === "issued") {
      throw new Error("card_grouped_invoice_outcome_final : une issue émise ne se défait pas");
    }
    known.outcome = outcome;
    known.invoiceId = invoiceId;
    known.message = message;
  }
}

/** L'assiette donnée : par payeur, les commandes rendues (l'ordre est celui qu'on lui donne). */
export class FixedGroupedOrders extends CardGroupedOrdersReader {
  readonly byPayer = new Map<string, readonly string[]>();
  readonly asked: { readonly payerCompanyId: string; readonly period: BillingCycle }[] = [];

  uninvoicedOf(payerCompanyId: string, period: BillingCycle): Promise<readonly string[]> {
    this.asked.push({ payerCompanyId, period });
    return Promise.resolve(this.byPayer.get(payerCompanyId) ?? []);
  }
}

/** Les réglages de tous les payeurs, lus dans le magasin du réglage (G1). */
export class StoreGroupingSettings extends CardGroupingSettingsReader {
  constructor(private readonly store: PayerCardInvoicingStore) {
    super();
  }

  settingsOf(
    legalEntityId: string,
  ): Promise<ReadonlyMap<string, readonly PayerCardGroupingEntry[]>> {
    const byPayer = new Map<string, PayerCardGroupingEntry[]>();
    for (const row of this.store.rows.filter((r) => r.legalEntityId === legalEntityId)) {
      byPayer.set(row.payerCompanyId, [...(byPayer.get(row.payerCompanyId) ?? []), row]);
    }
    return Promise.resolve(byPayer);
  }
}

/** La facture de période sans payeur regroupé : rien n'est émis, l'appel est noté. */
export class RecordingClosureCardGrouping extends CardGroupedClosureInvoicing {
  readonly calls: { readonly legalEntityId: string; readonly closesAt: Date }[] = [];

  issueAt(
    legalEntity: LegalEntitySubject,
    _calendar: InvoicingCalendar,
    closesAt: Date,
  ): Promise<readonly CardGroupedIssue[]> {
    this.calls.push({ legalEntityId: legalEntity.id, closesAt });
    return Promise.resolve([]);
  }
}
