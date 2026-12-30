import { FixedInHousePayers } from "../../../../account/application/commands/__tests__/in-house-doubles.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CREDITOR } from "../../../domain/services/__tests__/collection-fixtures.js";
import type {
  PayerBillingModesReader,
  PayerModeSegments,
} from "../../../domain/ports/payer-billing-modes.reader.js";
import {
  CollectionAssemblyReaders,
  ConstitutionNoticeReaders,
  ConstitutionWriters,
} from "../../collection-constitution-ports.js";
import type { ManualCollectionCandidatesReader } from "../../../domain/ports/manual-collection-candidates.reader.js";
import type { PayersCollectionMeansReader } from "../../../domain/ports/payers-collection-means.reader.js";
import { LinkedLineCollections } from "../../services/linked-line-collections.js";
import { StorePayersMeansReader } from "./collection-means-doubles.js";
import { CancelCollectionBatchHandler } from "../cancel-collection-batch.handler.js";
import { ConstituteCollectionBatchesHandler } from "../constitute-collection-batches.handler.js";
import { DepositCollectionBatchHandler } from "../deposit-collection-batch.handler.js";
import { RecordCollectionBatchDownloadHandler } from "../record-collection-batch-download.handler.js";
import {
  FakeCancelled,
  FakeCandidates,
  FakeManualCandidates,
  FakeMandates,
  FakeRecheck,
  FixedBuyers,
  FixedCreditors,
  FixedEntities,
  MemoryBatches,
  MemoryInvoiceCollections,
  MemoryOrderCollections,
  MemoryStatements,
  RecordingLock,
  RecordingRowsLock,
  StepBatchLock,
  Steps,
  UlidSequence,
} from "./collection-doubles.js";
import { FixedModeDates, FixedPayerModes } from "./monthly-invoice-doubles.js";
import {
  FixedNoticeContacts,
  FixedRejections,
  MemoryBatchNoticeStates,
  MemoryCycleNotices,
  MemoryNotices,
  NoticeStore,
  RecordingDurable,
} from "./notice-doubles.js";

/**
 * Le monde des handlers du lot figé : les trois handlers branchés sur les
 * mêmes doublés. Partagé par les suites du lot et de l'arrêté de facturation.
 */

/** Après la clôture de septembre ; comparé au cycle seulement, jamais au mur. */
export const AFTER_CLOSE = new Date("2026-10-02T09:00:00.000Z");

/**
 * @param payers les payeurs qui ont choisi un mode (M3) — aucun par défaut :
 *        tous au mensuel du 1er, le comportement d'avant R4.
 */
export function world(payers: readonly PayerModeSegments[] = []) {
  const steps = new Steps();
  const batches = new MemoryBatches(steps);
  const noticeStore = new NoticeStore();
  const invoices = new MemoryInvoiceCollections();
  const w = {
    noticeStore,
    contacts: new FixedNoticeContacts(),
    rejections: new FixedRejections(),
    durable: new RecordingDurable(),
    steps,
    candidates: new FakeCandidates(steps),
    mandates: new FakeMandates(),
    batches,
    statements: new MemoryStatements(steps, batches),
    orders: new MemoryOrderCollections(),
    invoices,
    manual: new FakeManualCandidates(steps, invoices),
    recheck: new FakeRecheck(),
    cancelled: new FakeCancelled(),
    events: new RecordingPublisher(),
    clock: new FixedClock(AFTER_CLOSE),
    payerModes: new FixedPayerModes(payers),
  };
  const collections = new LinkedLineCollections(w.orders, w.invoices);
  const constitute = new ConstituteCollectionBatchesHandler(
    new FixedCreditors(CREDITOR),
    assemblyReaders(w, w.payerModes),
    new ConstitutionNoticeReaders(
      new MemoryCycleNotices(noticeStore, batches),
      w.contacts,
      w.rejections,
      new FixedBuyers(),
    ),
    new ConstitutionWriters(
      w.batches,
      w.statements,
      collections,
      new MemoryNotices(noticeStore),
      w.durable,
    ),
    new RecordingLock(steps),
    new RecordingRowsLock(steps),
    new UlidSequence(),
    w.clock,
    w.events,
    new DirectUnitOfWork(),
    inMemoryIntents(),
  );
  const cancel = new CancelCollectionBatchHandler(
    new StepBatchLock(steps),
    w.batches,
    collections,
    w.statements,
    new FixedEntities(),
    w.clock,
    w.events,
    new DirectUnitOfWork(),
  );
  const deposit = new DepositCollectionBatchHandler(
    new StepBatchLock(steps),
    w.batches,
    collections,
    w.recheck,
    w.cancelled,
    new MemoryBatchNoticeStates(noticeStore),
    new FixedEntities(),
    w.clock,
    w.events,
    new DirectUnitOfWork(),
  );
  const download = new RecordCollectionBatchDownloadHandler(
    new StepBatchLock(steps),
    w.batches,
    new FixedEntities(),
    w.clock,
    w.events,
    new DirectUnitOfWork(),
  );
  return { ...w, constitute, cancel, deposit, download };
}

/**
 * Les lectures de l'assemblage sur les doublés du monde : `FakeCandidates`
 * joue les trois ports que l'adaptateur Prisma implémente (`useExisting`).
 */
export function assemblyReaders(
  w: {
    readonly candidates: FakeCandidates;
    readonly mandates: FakeMandates;
    readonly manual?: ManualCollectionCandidatesReader;
  },
  payerModes: PayerBillingModesReader,
  means: PayersCollectionMeansReader = new StorePayersMeansReader(),
): CollectionAssemblyReaders {
  return new CollectionAssemblyReaders(
    w.candidates,
    w.candidates,
    w.candidates,
    w.mandates,
    new FixedModeDates(),
    payerModes,
    means,
    new FixedInHousePayers(),
    w.manual ?? new FakeManualCandidates(new Steps(), new MemoryInvoiceCollections()),
  );
}
