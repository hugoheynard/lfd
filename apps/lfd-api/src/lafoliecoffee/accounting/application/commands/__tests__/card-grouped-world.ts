import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { SELLER_FACTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { FixedInHousePayers } from "../../../../account/application/commands/__tests__/in-house-doubles.js";
import { CREDITOR } from "../../../domain/services/__tests__/collection-fixtures.js";
import {
  MemoryInvoiceOrderIds,
  memoryRequests,
} from "../../services/__tests__/invoice-issuer-doubles.js";
import {
  MemoryInvoiceNoticeHolds,
  noticeHolding,
} from "../../services/__tests__/invoice-notice-hold-doubles.js";
import { CardGroupedInvoicer } from "../../services/card-grouped-invoicer.js";
import { CardGroupedPayerInvoicing } from "../../services/card-grouped-payer-invoicing.js";
import { RefundReconciler } from "../../services/refund-reconciler.js";
import {
  CardGroupedOutcomeStore,
  FixedGroupedOrders,
  MemoryCardGroupedOutcomes,
  StoreCardGroupedOutcomeReader,
  StoreGroupingSettings,
} from "./card-grouped-doubles.js";
import {
  ChronologicalNumbering,
  FakeCardReader,
  MemoryCardOutcomes,
  MemoryOrderInvoices,
  MemoryRefunds,
  RecordingLock,
} from "./card-invoice-doubles.js";
import { PayerCardInvoicingStore } from "./card-invoicing-doubles.js";
import { FixedBuyers, FixedCreditors } from "./collection-doubles.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { FixedIssuers, MemoryInvoices } from "./monthly-invoice-doubles.js";
import { RecordingDurable } from "./notice-doubles.js";

/**
 * Les identifiants des factures regroupées. Distincts de ceux des avoirs, que
 * la porte des demandes tire de sa propre suite : deux suites qui partent du
 * même point donneraient à un avoir l'identifiant de sa facture, et
 * `invoice_order` en mémoire les confondrait.
 */
class GroupedInvoiceIds extends IdGenerator {
  private counter = 0;
  next(): string {
    this.counter += 1;
    return `01JBQ7Z5K8M3QT9P2X4G${String(this.counter).padStart(6, "0")}`;
  }
}

/**
 * La facture regroupée de la clôture câblée sur la mémoire de la facture
 * carte : une facture émise est vue par le lecteur des commandes, comme en
 * base. `autopilot` : l'interrupteur de l'émission automatique (coupé, l'avis
 * est retenu).
 */
export function groupedWorld(at: Date, options: { readonly autopilot?: boolean } = {}) {
  const invoices = new MemoryInvoices();
  const refunds = new MemoryRefunds();
  const reader = new FakeCardReader(invoices, refunds);
  const clock = new FixedClock(at);
  const uow = new DirectUnitOfWork();
  const events = new RecordingPublisher();
  const journal = new RecordingJournal();
  const requests = memoryRequests({
    numbering: new ChronologicalNumbering(),
    invoices,
    clock,
    events,
    uow,
    durable: new RecordingDurable(),
  });
  const reconciler = new RefundReconciler(
    new MemoryOrderInvoices(invoices),
    refunds,
    refunds.links,
    requests,
    new MemoryInvoiceOrderIds(),
    journal,
    events,
    clock,
    reader,
  );
  const orders = new FixedGroupedOrders();
  const lock = new RecordingLock();
  const groupedOutcomes = new CardGroupedOutcomeStore();
  const orderOutcomes = new MemoryCardOutcomes();
  const holds = new MemoryInvoiceNoticeHolds();
  const payer = new CardGroupedPayerInvoicing(
    orders,
    lock,
    reader,
    new StoreCardGroupedOutcomeReader(groupedOutcomes),
    new MemoryCardGroupedOutcomes(groupedOutcomes),
    orderOutcomes,
    new FixedCreditors(CREDITOR),
    new FixedIssuers([SELLER_FACTS]),
    new FixedBuyers(),
    requests,
    reconciler,
    noticeHolding(holds, options.autopilot ?? false, clock),
    events,
    new GroupedInvoiceIds(),
    uow,
  );
  const settings = new PayerCardInvoicingStore();
  const inHouse = new FixedInHousePayers();
  const invoicer = new CardGroupedInvoicer(new StoreGroupingSettings(settings), inHouse, payer);
  return {
    invoices,
    refunds,
    reader,
    orders,
    lock,
    groupedOutcomes,
    orderOutcomes,
    holds,
    events,
    journal,
    payer,
    reconciler,
    settings,
    inHouse,
    invoicer,
  };
}
