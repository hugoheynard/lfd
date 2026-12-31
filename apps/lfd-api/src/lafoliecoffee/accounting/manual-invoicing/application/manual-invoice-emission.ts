import type { ManualInvoiceBuyerPayload, ManualPaymentPayload } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import type { Invoice, InvoiceBuyerKind } from "../../../../invoicing/channels/body/index.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { InvoicePayLinkOpener } from "../../application/services/invoice-pay-link-opener.js";
import { OrderInvoiceRequests } from "../../application/services/order-invoice-requests.js";
import { InvoiceCollection } from "../../domain/entities/invoice-collection.js";
import { InvoiceCollectionRepository } from "../../domain/ports/invoice-collection.repository.js";
import { InvoiceNoticeHolder } from "../../domain/ports/invoice-notice-holds.js";
import { OUTSIDE_LEDGER_ACTIVITY_ID } from "../domain/entities/accounting-activity.js";
import { OutsideLedgerOnAccountError } from "../domain/errors/manual-invoice-issuance-errors.js";
import { ManualInvoiceIssuedEvent } from "../domain/events/manual-invoice-issued.event.js";
import { ManualInvoiceActivityRecorder } from "../domain/ports/manual-invoice-activities.js";
import type { ManualInvoiceBody } from "../domain/services/manual-invoice-input.js";
import type { ManualInvoiceSettings } from "../domain/value-objects/manual-invoice-settings.js";
import { ManualInvoiceBuyers } from "./manual-invoice-buyers.js";
import type { ManualPieceContext } from "./manual-invoice-preparation.js";
import { ManualInvoiceTerms } from "./manual-invoice-terms.js";

/** Ce qu'une facture libre fige, tout jugé d'avance sauf l'acheteur et le moyen. */
export interface ManualEmissionRequest {
  readonly invoiceId: string;
  readonly legalEntityId: string;
  readonly context: ManualPieceContext;
  readonly buyer: ManualInvoiceBuyerPayload;
  readonly payment: ManualPaymentPayload;
  readonly deliveryPeriod: { readonly start: string; readonly end: string };
  readonly deliveryAddressLines: readonly string[] | null;
  /** Les montants : calculés à l'instant, ou recopiés d'un devis. */
  readonly body: ManualInvoiceBody;
  readonly settings: ManualInvoiceSettings;
  readonly staffId: string;
  readonly at: Date;
  /** Le jour (Paris) de `at`. */
  readonly issuedOn: string;
}

/**
 * **Émet une facture libre** (`plan-facture-libre.md`, § 2.4 à § 2.10), sous
 * l'unité de travail de l'appelant : l'acheteur (un ponctuel neuf est créé
 * avec son compte), le moyen et son échéance, la facture et son numéro,
 * le lien de paiement d'une facture à la carte par lien, son activité
 * (`manual_invoice`), son suivi au prélèvement si le client est prélevé, la retenue de l'e-mail en envoi manuel, et le fait
 * `invoice.manually_issued`.
 *
 * Les montants arrivent faits : l'émission d'une saisie les calcule juste
 * avant, « Facturer ce devis » recopie ceux du devis sans recalculer.
 * L'agrégat de la facture revérifie que lignes, remises, frais et totaux
 * s'accordent, et refuse en le nommant sinon.
 */
@Injectable()
export class ManualInvoiceEmission {
  constructor(
    private readonly requests: OrderInvoiceRequests,
    private readonly buyers: ManualInvoiceBuyers,
    private readonly terms: ManualInvoiceTerms,
    private readonly recorder: ManualInvoiceActivityRecorder,
    private readonly holder: InvoiceNoticeHolder,
    private readonly events: DomainEventPublisher,
    private readonly payLinks: InvoicePayLinkOpener,
    private readonly collections: InvoiceCollectionRepository,
  ) {}

  /** @throws les refus de l'acheteur, du moyen et de l'émission, nommés. */
  async emit(request: ManualEmissionRequest): Promise<Invoice> {
    const { at, settings, legalEntityId } = request;
    if (
      request.context.activity.id === OUTSIDE_LEDGER_ACTIVITY_ID &&
      request.payment.choice === "on_account"
    ) {
      throw new OutsideLedgerOnAccountError();
    }
    const buyer = await this.buyers.resolve(request.buyer, legalEntityId, {
      settings,
      entityName: request.context.entityName,
      staffId: request.staffId,
      at,
    });
    const { awaitsCollection, ...terms } = await this.terms.of(request.payment, buyer, {
      legalEntityId,
      issuedOn: request.issuedOn,
      at,
      settings,
    });
    const invoice = await this.requests.issueStandalone({
      id: request.invoiceId,
      legalEntityId,
      buyerKind: buyer.kind,
      issuedOn: request.issuedOn,
      ...terms,
      buyer: buyer.buyer,
      deliveryAddressLines: request.deliveryAddressLines,
      ...request.body,
      prepayment: null,
      deliveryPeriod: request.deliveryPeriod,
    });
    // Au compte, pour un payeur à la carte par lien : le lien de la facture,
    // dans la même transaction.
    await this.payLinks.openFor(invoice);
    await this.recorder.record({
      invoiceId: request.invoiceId,
      activityId: request.context.activity.id,
      recordedAt: at,
    });
    if (awaitsCollection) {
      const { number, vat } = invoice.toState();
      // Après l'activité : le suivi ne prend qu'une facture libre (clé étrangère).
      await this.collections.saveAll([
        InvoiceCollection.await({
          invoiceId: request.invoiceId,
          invoiceNumber: number,
          amountCents: vat.totalCents,
          issuedAt: at,
        }),
      ]);
    }
    if (settings.noticeSending === "manual") {
      await this.holder.hold({
        invoiceId: request.invoiceId,
        legalEntityId,
        periodClosesAt: null,
        heldAt: at,
      });
    }
    await this.events.publishTraced(issuedEvent(invoice, request, buyer.kind));
    return invoice;
  }
}

/** Le fait au journal : ce que seule l'application sait de la pièce. */
function issuedEvent(
  invoice: Invoice,
  request: ManualEmissionRequest,
  buyerKind: InvoiceBuyerKind,
): ManualInvoiceIssuedEvent {
  const state = invoice.toState();
  return new ManualInvoiceIssuedEvent(
    {
      invoiceId: state.id,
      number: state.number,
      legalEntity: { id: request.legalEntityId, name: request.context.entityName },
      buyerName: state.buyer.name,
      buyerKind,
      activityName: request.context.activity.name,
      settlement: request.payment.choice,
      totalCents: state.vat.totalCents,
    },
    request.at,
  );
}
