import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CardInvoicingReader } from "../../../domain/ports/card-invoicing.reader.js";
import type { CardInvoiceCandidate } from "../../../domain/services/card-invoicing.js";
import { RetailSalesStateReader } from "../../domain/ports/retail-sales-state.reader.js";
import type { RetailOrder, RetailOrderMoney } from "../../domain/services/retail-order.js";
import { RecordPastRetailSaleCommand } from "../commands/record-past-retail-sale.command.js";
import { RecordPastRetailSaleHandler } from "../commands/record-past-retail-sale.handler.js";
import { PastRetailSaleDesk } from "../services/past-retail-sale-desk.js";
import { PastRetailSaleEligibility } from "../services/past-retail-sale-eligibility.js";
import { RetailSaleRecorder } from "../services/retail-sale-recorder.js";
import {
  FixedEntities,
  InMemoryRetailSales,
  InMemoryStarts,
  InMemoryUnrecorded,
  RecordingCreditNotes,
  RecordingLock,
  retailMoney,
  retailOrder,
  StubRetailMoney,
  StubRetailOrders,
} from "./retail-sale-doubles.js";

/** Comparées entre elles seulement : la commande est d'avant la date de départ. */
export const PLACED = new Date("2026-10-04T09:00:00.000Z");
export const START = "2026-12-22";

/** Ce que la facture carte lit de la commande ; `null` : rien. */
export class CountingDelivery extends CardInvoicingReader {
  reads = 0;
  constructor(private readonly found: CardInvoiceCandidate | null) {
    super();
  }
  candidate(): Promise<CardInvoiceCandidate | null> {
    this.reads += 1;
    return Promise.resolve(this.found);
  }
}

class FixedState extends RetailSalesStateReader {
  constructor(private readonly start: string | null) {
    super();
  }
  startsOn(): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(this.start === null ? [] : [["le_1", this.start]]));
  }
  entitiesWithSales(): Promise<ReadonlySet<string>> {
    return Promise.reject(new Error("non utilisé"));
  }
  entitiesWithLedgerExport(): Promise<ReadonlySet<string>> {
    return Promise.reject(new Error("non utilisé"));
  }
  unrecorded() {
    return Promise.reject(new Error("non utilisé"));
  }
}

export interface PastWorld {
  readonly order?: Partial<RetailOrder> | null;
  readonly money?: Partial<RetailOrderMoney>;
  readonly startsOn?: string | null;
  readonly candidate?: CardInvoiceCandidate;
  readonly entities?: readonly string[];
}

/** Le geste et l'écran d'une vente passée, sur la même mémoire. */
export function pastWorld(given: PastWorld = {}) {
  const startsOn = given.startsOn === undefined ? START : given.startsOn;
  const lock = new RecordingLock();
  const orders = new StubRetailOrders(
    given.order === null ? null : retailOrder({ placedAt: PLACED, ...given.order }),
  );
  const money = new StubRetailMoney(retailMoney(given.money));
  const sales = new InMemoryRetailSales();
  const starts = new InMemoryStarts(startsOn);
  const unrecorded = new InMemoryUnrecorded();
  const entities = new FixedEntities(given.entities ?? ["le_1"]);
  const journal = new RecordingJournal();
  const creditNotes = new RecordingCreditNotes();
  const delivered = new CountingDelivery(given.candidate ?? null);
  const ids = new FixedIdGenerator("past");
  const clock = new FixedClock(new Date(0));
  const uow = new DirectUnitOfWork();
  const recorder = new RetailSaleRecorder(
    lock,
    orders,
    money,
    sales,
    starts,
    unrecorded,
    entities,
    journal,
    ids,
    clock,
    uow,
    creditNotes,
  );
  const eligibility = new PastRetailSaleEligibility(entities, money, delivered, ids, clock);
  const handler = new RecordPastRetailSaleHandler(
    lock,
    orders,
    sales,
    starts,
    eligibility,
    recorder,
    inMemoryIntents(),
    uow,
  );
  const desk = new PastRetailSaleDesk(orders, sales, new FixedState(startsOn), eligibility);
  return {
    lock,
    money,
    sales,
    unrecorded,
    journal,
    creditNotes,
    delivered,
    recorder,
    recordPast: (key = "k_1") =>
      handler.execute(new RecordPastRetailSaleCommand("ord_1", "staff_1", key)),
    seen: () => desk.of("ord_1"),
  };
}
