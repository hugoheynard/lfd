import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { DurablePublisher } from "../../../platform/outbox/durable-publisher.js";
import { Clock } from "../../../platform/time/clock.js";
import { Invoices } from "../../channels/requests/invoices.js";
import { Invoice } from "../domain/entities/invoice.js";
import { partyRefusals } from "../domain/entities/invoice-parties.js";
import type {
  CreditNoteRequest,
  InvoiceRequest,
  StandaloneInvoiceRequest,
} from "../domain/entities/invoice-request.js";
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
import { assertRetailXmlStands } from "../../documents/domain/services/facturx-judgement.js";
import { admittedVatGapCents } from "../../documents/domain/services/facturx-vat-gap.js";

/** Le premier rang d'une séquence : le numéro d'essai de la vérification. */
const TRIAL_RANK = 1;
/** L'identifiant d'un avoir d'essai : il ne s'écrit jamais. */
const TRIAL_ID = "trial";

/**
 * **Émet une facture ou un avoir** (`le-bloc-invoicing.md`, § 2) : compose
 * le vendeur, juge la demande, prend le numéro, écrit la pièce et pose ses
 * faits, dans l'unité de travail de l'appelant (qu'il rejoint).
 *
 * 🔴 Tout ce qui peut refuser se juge AVANT de prendre un numéro : la pièce
 * est construite à blanc sous un numéro d'essai de la bonne année et du
 * préfixe de l'entité, et seul le rang change ensuite. Un refus levé après
 * la numérotation avorterait la transaction de l'appelant. La pièce d'une vente
 * à un particulier va plus loin : son XML complet se juge aussi
 * (`assertRetailXmlStands`).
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
   * @throws {InvoiceXmlInconsistentError} le XML d'une vente à un particulier ne tient pas.
   */
  async check(request: InvoiceRequest): Promise<void> {
    await this.uow.run(async () => {
      assertRetailXmlStands(
        this.draft(request, await this.sellerOf(request.legalEntityId), trialNumberOf),
      );
    });
  }

  /**
   * @throws {InvoiceRequestRefusedError} les refus des parties — sans numéro consommé.
   * @throws ce que l'agrégat refuse d'autre — sans numéro consommé.
   */
  async issue(request: InvoiceRequest): Promise<Invoice> {
    return this.emit(request, (seller, numberOf) => this.draft(request, seller, numberOf));
  }

  /**
   * La facture sans bon (`plan-facture-libre.md`, § 2.12) : le même chemin
   * que `issue` — jugée à blanc, puis numérotée, écrite et annoncée —, par
   * `Invoice.issueStandalone`.
   *
   * @throws {InvoiceRequestRefusedError} les refus des parties — sans numéro consommé.
   * @throws ce que l'agrégat refuse d'autre — sans numéro consommé.
   */
  async issueStandalone(request: StandaloneInvoiceRequest): Promise<Invoice> {
    return this.emit(request, (seller, numberOf) => {
      const { legalEntityId: _entity, ...input } = request;
      return Invoice.issueStandalone({
        ...input,
        number: numberOf(prefixOrRefusal(request, seller, []), yearOf(request.issuedOn)),
        sellerFacts: seller.facts,
        seller: seller.seller,
      });
    });
  }

  /**
   * Juge la pièce à blanc sous un numéro d'essai, prend le numéro, la
   * reconstruit sous lui, l'écrit et pose ses faits — dans l'unité de travail
   * de l'appelant.
   */
  private async emit(
    request: Pick<InvoiceRequest, "legalEntityId" | "issuedOn">,
    build: (seller: ComposedInvoiceSeller, numberOf: NumberOf) => Invoice,
  ): Promise<Invoice> {
    const at = this.clock.now();
    return this.uow.run(async () => {
      const seller = await this.sellerOf(request.legalEntityId);
      assertRetailXmlStands(build(seller, trialNumberOf));
      const number = await this.numbering.next(request.legalEntityId, request.issuedOn);
      const invoice = build(seller, () => number);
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
      request.part,
    );
    const at = this.clock.now();
    const noteOf = (id: string, number: InvoiceNumber): Invoice =>
      Invoice.creditNote({
        id,
        number,
        issuedOn: request.issuedOn,
        corrected: request.corrected,
        priorCreditNotes: request.priorCreditNotes,
        orders: request.orders,
        lines: ventilation.lines,
        vat: ventilation.vat,
      });
    return this.uow.run(async () => {
      if (admittedVatGapCents(request.corrected.toState()) !== undefined) {
        assertRetailXmlStands(
          noteOf(TRIAL_ID, trialNumberAfter(request)),
          request.priorCreditNotes.length,
        );
      }
      const legalEntityId = request.corrected.toState().legalEntityId;
      const number = await this.numbering.next(legalEntityId, request.issuedOn);
      // L'identifiant n'est tiré que pour un avoir qui s'émet.
      const note = noteOf(this.ids.next(), number);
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
    numberOf: NumberOf,
  ): Invoice {
    const { legalEntityId: _entity, ...input } = request;
    const references = request.orders.map((order) => order.reference);
    return Invoice.issue({
      ...input,
      number: numberOf(prefixOrRefusal(request, seller, references), yearOf(request.issuedOn)),
      sellerFacts: seller.facts,
      seller: seller.seller,
    });
  }
}

type NumberOf = (prefix: string, year: number) => InvoiceNumber;

/** Le préfixe de l'entité. Sans lui, pas même un numéro d'essai : les refus se disent seuls. */
function prefixOrRefusal(
  request: Omit<InvoiceRequest, "orders" | "lines">,
  seller: ComposedInvoiceSeller,
  references: readonly string[],
): string {
  const prefix = seller.facts.invoicePrefix;
  if (prefix !== null) {
    return prefix;
  }
  throw new InvoiceRequestRefusedError(
    partyRefusals(
      seller.facts,
      request.buyer,
      settlementKindOf(
        request.paymentMeans,
        request.nothingDue ?? false,
        request.prepayment !== null,
      ),
      {
        requirement: request.commitmentRequirement ?? null,
        commitment: request.budgetCommitment ?? null,
      },
      references,
      request.buyerKind,
    ),
  );
}

function yearOf(issuedOn: string): number {
  return Number(issuedOn.slice(0, 4));
}

/** Un numéro d'essai : la bonne année, le préfixe de l'entité, le premier rang. */
function trialNumberOf(prefix: string, year: number): InvoiceNumber {
  return InvoiceNumber.compose(prefix, year, TRIAL_RANK);
}

/** Le numéro d'essai d'un avoir : jamais celui de la facture qu'il corrige. */
function trialNumberAfter(request: CreditNoteRequest): InvoiceNumber {
  const corrected = InvoiceNumber.parse(request.corrected.number);
  return InvoiceNumber.compose(corrected.prefix, yearOf(request.issuedOn), corrected.sequence + 1);
}
