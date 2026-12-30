import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import {
  InsideUnitOfWork,
  SealingIntentLedger,
} from "../../../../../platform/intent/__tests__/sealing-intent-ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { OrderCollection } from "../../../domain/entities/order-collection.js";
import type { TransferInvoice } from "../../../domain/entities/received-bank-transfer.js";
import { RecordBankTransferCommand } from "../record-bank-transfer.command.js";
import { RecordBankTransferHandler } from "../record-bank-transfer.handler.js";
import {
  LoggingInvoicingLock,
  MemoryBankTransfers,
  MemoryInvoiceSettlements,
  StoreTransferInvoices,
} from "./bank-transfer-doubles.js";
import { MemoryInvoiceCollections, MemoryOrderCollections } from "./collection-doubles.js";
import { declaredEntity, SettingSteps, StepEntities } from "./mandate-setting-doubles.js";

/**
 * Le monde de « virement reçu » (V7), partagé par ses suites : deux factures
 * au virement, trois bons dus, les doubles du bloc `payment` et du registre
 * du bloc `invoicing`, un journal commun qui dit l'ordre des écritures.
 */
/** Horloge FIXE : le jour de réception est comparé à son jour de Paris, rien d'autre. */
export const NOW = new Date("2026-11-20T09:00:00.000Z");

export const invoice = (over: Partial<TransferInvoice> = {}): TransferInvoice => ({
  invoiceId: "inv_1",
  number: "FA-LFD-2026-000001",
  legalEntityId: "le1",
  payerCompanyId: "cmp_port",
  payerName: "Boulangerie du Port",
  paymentMeansCode: "58",
  payerMovedToTransfer: false,
  isCreditNote: false,
  remainingCents: 12_000,
  settledByTransferId: null,
  orderIds: ["o2", "o1"],
  ...over,
});
export const SECOND = invoice({
  invoiceId: "inv_2",
  number: "FA-LFD-2026-000002",
  remainingCents: 3_455,
  orderIds: ["o3"],
});

/** Les bons en mémoire, qui comptent leurs écritures. */
class CountingOrderCollections extends MemoryOrderCollections {
  saves = 0;
  override saveAll(collections: readonly OrderCollection[]): Promise<void> {
    this.saves += 1;
    return super.saveAll(collections);
  }
}

export function world() {
  const log: string[] = [];
  const entities = new StepEntities(new SettingSteps());
  entities.rows.set("le1", declaredEntity());
  const transfers = new MemoryBankTransfers(log);
  const orders = new CountingOrderCollections();
  for (const id of ["o1", "o2", "o3"]) {
    orders.saved.set(id, OrderCollection.due(id, 5_000, NOW));
  }
  const manualInvoices = new MemoryInvoiceCollections();
  const events = new RecordingPublisher();
  const uow = new InsideUnitOfWork();
  const ledger = new SealingIntentLedger(() => uow.inside);
  const settlements = new MemoryInvoiceSettlements(
    log,
    new Map([invoice(), SECOND].map((known) => [known.invoiceId, known.number])),
  );
  const handler = new RecordBankTransferHandler(
    entities,
    new StoreTransferInvoices([invoice(), SECOND], transfers),
    transfers,
    settlements,
    orders,
    manualInvoices,
    new LoggingInvoicingLock(log),
    new FixedIdGenerator("vir"),
    new FixedClock(NOW),
    events,
    uow,
    inMemoryIntents(ledger),
  );
  const record = (
    over: Partial<RecordBankTransferCommand["entry"]> = {},
    intentKey = "cle-1",
    legalEntityId = "le1",
  ): Promise<string> =>
    handler.execute(
      new RecordBankTransferCommand(
        legalEntityId,
        {
          amountCents: 15_455,
          receivedOn: "2026-11-18",
          reference: "FA-LFD-2026-000001 FA-LFD-2026-000002",
          invoiceIds: ["inv_1", "inv_2"],
          ...over,
        },
        "staff_compta",
        intentKey,
      ),
    );
  return { log, transfers, settlements, orders, manualInvoices, events, ledger, record };
}
