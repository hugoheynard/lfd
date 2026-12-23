import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { InvoiceXmlInconsistentError } from "../../../../../invoicing/channels/documents/index.js";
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
import { OrderToInvoiceNotFoundError } from "../../../domain/errors/card-invoice-errors.js";
import { CardInvoicingReader } from "../../../domain/ports/card-invoicing.reader.js";
import { InvoiceNoticeHolder } from "../../../domain/ports/invoice-notice-holds.js";
import { OrderCreditNotes } from "../../../domain/ports/order-credit-notes.js";
import { OrderInvoicingLock } from "../../../domain/ports/order-invoicing-lock.js";
import type { OrderInvoiceRequest } from "../../../domain/services/invoice-from-dossier.js";
import { OneOffBuyer } from "../../../manual-invoicing/domain/entities/one-off-buyer.js";
import { OneOffBuyerRepository } from "../../../manual-invoicing/domain/ports/one-off-buyer.repository.js";
import type { RetailSale } from "../../domain/entities/retail-sale.js";
import { RetailInvoiceUnrenderableError } from "../../domain/errors/retail-invoice-errors.js";
import { RetailInvoiceIssuedEvent } from "../../domain/events/retail-invoice-issued.event.js";
import { retailInvoiceRequest } from "../retail-invoice-composition.js";
import { RetailInvoiceEligibility } from "../services/retail-invoice-eligibility.js";
import { EstablishRetailInvoiceCommand } from "./establish-retail-invoice.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const ESTABLISH_GESTURE = "accounting.establish-retail-invoice";

/**
 * **« Établir la facture »** d'une vente à un particulier, à sa demande
 * (`documentation/comptabilite/facturation/plan-factures-des-particuliers.md`,
 * § 2.4). Sous le verrou de la commande, dans une transaction : rejuger, composer
 * sur les montants de la vente, juger la demande et son XML à blanc, PUIS écrire
 * l'acheteur, la facture et son numéro, la retenue de l'e-mail, le fait, les
 * avoirs des remboursements déjà passés, et le sceau. Un refus ne laisse ni
 * numéro, ni acheteur.
 *
 * 🔴 Aucun e-mail ne part d'ici : la retenue s'écrit avec la facture, sans quoi
 * l'abonné de `invoice.issued` l'enverrait.
 *
 * @throws {RetailSaleOrderNotFoundError}
 * @throws {RetailInvoiceForProOrderError} @throws {RetailInvoiceWithoutSaleError}
 * @throws {RetailInvoiceAlreadyIssuedError} @throws {RetailInvoiceFullyRefundedError}
 * @throws {InvalidManualInvoicingReferenceError} le nom, l'adresse, le pays ou l'e-mail, nommé.
 * @throws {RetailInvoiceMismatchError} @throws {RetailInvoiceUnrenderableError}
 * @throws {InvoiceIssuanceBlockedError} ce qui manque à la société, en phrases.
 */
@CommandHandler(EstablishRetailInvoiceCommand)
export class EstablishRetailInvoiceHandler implements ICommandHandler<
  EstablishRetailInvoiceCommand,
  string
> {
  constructor(
    private readonly lock: OrderInvoicingLock,
    private readonly eligibility: RetailInvoiceEligibility,
    private readonly delivered: CardInvoicingReader,
    private readonly requests: OrderInvoiceRequests,
    private readonly buyers: OneOffBuyerRepository,
    private readonly holder: InvoiceNoticeHolder,
    private readonly creditNotes: OrderCreditNotes,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: EstablishRetailInvoiceCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: ESTABLISH_GESTURE,
        subject: intentSubject(command.orderId, command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          await this.lock.lock(command.orderId);
          const id = await this.establish(command);
          await seal(id);
          return id;
        }),
    );
  }

  private async establish(command: EstablishRetailInvoiceCommand): Promise<string> {
    const { orderId } = command;
    const standing = await this.eligibility.of(orderId);
    if (standing.kind !== "issuable") {
      throw standing.refusal;
    }
    const { orderNumber, sale } = standing;
    const at = this.clock.now();
    const buyer = this.buyerOf(command, sale, at);
    const request = await this.requestFor(orderId, sale, buyer, at);
    await this.judge(orderNumber, request);
    await this.buyers.create(buyer);
    const invoice = await this.requests.invoiceIndividual(request);
    const { id, number, legalEntityId, vat } = invoice.toState();
    await this.holder.hold({ invoiceId: id, legalEntityId, periodClosesAt: null, heldAt: at });
    await this.events.publishTraced(
      new RetailInvoiceIssuedEvent(
        { id: orderId, number: orderNumber },
        { id, number },
        vat.totalCents,
        at,
      ),
    );
    await this.creditNotes.reconcile(orderId);
    return id;
  }

  private buyerOf(
    { orderId, payload, staffId }: EstablishRetailInvoiceCommand,
    sale: RetailSale,
    at: Date,
  ): OneOffBuyer {
    return OneOffBuyer.registerForSale({
      id: this.ids.next(),
      orderId,
      name: payload.name,
      addressLines: payload.addressLines,
      countryCode: payload.countryCode,
      email: payload.email ?? null,
      legalEntityId: sale.toState().legalEntityId,
      createdAt: at,
      createdByStaffId: staffId,
    });
  }

  private async requestFor(
    orderId: string,
    sale: RetailSale,
    buyer: OneOffBuyer,
    at: Date,
  ): Promise<OrderInvoiceRequest> {
    const candidate = await this.delivered.candidate(orderId);
    if (candidate === null) {
      throw new OrderToInvoiceNotFoundError(orderId);
    }
    return retailInvoiceRequest(
      { id: this.ids.next(), issuedOn: instantToLocal(at).day, sale, buyer, candidate },
      this.requests,
    );
  }

  /** À blanc, avant d'écrire quoi que ce soit. */
  private async judge(orderNumber: string, request: OrderInvoiceRequest): Promise<void> {
    try {
      await this.requests.checkIndividual(request.invoice);
    } catch (error: unknown) {
      throw error instanceof InvoiceXmlInconsistentError
        ? new RetailInvoiceUnrenderableError(orderNumber, error.violations)
        : error;
    }
  }
}
