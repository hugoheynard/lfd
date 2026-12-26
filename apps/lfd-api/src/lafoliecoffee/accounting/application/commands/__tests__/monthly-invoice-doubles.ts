import {
  OrderDeliveryHistoryReader,
  type OrderDeliveryStopFact,
} from "../../../../../delivery/channels/commerce/index.js";
import { linkedOrderIds } from "../../services/__tests__/invoice-issuer-doubles.js";
import {
  OrderHandoverHistoryReader,
  type OrderHandoverHistoryFact,
} from "../../../../../handover/channels/commerce/index.js";
import { PendingProposalsReader } from "../../../adjustments/domain/ports/pending-proposals.reader.js";
import { PointageReader } from "../../../adjustments/domain/ports/pointage.reader.js";
import { BillingModeDatesReader } from "../../../domain/ports/billing-mode-dates.reader.js";
import { InvoiceIssuersReader } from "../../../domain/ports/invoice-issuers.reader.js";
import { InvoicingFloorReader } from "../../../domain/ports/invoicing-floor.reader.js";
import {
  CountingNumbering,
  MemoryInvoices,
} from "../../../../../invoicing/channels/__tests__/invoices-doubles.js";
import {
  MonthlyInvoiceOutcomes,
  type MonthlyInvoiceOutcomeKey,
} from "../../../domain/ports/monthly-invoice-outcomes.js";
import { MonthlyInvoicingReader } from "../../../domain/ports/monthly-invoicing.reader.js";
import { OrderBudgetCommitmentsReader } from "../../../domain/ports/order-budget-commitments.reader.js";
import { PayerCommitmentRequirementsReader } from "../../../domain/ports/payer-commitment-requirements.reader.js";
import type { PayerCommitmentSheet } from "../../../domain/services/public-commitment-blocker.js";
import type { InvoiceBudgetCommitment } from "../../../../../invoicing/channels/body/index.js";
import {
  PayerBillingModesReader,
  type PayerModeSegments,
} from "../../../domain/ports/payer-billing-modes.reader.js";
import { defaultModes, paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import type { ModeTimelines, PayerModeSegment } from "../../../domain/services/payer-timeline.js";
import type { BillingFollow } from "../../../domain/ports/statement-billing.reader.js";
import type { InvoiceSellerFacts } from "../../../domain/services/invoice-issuance-blockers.js";
import {
  invoiceGroupKey,
  type InvoiceableOrder,
} from "../../../domain/services/monthly-invoicing.js";
import type { ClosureStanding, SeparateOrder } from "../../../domain/services/separate-invoices.js";
import type { CollectionFormName } from "../../../domain/value-objects/collection-form.js";

/**
 * Doublés de la facture du mois (lot E4), chacun héritant de son port.
 * `uninvoicedOrders` rend les bons qu'aucune facture mémorisée ne porte :
 * un rejeu voit ce que le premier passage a écrit, comme la base.
 */

export { CountingNumbering, MemoryInvoices };

export class FakeMonthlyReader extends MonthlyInvoicingReader {
  floorAt: Date | null = null;
  orders: InvoiceableOrder[] = [];
  follows: BillingFollow[] = [];
  forms = new Map<string, CollectionFormName>();
  readonly asked: { readonly from: Date; readonly to: Date }[] = [];
  /** Les bons rangés dans un devis de période en attente (P2 bis) : écartés comme facturés. */
  readonly quotedOrders = new Set<string>();

  constructor(
    private readonly invoices: MemoryInvoices,
    private readonly outcomes: MemoryOutcomes,
  ) {
    super();
  }

  invoicingFloor(): Promise<Date | null> {
    return Promise.resolve(this.floorAt);
  }
  uninvoicedOrders(from: Date, to: Date): Promise<readonly InvoiceableOrder[]> {
    this.asked.push({ from, to });
    const taken = new Set(this.invoices.inserted.flatMap((invoice) => linkedOrderIds(invoice)));
    return Promise.resolve(
      this.orders.filter(
        (order) => !taken.has(order.orderId) && !this.quotedOrders.has(order.orderId),
      ),
    );
  }
  billingFollowsOf(): Promise<readonly BillingFollow[]> {
    return Promise.resolve(this.follows);
  }
  collectionFormsAt(): Promise<ReadonlyMap<string, CollectionFormName>> {
    return Promise.resolve(this.forms);
  }
  companyNames(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(ids.map((id) => [id, `Société ${id}`])));
  }
  invoicedGroups(legalEntityId: string, periodClosesAt: Date): Promise<ReadonlySet<string>> {
    return Promise.resolve(
      new Set(
        [...this.outcomes.rows.values()]
          .filter(
            (row) =>
              row.key.legalEntityId === legalEntityId &&
              row.key.periodClosesAt.getTime() === periodClosesAt.getTime() &&
              row.invoiceId !== null,
          )
          .map((row) => outcomeGroupKey(row.key)),
      ),
    );
  }
  /** Les issues écrites jusqu'ici, comme la base les rendrait. */
  closureStanding(_legalEntityId: string, closesAt: Date): Promise<ClosureStanding> {
    const rows = [...this.outcomes.rows.values()];
    const passed = rows.map((row) => row.key.periodClosesAt.getTime());
    return Promise.resolve({
      closesAt,
      lastRunClosure: passed.length === 0 ? null : new Date(Math.max(...passed)),
      blockedSeparateOrders: new Set(
        rows.flatMap((row) =>
          row.invoiceId === null && row.key.periodClosesAt.getTime() === closesAt.getTime()
            ? (row.key.separateOrderId ?? [])
            : [],
        ),
      ),
    });
  }
  separateOrdersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, SeparateOrder>> {
    return Promise.resolve(
      new Map(
        this.orders
          .filter((order) => orderIds.includes(order.orderId))
          .map(({ orderId, orderNumber }) => [orderId, { orderId, orderNumber }]),
      ),
    );
  }
}

function outcomeGroupKey(key: MonthlyInvoiceOutcomeKey): string {
  return invoiceGroupKey(
    key.payerCompanyId,
    key.mandateId,
    key.budgetCommitment,
    key.separateOrderId,
  );
}

export interface OutcomeRow {
  readonly key: MonthlyInvoiceOutcomeKey;
  readonly invoiceId: string | null;
  readonly message: string | null;
}

export class MemoryOutcomes extends MonthlyInvoiceOutcomes {
  readonly rows = new Map<string, OutcomeRow>();
  recordIssued(key: MonthlyInvoiceOutcomeKey, invoiceId: string): Promise<void> {
    this.rows.set(outcomeGroupKey(key), {
      key,
      invoiceId,
      message: null,
    });
    return Promise.resolve();
  }
  recordBlocked(key: MonthlyInvoiceOutcomeKey, message: string): Promise<boolean> {
    const group = outcomeGroupKey(key);
    const known = this.rows.get(group);
    if (known !== undefined && (known.invoiceId !== null || known.message === message)) {
      return Promise.resolve(false);
    }
    this.rows.set(group, { key, invoiceId: null, message });
    return Promise.resolve(true);
  }
}

/**
 * L'engagement que les bons portent MAINTENANT (E4″) : par défaut celui de
 * `FakeMonthlyReader.orders` ; `corrected` simule une correction passée entre
 * la préparation et le verrou.
 */
export class CurrentCommitments extends OrderBudgetCommitmentsReader {
  readonly corrected = new Map<string, InvoiceBudgetCommitment | null>();
  constructor(private readonly reader: FakeMonthlyReader) {
    super();
  }
  commitmentsOf(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, InvoiceBudgetCommitment | null>> {
    const byId = new Map(this.reader.orders.map((order) => [order.orderId, order]));
    return Promise.resolve(
      new Map(
        orderIds.flatMap((id) => {
          const order = byId.get(id);
          if (order === undefined) {
            return [];
          }
          const corrected = this.corrected.get(id);
          return [[id, corrected === undefined ? order.budgetCommitment : corrected] as const];
        }),
      ),
    );
  }
}

/** La fiche Chorus des payeurs publics ; aucune par défaut (tous privés). */
export class FixedCommitmentRequirements extends PayerCommitmentRequirementsReader {
  readonly requirements = new Map<string, PayerCommitmentSheet>();
  requirementsOf(): Promise<ReadonlyMap<string, PayerCommitmentSheet>> {
    return Promise.resolve(this.requirements);
  }
}

export class FixedIssuers extends InvoiceIssuersReader {
  constructor(private readonly issuers: readonly InvoiceSellerFacts[]) {
    super();
  }
  activeIssuers(): Promise<readonly InvoiceSellerFacts[]> {
    return Promise.resolve(this.issuers);
  }
}

export class NoHandovers extends OrderHandoverHistoryReader {
  facts = new Map<string, OrderHandoverHistoryFact>();
  ofOrders(): Promise<ReadonlyMap<string, OrderHandoverHistoryFact>> {
    return Promise.resolve(this.facts);
  }
}

/**
 * Chaque bon demandé a été retiré au comptoir à `handedOverAt` : la facture
 * date sa livraison de ce jour-là (M5, lot ZA — un bon sans date bloque).
 */
export class EveryOrderHandedOver extends OrderHandoverHistoryReader {
  constructor(private readonly handedOverAt: Date) {
    super();
  }
  ofOrders(orderIds: readonly string[]): Promise<ReadonlyMap<string, OrderHandoverHistoryFact>> {
    return Promise.resolve(
      new Map(
        orderIds.map((orderId) => [
          orderId,
          {
            orderId,
            handedOverAt: this.handedOverAt,
            via: "scan",
            atDoor: false,
            afterTheFact: null,
          },
        ]),
      ),
    );
  }
}

export class NoStops extends OrderDeliveryHistoryReader {
  ofOrders(): Promise<readonly OrderDeliveryStopFact[]> {
    return Promise.resolve([]);
  }
}

export class FixedFloor extends InvoicingFloorReader {
  constructor(private readonly at: Date | null) {
    super();
  }
  floor(): Promise<Date | null> {
    return Promise.resolve(this.at);
  }
}

/** Les dates des trois modes, les mêmes pour toute entité ; par défaut celles d'usine (M2). */
export class FixedModeDates extends BillingModeDatesReader {
  constructor(private readonly modes: ModeTimelines = defaultModes()) {
    super();
  }
  timelinesOf(): Promise<ModeTimelines> {
    return Promise.resolve(this.modes);
  }
}

/** Les payeurs qui ont choisi un mode ; aucun par défaut : tous mensuels (M2). */
export class FixedPayerModes extends PayerBillingModesReader {
  constructor(private readonly payers: readonly PayerModeSegments[] = []) {
    super();
  }
  segmentsOf(): Promise<readonly PayerModeSegments[]> {
    return Promise.resolve(this.payers);
  }
  segmentsOfPayer(
    _legalEntityId: string,
    payerCompanyId: string,
  ): Promise<readonly PayerModeSegment[]> {
    return Promise.resolve(
      this.payers.find((payer) => payer.payerCompanyId === payerCompanyId)?.segments ?? [],
    );
  }
}

/**
 * Un payeur hebdomadaire depuis le 1er janvier 2026 (une clôture du mensuel) :
 * ce qui remplace, depuis M4a, l'entité « au rythme hebdomadaire » des tests
 * d'avant — le relevé suit le payeur, plus l'entité.
 */
export function weeklySince2026(payerCompanyId: string): FixedPayerModes {
  return new FixedPayerModes([
    {
      payerCompanyId,
      segments: [
        {
          effectiveFrom: paris("2026-01-01"),
          mode: "weekly",
          writtenAt: paris("2026-01-01"),
        },
      ],
    },
  ]);
}

/**
 * Ce que le pointage répond à la facture : les bons que `unpointed` cite
 * retiennent leur facture. Vide par défaut — réglage éteint, rien n'est
 * retenu. Chaque appel est noté : la relecture sous verrou se vérifie.
 */
export class FixedPointage extends PointageReader {
  readonly unpointed = new Set<string>();
  readonly calls: (readonly string[])[] = [];
  unpointedAmong(orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    this.calls.push(orderIds);
    return Promise.resolve(new Set(orderIds.filter((id) => this.unpointed.has(id))));
  }
}

/**
 * Les propositions qui retiennent les bons : celles que `pending` cite, avec
 * l'instant de leur proposition. Vide par défaut — aucune proposition.
 */
export class FixedPendingProposals extends PendingProposalsReader {
  readonly pending = new Map<string, Date>();
  pendingAmong(orderIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    return Promise.resolve(
      new Map([...this.pending].filter(([orderId]) => orderIds.includes(orderId))),
    );
  }
}
