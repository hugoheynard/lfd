import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import {
  COMMERCIAL_INVOICE,
  isCardToPay,
  SEPA_DIRECT_DEBIT,
  type Invoice,
} from "../../../../../invoicing/channels/body/index.js";
import {
  InvoiceById,
  invoiceOfRecord,
  SelectedInvoiceHeaders,
} from "../../../../../invoicing/channels/readings/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import {
  LedgerExportRepository,
  LedgerExportsReader,
} from "../../../domain/ports/ledger-exports.js";
import { OUTSIDE_LEDGER_ACTIVITY_ID } from "../../domain/entities/accounting-activity.js";
import {
  CardLinkOutsideLedgerError,
  DirectDebitOutsideLedgerError,
  ManualInvoiceActivityNotFoundError,
  ManualInvoiceAlreadyExportedError,
  ManualInvoiceNotFoundError,
} from "../../domain/errors/manual-invoice-issuance-errors.js";
import { ManualInvoiceActivityChangedEvent } from "../../domain/events/manual-invoice-activity-changed.event.js";
import { AccountingActivitiesReader } from "../../domain/ports/accounting-activity.repository.js";
import {
  ManualInvoicePieces,
  ManualInvoiceReclassifier,
} from "../../domain/ports/manual-invoice-activities.js";
import { ClassifyManualInvoiceCommand } from "./classify-manual-invoice.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const CLASSIFY_GESTURE = "accounting.manual-invoice.classify";

/** `381` : un avoir (UNTDID 1001). */
const CREDIT_NOTE = "381";

/**
 * **Range une facture libre après son émission, ou la tient hors circuits**
 * (`plan-articles-de-la-facture-libre.md`, § 2.10), avec tous ses avoirs : les
 * deux ne se séparent pas.
 *
 * Le verrou des exports se prend AVANT toute lecture : un fichier en cours la
 * prend, ou la laisse, jamais les deux. Puis celui de la facture, qu'un avoir
 * en cours d'émission tient aussi. Reposer la même activité n'écrit rien.
 *
 * @throws {ManualInvoiceNotFoundError} pas une facture libre.
 * @throws {ManualInvoiceActivityNotFoundError}
 * @throws {ManualInvoiceAlreadyExportedError}
 * @throws {CardLinkOutsideLedgerError}
 */
@CommandHandler(ClassifyManualInvoiceCommand)
export class ClassifyManualInvoiceHandler implements ICommandHandler<
  ClassifyManualInvoiceCommand,
  void
> {
  constructor(
    private readonly exports: LedgerExportRepository,
    private readonly exported: LedgerExportsReader,
    private readonly reclassifier: ManualInvoiceReclassifier,
    private readonly pieces: ManualInvoicePieces,
    private readonly invoices: InvoiceById,
    private readonly headers: SelectedInvoiceHeaders,
    private readonly activities: AccountingActivitiesReader,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: ClassifyManualInvoiceCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: CLASSIFY_GESTURE,
        subject: intentSubject(command.invoiceId, command.activityId),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          await this.exports.lock();
          await this.classify(command);
          await seal(undefined);
        }),
    );
  }

  private async classify({ invoiceId, activityId }: ClassifyManualInvoiceCommand): Promise<void> {
    const current = await this.reclassifier.lock(invoiceId);
    const state = current === null ? null : await this.invoiceState(invoiceId);
    if (current === null || state === null) {
      throw new ManualInvoiceNotFoundError(invoiceId);
    }
    if (current === activityId) {
      return;
    }
    const known = await this.activities.byIds([current, activityId]);
    const target = known.find(({ id }) => id === activityId);
    if (target === undefined) {
      throw new ManualInvoiceActivityNotFoundError(activityId);
    }
    if (activityId === OUTSIDE_LEDGER_ACTIVITY_ID && isCardToPay(state)) {
      throw new CardLinkOutsideLedgerError(state.number);
    }
    if (
      activityId === OUTSIDE_LEDGER_ACTIVITY_ID &&
      state.paymentMeans?.code === SEPA_DIRECT_DEBIT
    ) {
      throw new DirectDebitOutsideLedgerError(state.number);
    }
    const moved = [invoiceId, ...(await this.creditNotesOf(invoiceId, current))];
    const exported = await this.exported.exportedInvoiceIds();
    if (moved.some((id) => exported.has(id))) {
      throw new ManualInvoiceAlreadyExportedError(state.number);
    }
    await this.reclassifier.move(moved, activityId);
    await this.events.publishTraced(
      new ManualInvoiceActivityChangedEvent(
        { id: invoiceId, number: state.number },
        { id: current, name: known.find(({ id }) => id === current)?.name ?? current },
        { id: target.id, name: target.name },
        this.clock.now(),
      ),
    );
  }

  /** Un avoir se range avec sa facture, jamais seul : demandé seul, il est inconnu. */
  private async invoiceState(invoiceId: string): Promise<ReturnType<Invoice["toState"]> | null> {
    const record = await this.invoices.byId(invoiceId);
    const invoice = await invoiceOfRecord(record);
    return record?.type === COMMERCIAL_INVOICE && invoice !== null ? invoice.toState() : null;
  }

  private async creditNotesOf(invoiceId: string, activityId: string): Promise<readonly string[]> {
    const siblings = await this.pieces.pieces(activityId);
    const notes = await this.headers.select({
      amongIds: siblings.map((piece) => piece.invoiceId),
      type: CREDIT_NOTE,
      correcting: [invoiceId],
    });
    return notes.map((note) => note.id);
  }
}
