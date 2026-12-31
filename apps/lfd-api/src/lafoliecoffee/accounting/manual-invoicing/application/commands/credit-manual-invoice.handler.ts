import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
import {
  StandaloneCreditNoteRefusedError,
  type StandaloneCreditAmount,
  type StandaloneCreditNoteRequest,
} from "../../../../../invoicing/channels/requests/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { OrderInvoiceRequests } from "../../../application/services/order-invoice-requests.js";
import { ManualInvoiceToCreditNotFoundError } from "../../domain/errors/manual-credit-note-errors.js";
import { ManualCreditNoteIssuedEvent } from "../../domain/events/manual-credit-note-issued.event.js";
import { InvoiceCollectionRepository } from "../../../domain/ports/invoice-collection.repository.js";
import {
  ManualInvoiceActivitiesReader,
  ManualInvoiceActivityRecorder,
} from "../../domain/ports/manual-invoice-activities.js";
import type { CreditManualInvoicePayload } from "@lfd/backoffice-contracts";
import { ManualCreditNoteNotice } from "../manual-credit-note-notice.js";
import { manualCreditRefusal } from "../manual-credit-refusals.js";
import { CreditManualInvoiceCommand } from "./credit-manual-invoice.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const CREDIT_GESTURE = "accounting.manual-invoice.credit";

function amountOf(payload: CreditManualInvoicePayload): StandaloneCreditAmount {
  return "total" in payload
    ? { kind: "total" }
    : { kind: "amount", amountCents: payload.amountCents };
}

/** Le fait au journal : ce que seule l'application sait de l'avoir. */
function creditedEvent(
  note: Invoice,
  invoiceId: string,
  payload: CreditManualInvoicePayload,
  at: Date,
): ManualCreditNoteIssuedEvent {
  const state = note.toState();
  return new ManualCreditNoteIssuedEvent(
    {
      creditNoteId: state.id,
      number: state.number,
      // Un avoir porte toujours le numéro qu'il corrige ; l'identifiant le nomme sinon.
      invoice: { id: invoiceId, number: state.correctedInvoiceNumber ?? invoiceId },
      buyerName: state.buyer.name,
      scope: "total" in payload ? "total" : "partial",
      reason: payload.reason.trim(),
      totalCents: state.vat.totalCents,
    },
    at,
  );
}

/**
 * **Émet l'avoir d'une facture libre** (`plan-facture-libre.md`, § 2.6 bis) :
 * un montant TTC ventilé par le bloc `invoicing` au prorata de ce qui reste
 * sur chaque taux, ou l'avoir total. Quel que soit le moyen de la facture ;
 * une facture offerte ne se crédite pas. Dans UNE transaction : l'avoir
 * (numéro compris), son activité — celle de sa facture (`manual_invoice`) —,
 * la retenue de son e-mail « Votre avoir » (et sa demande d'envoi en envoi
 * automatique, `ManualCreditNoteNotice`), le fait au journal et le sceau de
 * l'intention.
 *
 * La facture est une facture libre si elle a une activité : une facture de
 * bons n'en a pas, et garde son propre chemin d'avoir.
 *
 * Une facture au prélèvement ne se crédite pas dans n'importe quel état
 * (`InvoiceCollection.assertCreditable`) : sinon le client serait débité du
 * montant d'avant l'avoir.
 *
 * @throws {ManualInvoiceToCreditNotFoundError} pièce inconnue, avoir, ou facture de bons.
 * @throws {OfferedManualInvoiceCreditError} @throws {ManualCreditAmountNotPositiveError}
 * @throws {ManualCreditExceedsRemainingError}
 * @throws {CreditDuringCollectionError} à prélever (partiel), au lot, ou revenue impayée.
 * @throws {InvalidCreditNoteError} motif vide ou trop long.
 */
@CommandHandler(CreditManualInvoiceCommand)
export class CreditManualInvoiceHandler implements ICommandHandler<
  CreditManualInvoiceCommand,
  string
> {
  constructor(
    private readonly requests: OrderInvoiceRequests,
    private readonly activities: ManualInvoiceActivitiesReader,
    private readonly recorder: ManualInvoiceActivityRecorder,
    private readonly notices: ManualCreditNoteNotice,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly collections: InvoiceCollectionRepository,
  ) {}

  execute(command: CreditManualInvoiceCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: CREDIT_GESTURE,
        subject: intentSubject("manual-credit-note", {
          invoiceId: command.invoiceId,
          payload: command.payload,
        }),
      },
      CREATED_ID_REPLAY,
      (seal) => this.credit(command, seal),
    );
  }

  private async credit(
    command: CreditManualInvoiceCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { invoiceId, payload } = command;
    if (!(await this.activities.activitiesOf([invoiceId])).has(invoiceId)) {
      throw new ManualInvoiceToCreditNotFoundError(invoiceId);
    }
    const at = this.clock.now();
    const id = this.ids.next();
    await this.uow.run(async () => {
      const activityId = await this.recorder.holdActivityOf(invoiceId);
      if (activityId === null) {
        throw new ManualInvoiceToCreditNotFoundError(invoiceId);
      }
      // Verrouillé avant l'avoir : un lot constitué au même instant passe avant, et l'avoir est refusé.
      const [collection] = await this.collections.lockAll([invoiceId]);
      collection?.assertCreditable("total" in payload);
      const note = await this.issue({
        id,
        issuedOn: instantToLocal(at).day,
        correctedInvoiceId: invoiceId,
        amount: amountOf(payload),
        reason: payload.reason,
      });
      await this.recorder.record({ invoiceId: id, activityId, recordedAt: at });
      if (collection !== undefined) {
        collection.credited(note.toState().vat.totalCents, at);
        await this.collections.saveAll([collection]);
      }
      await this.notices.holdOrSend({
        creditNoteId: id,
        legalEntityId: note.toState().legalEntityId,
        staffId: command.staffId,
        at,
      });
      await this.events.publishTraced(creditedEvent(note, invoiceId, payload, at));
      await seal(id);
    });
    return id;
  }

  private async issue(request: StandaloneCreditNoteRequest): Promise<Invoice> {
    try {
      return await this.requests.creditStandalone(request);
    } catch (error: unknown) {
      if (error instanceof StandaloneCreditNoteRefusedError) {
        throw manualCreditRefusal(error, request.correctedInvoiceId);
      }
      throw error;
    }
  }
}
