import type { CollectionFormName } from "../../../domain/value-objects/collection-form.js";
import type { LegalEntityView } from "@lfd/contracts";

import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import type { CreditorSnapshot } from "../../../domain/creditor-snapshot.js";
import type {
  BillingStatement,
  StatementBuyer,
} from "../../../domain/entities/billing-statement.js";
import type {
  CollectionBatch,
  CollectionBatchStatus,
} from "../../../domain/entities/collection-batch.js";
import { BatchNotConstitutedError } from "../../../domain/errors/collection-errors.js";
import type {
  InvoiceCollection,
  InvoiceCollectionState,
} from "../../../domain/entities/invoice-collection.js";
import type { OrderCollection } from "../../../domain/entities/order-collection.js";
import { InvoiceCollectionRepository } from "../../../domain/ports/invoice-collection.repository.js";
import {
  ManualCollectionCandidatesReader,
  type CollectableManualInvoice,
} from "../../../domain/ports/manual-collection-candidates.reader.js";
import {
  BillingStatementRepository,
  type CancelledStatement,
} from "../../../domain/ports/billing-statement.repository.js";
import { StatementBuyerReader } from "../../../domain/ports/statement-buyer.reader.js";
import { CancelledOrdersReader } from "../../../domain/ports/cancelled-orders.reader.js";
import { CollectionBatchRepository } from "../../../domain/ports/collection-batch.repository.js";
import type { CollectionCalendarReader } from "../../../domain/ports/collection-calendar.reader.js";
import type { CompanyNamesReader } from "../../../domain/ports/company-names.reader.js";
import type { CountedLotInputsReader } from "../../../domain/ports/counted-lot-inputs.reader.js";
import {
  CollectionCandidatesReader,
  type CollectableOrder,
} from "../../../domain/ports/collection-candidates.reader.js";
import { OrderRowsLock } from "../../../domain/ports/order-rows-lock.js";
import { CollectionLock } from "../../../domain/ports/collection-lock.js";
import { CollectionBatchLock } from "../../../domain/ports/collection-batch-lock.js";
import { CollectionBatchChangedConcurrentlyError } from "../../../domain/errors/collection-errors.js";
import {
  CollectionMandatesReader,
  type CollectionMandate,
} from "../../../domain/ports/collection-mandates.reader.js";
import { CreditorReader } from "../../../domain/ports/creditor.reader.js";
import { LegalEntityReader } from "../../../domain/ports/legal-entity.reader.js";
import {
  MandateRecheckReader,
  type MandateNow,
} from "../../../domain/ports/mandate-recheck.reader.js";
import { OrderCollectionRepository } from "../../../domain/ports/order-collection.repository.js";
import type { BillingFollow } from "../../../domain/ports/statement-billing.reader.js";
import type { CollectableInvoice } from "../../../domain/services/collection-assembly.js";
import type { SepaScheme } from "../../../domain/value-objects/sepa-scheme.js";

/**
 * Doublés du lot figé, chacun héritant de son port. Ils écrivent dans un
 * journal de bord commun (`log`) : c'est ce qui prouve que le verrou est pris
 * AVANT toute lecture.
 */
export class Steps {
  readonly log: string[] = [];
}

/** Des ULID prévisibles — `FixedIdGenerator` rend `id_000001`, que le format refuse. */
export class UlidSequence extends IdGenerator {
  private counter = 0;
  next(): string {
    this.counter += 1;
    return `01JBQ7Z5K8M3QT9P2X4B${String(this.counter).padStart(6, "0")}`;
  }
}

export class FixedCreditors extends CreditorReader {
  constructor(private readonly creditor: CreditorSnapshot | null) {
    super();
  }
  snapshot(): Promise<CreditorSnapshot | null> {
    return Promise.resolve(this.creditor);
  }
  soleIssuer(): Promise<CreditorSnapshot | null> {
    return Promise.resolve(this.creditor);
  }
}

/** Joue les quatre ports de l'adaptateur Prisma : candidats, calendrier, sites, raisons sociales. */
export class FakeCandidates
  extends CollectionCandidatesReader
  implements CollectionCalendarReader, CountedLotInputsReader, CompanyNamesReader
{
  floorAt: Date | null = new Date("2026-08-01T00:00:00.000Z");
  orders: CollectableOrder[] = [];
  follows: BillingFollow[] = [];
  live: SepaScheme[] = [];
  previous: Date | null = null;
  /**
   * Lot C5 : les commandes annulées — ou réglées autrement — entre la lecture
   * des identifiants et le verrou. La relecture ne les rend plus.
   */
  goneUnderLock: string[] = [];
  constructor(private readonly steps: Steps) {
    super();
  }
  floor(): Promise<Date | null> {
    this.steps.log.push("read:floor");
    return Promise.resolve(this.floorAt);
  }
  collectableOrderIds(): Promise<readonly string[]> {
    this.steps.log.push("read:candidate-ids");
    return Promise.resolve(this.orders.map((order) => order.orderId));
  }
  collectableOrders(
    _floor: Date,
    _closesAt: Date,
    orderIds: readonly string[],
  ): Promise<readonly CollectableOrder[]> {
    this.steps.log.push("read:candidates");
    return Promise.resolve(
      this.orders.filter(
        (order) => orderIds.includes(order.orderId) && !this.goneUnderLock.includes(order.orderId),
      ),
    );
  }
  billingFollowsOf(): Promise<readonly BillingFollow[]> {
    return Promise.resolve(this.follows);
  }
  forms = new Map<string, CollectionFormName>();
  collectionFormsAt(): Promise<ReadonlyMap<string, CollectionFormName>> {
    return Promise.resolve(this.forms);
  }
  companyNames(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(ids.map((id) => [id, `Société ${id}`])));
  }
  consumedMandates(): Promise<ReadonlySet<string>> {
    return Promise.resolve(new Set());
  }
  previousClosure(): Promise<Date | null> {
    return Promise.resolve(this.previous);
  }
  liveSchemes(): Promise<readonly SepaScheme[]> {
    return Promise.resolve(this.live);
  }
  /** `null` par défaut : les suites d'avant E4 gardent l'ancien chemin (l'arrêté). */
  invoicingFloorAt: Date | null = null;
  invoicingFloor(): Promise<Date | null> {
    return Promise.resolve(this.invoicingFloorAt);
  }
  invoices: CollectableInvoice[] = [];
  invoicesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, CollectableInvoice>> {
    const asked = new Set(orderIds);
    const byOrder = new Map<string, CollectableInvoice>();
    for (const invoice of this.invoices) {
      if (invoice.orderIds.some((id) => asked.has(id))) {
        invoice.orderIds.forEach((id) => byOrder.set(id, invoice));
      }
    }
    return Promise.resolve(byOrder);
  }
}

export class FakeMandates extends CollectionMandatesReader {
  mandates: CollectionMandate[] = [];
  activeFor(): Promise<readonly CollectionMandate[]> {
    return Promise.resolve(this.mandates);
  }
}

/**
 * Le lot en mémoire, avec l'écriture CONDITIONNELLE de l'adaptateur Prisma :
 * un lot chargé ne s'écrit que si son statut enregistré n'a pas bougé depuis
 * le chargement. Un test simule un geste concurrent en réécrivant
 * `storedStatus` entre les deux.
 */
export class MemoryBatches extends CollectionBatchRepository {
  readonly saved = new Map<string, CollectionBatch>();
  private readonly loadedStatus = new WeakMap<CollectionBatch, CollectionBatchStatus>();
  constructor(private readonly steps: Steps) {
    super();
  }
  load(batchId: string): Promise<CollectionBatch | null> {
    const batch = this.saved.get(batchId) ?? null;
    const stored = this.storedStatus.get(batchId);
    if (batch !== null && stored !== undefined) {
      this.loadedStatus.set(batch, stored);
    }
    return Promise.resolve(batch);
  }
  /** Le statut tel qu'ENREGISTRÉ — l'agrégat en mémoire peut l'avoir devancé. */
  readonly storedStatus = new Map<string, CollectionBatchStatus>();
  save(batch: CollectionBatch): Promise<void> {
    const loaded = this.loadedStatus.get(batch);
    if (loaded !== undefined && this.storedStatus.get(batch.id) !== loaded) {
      return Promise.reject(new CollectionBatchChangedConcurrentlyError(batch.id, loaded));
    }
    this.loadedStatus.set(batch, batch.status);
    this.steps.log.push(`save:batch:${batch.status}`);
    this.saved.set(batch.id, batch);
    this.storedStatus.set(batch.id, batch.status);
    return Promise.resolve();
  }
}

export class MemoryOrderCollections extends OrderCollectionRepository {
  readonly saved = new Map<string, OrderCollection>();
  load(orderId: string): Promise<OrderCollection | null> {
    return Promise.resolve(this.saved.get(orderId) ?? null);
  }
  ofOrder(orderId: string): Promise<OrderCollection | null> {
    return Promise.resolve(this.saved.get(orderId) ?? null);
  }
  ofBatch(batchId: string): Promise<readonly OrderCollection[]> {
    return Promise.resolve(
      [...this.saved.values()].filter((order) => order.toPersistence().batchId === batchId),
    );
  }
  ofLine(batchId: string, rank: number): Promise<readonly OrderCollection[]> {
    return Promise.resolve(
      [...this.saved.values()].filter((order) => {
        const state = order.toPersistence();
        return state.batchId === batchId && state.lineRank === rank;
      }),
    );
  }
  saveAll(collections: readonly OrderCollection[]): Promise<void> {
    for (const collection of collections) {
      this.saved.set(collection.orderId, collection);
    }
    return Promise.resolve();
  }
}

/** Les factures libres en mémoire ; le vrai dépôt verrouille, le double note qu'on l'a demandé. */
export class MemoryInvoiceCollections extends InvoiceCollectionRepository {
  readonly saved = new Map<string, InvoiceCollection>();
  private where(keep: (state: InvoiceCollectionState) => boolean): Promise<InvoiceCollection[]> {
    return Promise.resolve([...this.saved.values()].filter((it) => keep(it.toPersistence())));
  }
  lockAll(invoiceIds: readonly string[]): Promise<readonly InvoiceCollection[]> {
    return this.where((state) => invoiceIds.includes(state.invoiceId));
  }
  lockOpen(): Promise<readonly InvoiceCollection[]> {
    return this.where((state) => state.state === "due" || state.state === "excluded");
  }
  lockBatch(batchId: string): Promise<readonly InvoiceCollection[]> {
    return this.where((state) => state.batchId === batchId);
  }
  lockLine(batchId: string, rank: number): Promise<readonly InvoiceCollection[]> {
    return this.where((state) => state.batchId === batchId && state.lineRank === rank);
  }
  saveAll(collections: readonly InvoiceCollection[]): Promise<void> {
    for (const collection of collections) {
      this.saved.set(collection.invoiceId, collection);
    }
    return Promise.resolve();
  }
}

/** Les factures libres ouvertes du dépôt en mémoire, toutes au même client. */
export class FakeManualCandidates extends ManualCollectionCandidatesReader {
  payerId = "";
  constructor(
    private readonly steps: Steps,
    private readonly invoices: MemoryInvoiceCollections,
  ) {
    super();
  }
  async open(_legalEntityId: string, lock: boolean): Promise<readonly CollectableManualInvoice[]> {
    this.steps.log.push(lock ? "lock:manual-invoices" : "read:manual-invoices");
    return (await this.invoices.lockOpen()).map((invoice) => {
      const collection = invoice.toPersistence();
      return {
        invoiceId: collection.invoiceId,
        number: collection.invoiceNumber,
        payerId: this.payerId,
        issuedAt: collection.issuedAt,
        amountCents: collection.amountCents,
        collection,
      };
    });
  }
}

/** Le verrou d'UN lot, journalisé dans les mêmes pas que les écritures. */
export class StepBatchLock extends CollectionBatchLock {
  constructor(private readonly steps: Steps) {
    super();
  }
  lock(batchId: string): Promise<void> {
    this.steps.log.push(`lock:batch:${batchId}`);
    return Promise.resolve();
  }
}

export class RecordingLock extends CollectionLock {
  constructor(private readonly steps: Steps) {
    super();
  }
  acquire(legalEntityId: string): Promise<void> {
    this.steps.log.push(`lock:${legalEntityId}`);
    return Promise.resolve();
  }
}

/** Le verrou des lignes `orders` (lot C5) : il note les ids, dans l'ordre reçu. */
export class RecordingRowsLock extends OrderRowsLock {
  constructor(private readonly steps: Steps) {
    super();
  }
  lockAll(orderIds: readonly string[]): Promise<void> {
    this.steps.log.push(`lock:rows:${orderIds.join(",")}`);
    return Promise.resolve();
  }
}

export class FakeRecheck extends MandateRecheckReader {
  now = new Map<string, MandateNow>();
  currentOf(): Promise<ReadonlyMap<string, MandateNow>> {
    return Promise.resolve(this.now);
  }
}

export class FakeCancelled extends CancelledOrdersReader {
  numbers: string[] = [];
  cancelledAmong(): Promise<readonly string[]> {
    return Promise.resolve(this.numbers);
  }
}

export class FixedEntities extends LegalEntityReader {
  list(): Promise<readonly LegalEntityView[]> {
    return Promise.resolve([]);
  }
  byId(): Promise<LegalEntityView | null> {
    return Promise.resolve(null);
  }
}

/**
 * Les arrêtés, en mémoire. L'annulation rejoue la garde de la base : elle
 * lit le lot tel qu'ENREGISTRÉ (`batches`), et refuse s'il n'est plus
 * `constituted` ni `rejected_by_bank` — comme le déclencheur `billing_statement_immutable`.
 */
export class MemoryStatements extends BillingStatementRepository {
  readonly inserted: BillingStatement[] = [];
  readonly cancelledIds = new Set<string>();
  constructor(
    private readonly steps: Steps,
    private readonly batches: MemoryBatches,
  ) {
    super();
  }
  insert(statement: BillingStatement): Promise<void> {
    this.steps.log.push(`insert:statement:${statement.toPersistence().batchId}`);
    this.inserted.push(statement);
    return Promise.resolve();
  }
  cancelForBatch(batchId: string): Promise<readonly CancelledStatement[]> {
    const stored = this.batches.storedStatus.get(batchId);
    const active = this.inserted
      .map((statement) => statement.toPersistence())
      .filter((state) => state.batchId === batchId && !this.cancelledIds.has(state.id));
    if (
      active.length > 0 &&
      stored !== undefined &&
      stored !== "constituted" &&
      stored !== "rejected_by_bank"
    ) {
      return Promise.reject(new BatchNotConstitutedError(batchId, stored));
    }
    this.steps.log.push(`cancel:statements:${batchId}`);
    for (const state of active) {
      this.cancelledIds.add(state.id);
    }
    return Promise.resolve(
      active.map((state) => ({ statementId: state.id, lineRank: state.lineRank })),
    );
  }
}

/** Chaque payeur demandé a une fiche ; son nom est « Société <id> », comme `companyNames`. */
export class FixedBuyers extends StatementBuyerReader {
  buyersOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, StatementBuyer>> {
    return Promise.resolve(
      new Map(
        companyIds.map((companyId): [string, StatementBuyer] => [
          companyId,
          {
            companyId,
            name: `Société ${companyId}`,
            legalForm: "SARL",
            siret: "55210055400013",
            siren: "552100554",
            vatNumber: "FR89552100554",
            billingAddressLines: ["1 rue du Port", "73000 Chambéry", "France"],
          },
        ]),
      ),
    );
  }
}
