import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import type { Invoice, InvoiceBuyerKind } from "../../../../../invoicing/channels/body/index.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/index.js";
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
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import { InvoiceNoticeHolder } from "../../../domain/ports/invoice-notice-holds.js";
import type { AccountingActivity } from "../../domain/entities/accounting-activity.js";
import { ManualInvoiceActivityNotFoundError } from "../../domain/errors/manual-invoice-issuance-errors.js";
import { ManualInvoiceIssuedEvent } from "../../domain/events/manual-invoice-issued.event.js";
import { AccountingActivitiesReader } from "../../domain/ports/accounting-activity.repository.js";
import { ManualInvoiceActivityRecorder } from "../../domain/ports/manual-invoice-activities.js";
import { ManualInvoiceArticlesReader } from "../../domain/ports/manual-invoice-article.repository.js";
import { ManualInvoiceSettingsReader } from "../../domain/ports/manual-invoice-settings.repository.js";
import { calculateManualInvoice } from "../../domain/services/manual-invoice-calculation.js";
import type { ManualInvoiceBody } from "../../domain/services/manual-invoice-input.js";
import { offeredManualInvoice } from "../../domain/services/offered-manual-invoice.js";
import { assertCalendarDay } from "../../domain/value-objects/calendar-day.js";
import type { IssueManualInvoicePayload } from "@lfd/backoffice-contracts";
import { ManualInvoiceBuyers } from "../manual-invoice-buyers.js";
import { manualInvoiceInputOf } from "../manual-invoice-input-mapping.js";
import { ManualInvoiceTerms } from "../manual-invoice-terms.js";
import { IssueManualInvoiceCommand } from "./issue-manual-invoice.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const ISSUE_GESTURE = "accounting.manual-invoice.issue";

/** Le fait au journal : ce que seule l'application sait de la pièce. */
function issuedEvent(
  invoice: Invoice,
  payload: IssueManualInvoicePayload,
  prepared: PreparedManualInvoice,
  buyerKind: InvoiceBuyerKind,
  at: Date,
): ManualInvoiceIssuedEvent {
  const state = invoice.toState();
  return new ManualInvoiceIssuedEvent(
    {
      invoiceId: state.id,
      number: state.number,
      legalEntity: { id: payload.legalEntityId, name: prepared.entityName },
      buyerName: state.buyer.name,
      buyerKind,
      activityName: prepared.activity.name,
      settlement: payload.payment.choice,
      totalCents: state.vat.totalCents,
    },
    at,
  );
}

/** Ce qui se juge avant d'ouvrir la transaction : rien n'y est écrit. */
interface PreparedManualInvoice {
  readonly activity: AccountingActivity;
  readonly body: ManualInvoiceBody;
  readonly entityName: string;
}

/**
 * **Émet une facture libre** (`plan-facture-libre.md`, § 2.4 à § 2.10) :
 * l'entité et l'activité choisies, l'acheteur — un client, ou un acheteur
 * ponctuel créé ici avec son compte —, les lignes calculées (ou offertes),
 * le moyen choisi. Dans UNE transaction : l'acheteur ponctuel et son code,
 * la facture (numéro compris), son activité (`manual_invoice`), le fait au
 * journal et le sceau de l'intention. Tout ce qui peut refuser se juge avant
 * le numéro : un refus de l'émission défait l'acheteur avec elle.
 *
 * **L'e-mail « Votre facture »** suit le réglage de l'entité (§ 2.12 nonies) :
 * en envoi manuel (le défaut), la retenue s'écrit dans la même transaction,
 * et l'abonné de `invoice.issued` ne fait que rendre le PDF ; « Envoyer la
 * facture » la fait partir. En envoi automatique, l'abonné envoie.
 *
 * La date (ou la période) de livraison est exigée et figée au corps v3 :
 * BT-72 pour un jour, BG-14 pour une période, et sur le PDF.
 *
 * @throws {ManualInvoiceActivityNotFoundError} @throws {LegalEntityNotFoundError}
 * @throws {ManualInvoiceArticleUnavailableError} @throws {ManualInvoiceMixedActivitiesError}
 * @throws {InvoiceIssuanceBlockedError} les refus des parties, en phrases.
 * @throws les refus du calcul, de l'acheteur et du moyen, nommés.
 */
@CommandHandler(IssueManualInvoiceCommand)
export class IssueManualInvoiceHandler implements ICommandHandler<
  IssueManualInvoiceCommand,
  string
> {
  constructor(
    private readonly requests: OrderInvoiceRequests,
    private readonly activities: AccountingActivitiesReader,
    private readonly articles: ManualInvoiceArticlesReader,
    private readonly settings: ManualInvoiceSettingsReader,
    private readonly entities: EntityNames,
    private readonly buyers: ManualInvoiceBuyers,
    private readonly terms: ManualInvoiceTerms,
    private readonly recorder: ManualInvoiceActivityRecorder,
    private readonly holder: InvoiceNoticeHolder,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: IssueManualInvoiceCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: ISSUE_GESTURE,
        subject: intentSubject("manual-invoice", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.issue(command, seal),
    );
  }

  private async issue(
    command: IssueManualInvoiceCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { payload } = command;
    const at = this.clock.now();
    const issuedOn = instantToLocal(at).day;
    assertCalendarDay("date de livraison", payload.deliveredOn);
    if (payload.deliveredUntil !== undefined) {
      assertCalendarDay("fin de livraison", payload.deliveredUntil);
    }
    const prepared = await this.prepare(payload);
    const settings = await this.settings.of(payload.legalEntityId);
    const id = this.ids.next();
    await this.uow.run(async () => {
      const buyer = await this.buyers.resolve(payload.buyer, payload.legalEntityId, {
        settings,
        entityName: prepared.entityName,
        staffId: command.staffId,
        at,
      });
      const terms = await this.terms.of(payload.payment, buyer, {
        legalEntityId: payload.legalEntityId,
        issuedOn,
        at,
        settings,
      });
      const invoice = await this.requests.issueStandalone({
        id,
        legalEntityId: payload.legalEntityId,
        buyerKind: buyer.kind,
        issuedOn,
        ...terms,
        buyer: buyer.buyer,
        deliveryAddressLines: payload.deliveryAddressLines ?? null,
        ...prepared.body,
        prepayment: null,
        deliveryPeriod: {
          start: payload.deliveredOn,
          end: payload.deliveredUntil ?? payload.deliveredOn,
        },
      });
      await this.recorder.record({
        invoiceId: id,
        activityId: prepared.activity.id,
        recordedAt: at,
      });
      if (settings.noticeSending === "manual") {
        await this.holder.hold({
          invoiceId: id,
          legalEntityId: payload.legalEntityId,
          periodClosesAt: null,
          heldAt: at,
        });
      }
      await this.events.publishTraced(issuedEvent(invoice, payload, prepared, buyer.kind, at));
      await seal(id);
    });
    return id;
  }

  /** L'activité, l'entité et le calcul — lus et jugés sans rien écrire. */
  private async prepare(payload: IssueManualInvoicePayload): Promise<PreparedManualInvoice> {
    const [activities, articles, names] = await Promise.all([
      this.activities.byIds([payload.activityId]),
      this.articles.active(),
      this.entities.namesOf([payload.legalEntityId]),
    ]);
    const activity = activities[0];
    if (activity === undefined) {
      throw new ManualInvoiceActivityNotFoundError(payload.activityId);
    }
    const entityName = names.get(payload.legalEntityId);
    if (entityName === undefined) {
      throw new LegalEntityNotFoundError(payload.legalEntityId);
    }
    const input = manualInvoiceInputOf(payload, activity, articles);
    const body =
      payload.payment.choice === "offered"
        ? offeredManualInvoice(input)
        : calculateManualInvoice(input);
    return { activity, body, entityName };
  }
}
