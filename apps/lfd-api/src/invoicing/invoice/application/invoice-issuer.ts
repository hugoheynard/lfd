import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { DurablePublisher } from "../../../platform/outbox/durable-publisher.js";
import { Clock } from "../../../platform/time/clock.js";
import { Invoices } from "../../channels/requests/invoices.js";
import { Invoice } from "../domain/entities/invoice.js";
import { partyRefusals } from "../domain/entities/invoice-parties.js";
import type { CreditNoteRequest, InvoiceRequest } from "../domain/entities/invoice-request.js";
import { LegalEntityNotFoundError } from "../../issuer/domain/errors/issuer-errors.js";
import { CreditNoteIssuedFact } from "../domain/events/credit-note-issued.fact.js";
import { InvoiceRequestRefusedError } from "../domain/errors/invoice-request-refused.error.js";
import { InvoiceIssuedFact } from "../domain/events/invoice-issued.fact.js";
import { CreditNoteIssuedEvent, InvoiceIssuedEvent } from "../domain/events/invoice.events.js";
import { InvoiceNumbering } from "../../numbering/domain/ports/invoice-numbering.js";
import { InvoiceSellerSource } from "../domain/ports/invoice-seller-source.js";
import { InvoiceRepository } from "../domain/ports/invoice.repository.js";
import { creditNoteVentilationOf } from "../domain/services/credit-note-request.js";
import { settlementKindOf } from "../domain/services/invoice-request-refusals.js";
import type { ComposedInvoiceSeller } from "../domain/services/invoice-seller-composition.js";
import { InvoiceNumber } from "../../numbering/domain/value-objects/invoice-number.js";

/** Le premier rang d'une séquence : le numéro d'essai de la vérification. */
const TRIAL_RANK = 1;

/**
 * **Émet une facture ou un avoir** (`le-bloc-invoicing.md`, § 2) : compose
 * le vendeur, juge la demande, prend le numéro, écrit la pièce et pose ses
 * faits, dans l'unité de travail de l'appelant (qu'il rejoint).
 *
 * 🔴 Tout ce qui peut refuser se juge AVANT de prendre un numéro : la pièce
 * est construite à blanc sous un numéro d'essai de la bonne année et du
 * préfixe de l'entité, et seul le rang change ensuite. Un refus levé après
 * la numérotation avorterait la transaction de l'appelant.
 *
 * Une facture (380) écrit son fait durable `invoice.issued` : il fait rendre
 * le PDF puis partir « Votre facture FA-… », seulement si la transaction est
 * validée. Un avoir écrit le sien, `invoice.credit_note_issued`.
 */
@Injectable()
export class InvoiceIssuer extends Invoices {
  constructor(
    private readonly numbering: InvoiceNumbering,
    private readonly invoices: InvoiceRepository,
    private readonly sellers: InvoiceSellerSource,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly durable: DurablePublisher,
    private readonly ids: IdGenerator,
  ) {
    super();
  }

  /**
   * Juge la demande sans rien écrire ni prendre de numéro.
   *
   * @throws {InvoiceRequestRefusedError} les refus des parties, par codes.
   * @throws ce que l'agrégat refuse d'autre (dates, lignes, totaux).
   */
  async check(request: InvoiceRequest): Promise<void> {
    await this.uow.run(async () => {
      this.draft(request, await this.sellerOf(request.legalEntityId), trialNumberOf);
    });
  }

  /**
   * @throws {InvoiceRequestRefusedError} les refus des parties — sans numéro consommé.
   * @throws ce que l'agrégat refuse d'autre — sans numéro consommé.
   */
  async issue(request: InvoiceRequest): Promise<Invoice> {
    const at = this.clock.now();
    return this.uow.run(async () => {
      const seller = await this.sellerOf(request.legalEntityId);
      this.draft(request, seller, trialNumberOf);
      const number = await this.numbering.next(request.legalEntityId, request.issuedOn);
      const invoice = this.draft(request, seller, () => number);
      await this.invoices.insert(invoice);
      await this.events.publishTraced(new InvoiceIssuedEvent(invoice, at));
      await this.durable.publish(new InvoiceIssuedFact(invoice.id).durableFact());
      return invoice;
    });
  }

  /**
   * L'avoir d'un remboursement : ventilé sur la TVA de la facture et de ses
   * avoirs antérieurs, refusé par code avant de prendre un numéro.
   *
   * @throws {CreditNoteRequestRefusedError} `credit_not_prepaid` ou `credit_exceeds_remaining`.
   */
  async credit(request: CreditNoteRequest): Promise<Invoice> {
    const ventilation = creditNoteVentilationOf(
      request.corrected,
      request.priorCreditNotes,
      request.amountCents,
    );
    const at = this.clock.now();
    return this.uow.run(async () => {
      const legalEntityId = request.corrected.toState().legalEntityId;
      const number = await this.numbering.next(legalEntityId, request.issuedOn);
      // L'identifiant n'est tiré que pour un avoir qui s'émet.
      const note = Invoice.creditNote({
        id: this.ids.next(),
        number,
        issuedOn: request.issuedOn,
        corrected: request.corrected,
        priorCreditNotes: request.priorCreditNotes,
        orders: request.orders,
        lines: ventilation.lines,
        vat: ventilation.vat,
      });
      await this.invoices.insert(note);
      await this.events.publishTraced(new CreditNoteIssuedEvent(note, at));
      await this.durable.publish(new CreditNoteIssuedFact(note.id).durableFact());
      return note;
    });
  }

  private async sellerOf(legalEntityId: string): Promise<ComposedInvoiceSeller> {
    const seller = await this.sellers.sellerOf(legalEntityId);
    if (seller === null) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
    return seller;
  }

  private draft(
    request: InvoiceRequest,
    seller: ComposedInvoiceSeller,
    numberOf: (prefix: string, year: number) => InvoiceNumber,
  ): Invoice {
    const { legalEntityId: _entity, ...input } = request;
    const prefix = seller.facts.invoicePrefix;
    if (prefix === null) {
      // Sans préfixe, pas même un numéro d'essai : les refus se disent seuls.
      throw new InvoiceRequestRefusedError(
        partyRefusals(
          seller.facts,
          request.buyer,
          settlementKindOf(request.paymentMeans, request.nothingDue ?? false),
          {
            requirement: request.commitmentRequirement ?? null,
            commitment: request.budgetCommitment ?? null,
          },
          request.orders.map((order) => order.reference),
        ),
      );
    }
    return Invoice.issue({
      ...input,
      number: numberOf(prefix, Number(request.issuedOn.slice(0, 4))),
      sellerFacts: seller.facts,
      seller: seller.seller,
    });
  }
}

/** Un numéro d'essai : la bonne année, le préfixe de l'entité, le premier rang. */
function trialNumberOf(prefix: string, year: number): InvoiceNumber {
  return InvoiceNumber.compose(prefix, year, TRIAL_RANK);
}
