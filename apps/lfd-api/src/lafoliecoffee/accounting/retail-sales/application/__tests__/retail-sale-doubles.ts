import type { PrintableIdentityView } from "../../../../../legal-entities/channels/readings/index.js";
import { EntitiesInService } from "../../../../../legal-entities/channels/readings/index.js";
import { OrderCreditNotes } from "../../../domain/ports/order-credit-notes.js";
import { OrderInvoicingLock } from "../../../domain/ports/order-invoicing-lock.js";
import { RetailSale } from "../../domain/entities/retail-sale.js";
import { RetailSalesStart } from "../../domain/entities/retail-sales-start.js";
import {
  RetailOrderMoneyReader,
  RetailOrderReader,
} from "../../domain/ports/retail-order.reader.js";
import { RetailSaleRepository } from "../../domain/ports/retail-sale.repository.js";
import {
  RetailSalesStartConditionsReader,
  RetailSalesStartRepository,
} from "../../domain/ports/retail-sales-start.repository.js";
import {
  UnrecordedRetailSales,
  type UnrecordedRetailSale,
} from "../../domain/ports/unrecorded-retail-sales.js";
import type { RetailOrder, RetailOrderMoney } from "../../domain/services/retail-order.js";

export const ACCOUNT = "lfc-stripe";

/** 21,00 € à 5,5 %, livrés tels que commandés. */
export function retailOrder(over: Partial<RetailOrder> = {}): RetailOrder {
  return {
    orderId: "ord_1",
    orderNumber: "ORD-1",
    placedAt: new Date("2026-12-22T09:00:00.000Z"),
    clientele: "public",
    cancelled: false,
    regime: "paid",
    paidAt: new Date("2026-12-22T09:01:00.000Z"),
    billing: {
      totalCents: 2_100,
      vatShares: [{ rate: 5.5, amountCents: 110 }],
      settledOn: "2026-12-23",
    },
    partial: false,
    orderRates: [{ rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 }],
    notes: [{ rank: 1, rates: [{ rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 }] }],
    ...over,
  };
}

export function retailMoney(over: Partial<RetailOrderMoney> = {}): RetailOrderMoney {
  return {
    chargedCents: 2_100,
    refundedCents: 0,
    adjustmentRefundedCents: 0,
    adjustmentPending: false,
    adjustmentStopped: false,
    paymentAccounts: [ACCOUNT],
    refunds: [],
    ...over,
  };
}

export class RecordingLock extends OrderInvoicingLock {
  readonly locked: string[] = [];

  lock(orderId: string): Promise<void> {
    this.locked.push(orderId);
    return Promise.resolve();
  }
}

/** Retient les commandes dont on a demandé les avoirs. */
export class RecordingCreditNotes extends OrderCreditNotes {
  readonly asked: string[] = [];

  reconcile(orderId: string): Promise<number> {
    this.asked.push(orderId);
    return Promise.resolve(0);
  }
}

export class StubRetailOrders extends RetailOrderReader {
  constructor(public order: RetailOrder | null) {
    super();
  }

  orderOf(): Promise<RetailOrder | null> {
    return Promise.resolve(this.order);
  }
}

export class StubRetailMoney extends RetailOrderMoneyReader {
  reads = 0;

  constructor(public money: RetailOrderMoney | Error) {
    super();
  }

  moneyOf(): Promise<RetailOrderMoney> {
    this.reads += 1;
    return this.money instanceof Error ? Promise.reject(this.money) : Promise.resolve(this.money);
  }
}

/** Relit ce qu'il a écrit, comme la base : la vente rendue n'est plus neuve. */
export class InMemoryRetailSales extends RetailSaleRepository {
  readonly byOrder = new Map<string, RetailSale>();
  saves = 0;

  load(orderId: string): Promise<RetailSale | null> {
    return Promise.resolve(this.byOrder.get(orderId) ?? null);
  }

  save(sale: RetailSale): Promise<void> {
    this.saves += 1;
    const state = sale.toState();
    this.byOrder.set(state.orderId, RetailSale.fromState(state, sale.movements));
    return Promise.resolve();
  }
}

export class InMemoryStarts extends RetailSalesStartRepository {
  readonly saved: (string | null)[] = [];

  constructor(private startsOn: string | null) {
    super();
  }

  loadForSale(legalEntityId: string): Promise<RetailSalesStart> {
    return Promise.resolve(RetailSalesStart.fromState({ legalEntityId, startsOn: this.startsOn }));
  }

  loadForChange(legalEntityId: string): Promise<RetailSalesStart> {
    return this.loadForSale(legalEntityId);
  }

  save(start: RetailSalesStart): Promise<void> {
    this.startsOn = start.startsOn;
    this.saved.push(start.startsOn);
    return Promise.resolve();
  }
}

export class FixedStartConditions extends RetailSalesStartConditionsReader {
  constructor(
    private readonly sale: boolean,
    private readonly ledgerExport: boolean,
  ) {
    super();
  }

  hasSale(): Promise<boolean> {
    return Promise.resolve(this.sale);
  }

  hasLedgerExport(): Promise<boolean> {
    return Promise.resolve(this.ledgerExport);
  }
}

export class InMemoryUnrecorded extends UnrecordedRetailSales {
  readonly open = new Map<string, UnrecordedRetailSale>();

  report(sale: UnrecordedRetailSale): Promise<boolean> {
    const known = this.open.get(sale.orderId);
    this.open.set(sale.orderId, sale);
    return Promise.resolve(known?.reason !== sale.reason || known.message !== sale.message);
  }

  close(orderId: string): Promise<void> {
    this.open.delete(orderId);
    return Promise.resolve();
  }
}

/** Des sociétés en service, nommées d'après leur identifiant. */
export class FixedEntities extends EntitiesInService {
  constructor(private readonly ids: readonly string[]) {
    super();
  }

  list(): Promise<readonly PrintableIdentityView[]> {
    return Promise.resolve(this.ids.map(identityOf));
  }
}

function identityOf(id: string): PrintableIdentityView {
  return {
    id,
    name: `Société ${id}`,
    legalForm: "SAS",
    siren: "552100554",
    vatNumber: "FR89552100554",
    rcs: "Chambéry B 552 100 554",
    shareCapitalCents: 1_000_000,
    addressLines: [],
    archived: false,
  };
}
