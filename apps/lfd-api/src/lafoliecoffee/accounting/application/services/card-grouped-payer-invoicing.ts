import { Injectable, Logger } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";
import { CardGroupedInvoiceBlockedEvent } from "../../domain/events/card-invoicing.events.js";
import type { LegalEntitySubject } from "../../domain/events/legal-entity.events.js";
import { CardInvoiceOutcomes } from "../../domain/ports/card-invoice-outcomes.js";
import type { CardGroupedIssue } from "../../domain/ports/card-grouped-closure-invoicing.js";
import {
  CardGroupedInvoiceOutcomes,
  CardGroupedOutcomeReader,
  type CardGroupedOutcomeKey,
} from "../../domain/ports/card-grouped-invoice-outcomes.js";
import { CardGroupedOrdersReader } from "../../domain/ports/card-grouped-orders.reader.js";
import { CardInvoicingReader } from "../../domain/ports/card-invoicing.reader.js";
import { CreditorReader } from "../../domain/ports/creditor.reader.js";
import { InvoiceIssuersReader } from "../../domain/ports/invoice-issuers.reader.js";
import { OrderInvoicingLock } from "../../domain/ports/order-invoicing-lock.js";
import { StatementBuyerReader } from "../../domain/ports/statement-buyer.reader.js";
import { billedPayerOf } from "../../domain/services/billed-payer.js";
import type { BillingCycle } from "../../domain/services/billing-cycle.js";
import {
  cardInvoiceVerdict,
  type CardInvoiceCandidate,
} from "../../domain/services/card-invoicing.js";
import { composeCardInvoice } from "../card-invoice-composition.js";
import { InvoiceNoticeHolding } from "./invoice-notice-holding.js";
import { OrderInvoiceRequests } from "./order-invoice-requests.js";
import { RefundReconciler } from "./refund-reconciler.js";

/** Une facture regroupée à tenter : un payeur, sa période close, le jour d'émission. */
export interface CardGroupedPayerRun {
  readonly legalEntity: LegalEntitySubject;
  readonly payerCompanyId: string;
  /** La période DU PAYEUR, close à la clôture de l'émission. */
  readonly period: BillingCycle;
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly at: Date;
}

/**
 * **La facture regroupée d'UN payeur à une clôture**
 * (`plan-facture-carte-regroupee.md`, § 3.4, § 8.1 à § 8.4, § 8.8).
 *
 * Une transaction : l'issue `issued` déjà rangée ne se refait pas ; puis
 * chaque commande de l'assiette, sous SON verrou pris dans l'ordre des
 * identifiants, est relue et rejugée par le verdict de la facture carte
 * comme si elle se facturait seule — n'entrent que celles qui seraient
 * `issuable`, de ce payeur. Aucune : issue `empty`. Sinon UNE facture 380
 * acquittée (`composeCardInvoice`), émise sans ligne d'encaissement, son
 * issue, son e-mail retenu si l'émission automatique est coupée, puis le
 * rapprochement des remboursements de chaque commande, sous son verrou.
 *
 * 🔴 Rien ne lève : un refus — jugé avant tout numéro — est rangé (`blocked`),
 * journalisé et sonné ; chaque commande retenue est alors rangée dans les
 * factures carte signalées, où « Réessayer » lui émet sa facture seule
 * (§ 8.1). Une panne défait la transaction et se range de même.
 */
@Injectable()
export class CardGroupedPayerInvoicing {
  private readonly logger = new Logger(CardGroupedPayerInvoicing.name);

  constructor(
    private readonly orders: CardGroupedOrdersReader,
    private readonly lock: OrderInvoicingLock,
    private readonly reader: CardInvoicingReader,
    private readonly attempts: CardGroupedOutcomeReader,
    private readonly outcomes: CardGroupedInvoiceOutcomes,
    private readonly orderOutcomes: CardInvoiceOutcomes,
    private readonly creditors: CreditorReader,
    private readonly issuers: InvoiceIssuersReader,
    private readonly buyers: StatementBuyerReader,
    private readonly requests: OrderInvoiceRequests,
    private readonly reconciler: RefundReconciler,
    private readonly notices: InvoiceNoticeHolding,
    private readonly events: DomainEventPublisher,
    private readonly ids: IdGenerator,
    private readonly uow: UnitOfWork,
  ) {}

  async issue(run: CardGroupedPayerRun): Promise<CardGroupedIssue> {
    try {
      return await this.uow.run(() => this.issueUnderLocks(run));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn({
        message: "card_grouped_invoice_blocked",
        payerId: run.payerCompanyId,
        reason: message,
      });
      return this.uow.run(() => this.signal(run, run.payerCompanyId, message, []));
    }
  }

  private async issueUnderLocks(run: CardGroupedPayerRun): Promise<CardGroupedIssue> {
    const { payerCompanyId } = run;
    const key = keyOf(run);
    if ((await this.attempts.outcomeOf(key)) === "issued") {
      return { kind: "already_issued", payerCompanyId };
    }
    const candidates = await this.issuableUnderLocks(run);
    if (candidates.length === 0) {
      await this.outcomes.recordEmpty(key, run.at);
      return { kind: "empty", payerCompanyId };
    }
    const readers = {
      creditors: this.creditors,
      issuers: this.issuers,
      buyers: this.buyers,
      readiness: this.requests,
    };
    const composed = await composeCardInvoice(readers, {
      payerCompanyId,
      candidates,
      id: this.ids.next(),
      issuedOn: run.issuedOn,
      period: run.period,
    });
    if (composed.kind === "blocked") {
      return this.signal(run, composed.payerName, composed.message, candidates);
    }
    const refusal = await this.refusalOf(composed.request.invoice);
    if (refusal !== null) {
      return this.signal(run, composed.payerName, refusal, candidates);
    }
    const invoice = await this.requests.invoice(composed.request, "none");
    await this.outcomes.recordIssued(key, invoice.id, run.at);
    await this.notices.holdIfManual(
      { legalEntityId: run.legalEntity.id, periodClosesAt: run.period.closesAt },
      invoice.id,
    );
    for (const candidate of candidates) {
      // Les remboursements déjà constatés deviennent leurs avoirs (§ 8.2) ;
      // le verrou de chaque commande est déjà tenu.
      await this.reconciler.reconcile(candidate.orderId);
    }
    return { kind: "issued", payerCompanyId, number: invoice.number };
  }

  /** L'assiette, relue sous le verrou de chaque commande, et rejugée seule. */
  private async issuableUnderLocks(
    run: CardGroupedPayerRun,
  ): Promise<readonly CardInvoiceCandidate[]> {
    const ids = [...(await this.orders.uninvoicedOf(run.payerCompanyId, run.period))].sort();
    const issuable: CardInvoiceCandidate[] = [];
    for (const orderId of ids) {
      await this.lock.lock(orderId);
      const candidate = await this.reader.candidate(orderId);
      if (
        candidate !== null &&
        cardInvoiceVerdict(candidate) === "issuable" &&
        payerOf(candidate) === run.payerCompanyId
      ) {
        issuable.push(candidate);
      }
    }
    return issuable;
  }

  /** La demande jugée à blanc, avant tout numéro ; le refus en clair, ou `null`. */
  private async refusalOf(
    request: Parameters<OrderInvoiceRequests["check"]>[0],
  ): Promise<string | null> {
    try {
      await this.requests.check(request);
      return null;
    } catch (error: unknown) {
      if (error instanceof DomainError || error instanceof BusinessError) {
        return error.message;
      }
      throw error;
    }
  }

  /**
   * L'issue `blocked`, son fait au journal (et la cloche) — le même refus
   * rejoué ne se redit pas ; chaque commande retenue rangée dans les
   * factures carte signalées, pour sa facture seule.
   */
  private async signal(
    run: CardGroupedPayerRun,
    payerName: string,
    message: string,
    candidates: readonly CardInvoiceCandidate[],
  ): Promise<CardGroupedIssue> {
    const { payerCompanyId } = run;
    if (await this.outcomes.recordBlocked(keyOf(run), message, run.at)) {
      await this.events.publishTraced(
        new CardGroupedInvoiceBlockedEvent(
          { id: payerCompanyId, name: payerName },
          run.legalEntity,
          run.period,
          message,
          run.at,
        ),
      );
    }
    for (const candidate of candidates) {
      await this.orderOutcomes.recordBlocked(
        {
          orderId: candidate.orderId,
          orderNumber: candidate.orderNumber,
          legalEntityId: run.legalEntity.id,
          payerCompanyId,
          payerName,
          at: run.at,
        },
        message,
      );
    }
    return { kind: "blocked", payerCompanyId, message };
  }
}

function keyOf(run: CardGroupedPayerRun): CardGroupedOutcomeKey {
  return {
    legalEntityId: run.legalEntity.id,
    payerCompanyId: run.payerCompanyId,
    periodClosesAt: run.period.closesAt,
  };
}

/** Le payeur facturé de la commande — un site qui suit un autre payeur n'entre pas ici. */
function payerOf(candidate: CardInvoiceCandidate): string | null {
  if (candidate.companyId === null) {
    return null;
  }
  return billedPayerOf(
    {
      companyId: candidate.companyId,
      placedAt: candidate.placedAt,
      billedCompanyId: candidate.billedCompanyId,
    },
    candidate.follows,
  );
}
