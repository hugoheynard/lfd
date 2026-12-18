import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { DurablePublisher } from "../../../platform/outbox/durable-publisher.js";
import { Clock } from "../../../platform/time/clock.js";
import { StandaloneCreditNotes } from "../../channels/requests/standalone-credit-notes.js";
import { InvoiceNumbering } from "../../numbering/domain/ports/invoice-numbering.js";
import { InvoiceNumber } from "../../numbering/domain/value-objects/invoice-number.js";
import { Invoice } from "../domain/entities/invoice.js";
import type { StandaloneCreditNoteRequest } from "../domain/entities/invoice-request.js";
import { StandaloneCreditNoteRefusedError } from "../domain/errors/standalone-credit-note-errors.js";
import { CreditNoteIssuedFact } from "../domain/events/credit-note-issued.fact.js";
import { CreditNoteIssuedEvent } from "../domain/events/invoice.events.js";
import {
  CreditableInvoiceReader,
  type CreditableInvoice,
} from "../domain/ports/creditable-invoice.reader.js";
import { InvoiceLock } from "../domain/ports/invoice-lock.js";
import { InvoiceRepository } from "../domain/ports/invoice.repository.js";
import { standaloneCreditNoteBodyOf } from "../domain/services/standalone-credit-note.js";

/**
 * **Émet l'avoir d'une facture sans bon** (`plan-facture-libre.md`, § 2.6 bis),
 * dans l'unité de travail de l'appelant.
 *
 * La facture et ses avoirs sont lus deux fois : une pour juger l'avoir à
 * blanc avant de prendre un numéro, une APRÈS. La prise du numéro verrouille
 * le compteur de l'entité jusqu'à la fin de la transaction : un second avoir
 * concurrent attend, puis relit le reste que le premier a laissé. Un refus
 * à la seconde lecture défait la transaction, numéro compris.
 *
 * Le verrou de la facture corrigée est pris EN PREMIER, avant toute lecture
 * et avant le compteur : l'encaissement par carte de la même facture prend le
 * même (`InvoiceSubjectSettlement`), et un avoir et un paiement concurrents
 * ne lisent jamais le même reste dû.
 */
@Injectable()
export class StandaloneCreditNoteIssuer extends StandaloneCreditNotes {
  constructor(
    private readonly creditable: CreditableInvoiceReader,
    private readonly numbering: InvoiceNumbering,
    private readonly invoices: InvoiceRepository,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly durable: DurablePublisher,
    private readonly lock: InvoiceLock,
  ) {
    super();
  }

  /**
   * @throws {StandaloneCreditNoteRefusedError} par code.
   * @throws {InvalidCreditNoteError} motif vide ou trop long, avoir antidaté.
   */
  async credit(request: StandaloneCreditNoteRequest): Promise<Invoice> {
    const at = this.clock.now();
    return this.uow.run(async () => {
      await this.lock.lock(request.correctedInvoiceId);
      const judged = await this.load(request.correctedInvoiceId);
      this.draft(judged, request, trialNumberOf(judged.invoice, request.issuedOn));
      const entityId = judged.invoice.toState().legalEntityId;
      const number = await this.numbering.next(entityId, request.issuedOn);
      const note = this.draft(await this.load(request.correctedInvoiceId), request, number);
      await this.invoices.insert(note);
      await this.events.publishTraced(new CreditNoteIssuedEvent(note, at));
      await this.durable.publish(new CreditNoteIssuedFact(note.id).durableFact());
      return note;
    });
  }

  private async load(invoiceId: string): Promise<CreditableInvoice> {
    const found = await this.creditable.withCreditNotes(invoiceId);
    if (found === null) {
      throw new StandaloneCreditNoteRefusedError("credit_invoice_not_found", invoiceId);
    }
    return found;
  }

  private draft(
    found: CreditableInvoice,
    request: StandaloneCreditNoteRequest,
    number: InvoiceNumber,
  ): Invoice {
    const body = standaloneCreditNoteBodyOf(
      found.invoice.toState(),
      found.creditNotes.map((note) => note.toState()),
      request.amount,
    );
    return Invoice.standaloneCreditNote({
      id: request.id,
      number,
      issuedOn: request.issuedOn,
      corrected: found.invoice,
      priorCreditNotes: found.creditNotes,
      ...body,
      reason: request.reason,
    });
  }
}

/**
 * Un numéro d'essai : le préfixe de la facture, l'année de l'avoir, un rang
 * qui n'est pas le sien — l'avoir ne reprend jamais le numéro qu'il corrige.
 */
function trialNumberOf(corrected: Invoice, issuedOn: string): InvoiceNumber {
  const invoiceNumber = InvoiceNumber.parse(corrected.number);
  return InvoiceNumber.compose(
    invoiceNumber.prefix,
    Number(issuedOn.slice(0, 4)),
    invoiceNumber.sequence + 1,
  );
}
