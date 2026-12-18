import type { DurableFact } from "../../../../../platform/outbox/durable-event.js";
import { DurablePublisher } from "../../../../../platform/outbox/durable-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import {
  MemoryCreditableInvoices,
  MemoryInvoices,
  RecordingInvoiceLock,
} from "../../../../channels/__tests__/invoices-doubles.js";
import {
  InvoiceCardSettlement,
  type InvoiceCardSettlementState,
} from "../../../domain/entities/invoice-card-settlement.js";
import { InvoiceCardSettlementRepository } from "../../../domain/ports/invoice-card-settlement.repository.js";
import { InvoiceCardBell } from "../invoice-card-bell.js";
import { InvoiceCardReading } from "../invoice-card-reading.js";
import { InvoiceCardRefundOutcomes } from "../invoice-card-refund-outcomes.js";
import { InvoiceLinkableSubject } from "../invoice-linkable-subject.js";
import { InvoiceSubjectSettlement } from "../invoice-subject-settlement.js";

/** Les règlements par carte en mémoire ; chaque écriture se note dans le journal partagé. */
export class MemoryCardSettlements extends InvoiceCardSettlementRepository {
  readonly rows = new Map<string, InvoiceCardSettlementState>();
  constructor(private readonly log: string[]) {
    super();
  }
  load(invoiceId: string): Promise<InvoiceCardSettlement | null> {
    const row = this.rows.get(invoiceId);
    return Promise.resolve(row === undefined ? null : InvoiceCardSettlement.restore(row));
  }
  save(settlement: InvoiceCardSettlement): Promise<void> {
    this.log.push(`save:${settlement.invoiceId}`);
    this.rows.set(settlement.invoiceId, settlement.toState());
    return Promise.resolve();
  }
}

/** La cloche, notée. */
export class RecordingNotifier extends StaffNotifier {
  readonly notices: StaffNotice[] = [];
  notify(notices: readonly StaffNotice[]): Promise<void> {
    this.notices.push(...notices);
    return Promise.resolve();
  }
}

/** La boîte d'envoi, notée. */
export class RecordingDurable extends DurablePublisher {
  readonly facts: DurableFact[] = [];
  publish(fact: DurableFact): Promise<void> {
    this.facts.push(fact);
    return Promise.resolve();
  }
}

/** Le monde d'une facture payée par carte : les pièces, le verrou, le registre, la cloche. */
export function cardWorld(now: Date) {
  const log: string[] = [];
  const pieces = new MemoryInvoices();
  const settlements = new MemoryCardSettlements(log);
  const notifier = new RecordingNotifier();
  const durable = new RecordingDurable();
  const clock = new FixedClock(now);
  const lock = new RecordingInvoiceLock(log, (id) =>
    pieces.inserted.some((piece) => piece.id === id),
  );
  const reading = new InvoiceCardReading(new MemoryCreditableInvoices(pieces), settlements);
  const bell = new InvoiceCardBell(notifier, clock);
  const subject = new InvoiceSubjectSettlement(
    lock,
    reading,
    settlements,
    new InvoiceCardRefundOutcomes(settlements, bell),
    bell,
    durable,
    clock,
  );
  return {
    log,
    pieces,
    settlements,
    notifier,
    durable,
    subject,
    reading,
    linkable: new InvoiceLinkableSubject(reading),
  };
}
