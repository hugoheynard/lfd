import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { PendingProposalsReader } from "../../adjustments/domain/ports/pending-proposals.reader.js";
import { PointageReader } from "../../adjustments/domain/ports/pointage.reader.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { PeriodQuote } from "../../domain/entities/period-quote.js";
import { InvoiceIssuanceBlockedError } from "../../domain/errors/invoice-issuance-blocked.error.js";
import { PeriodQuoteOrdersTakenError } from "../../domain/errors/period-quote-errors.js";
import { PeriodQuoteIssuedFact } from "../../domain/events/period-quote-issued.fact.js";
import { CancelledOrdersReader } from "../../domain/ports/cancelled-orders.reader.js";
import { OrderBudgetCommitmentsReader } from "../../domain/ports/order-budget-commitments.reader.js";
import { OrderExternalNumbersReader } from "../../domain/ports/order-external-numbers.reader.js";
import { OrderRowsLock } from "../../domain/ports/order-rows-lock.js";
import { PeriodQuoteOrdersReader } from "../../domain/ports/period-quote-orders.reader.js";
import { PeriodQuoteRepository } from "../../domain/ports/period-quote.repository.js";
import { orderPointageBlockers } from "../../domain/services/order-pointage-blocker.js";
import { orderProposalBlockers } from "../../domain/services/order-proposal-blocker.js";
import { periodTagOf } from "../../domain/services/invoicing-closures.js";
import type { PayerInvoicePlan } from "../../domain/services/monthly-invoicing.js";
import { liveGroupUnderLock } from "../live-invoice-group.js";
import type { Issuance, PayerIssue } from "../monthly-invoice-issuance.js";

/**
 * **Le devis de période, rangé à la clôture** (plan
 * `plan-clients-publics-chorus.md`, § 6 sexies, QD3 et v5 B3, S4). Une
 * transaction courte par groupe, comme une facture :
 *
 * 1. les lignes `orders` du groupe verrouillées (`OrderRowsLock`), ses
 *    annulées, ses engagements corrigés et ses bons au contenu changé retirés, ses bons relus par le
 *    pointage — la règle de l'émission ; un bon qui n'est plus pointé
 *    refuse le devis (`order_not_pointed`), un bon qu'une proposition retient
 *    aussi (`adjustment_pending`) ;
 * 2. le rang de la période pris au compteur, le devis v1 construit sur les
 *    commandes facturables (empreinte et total calculés par lui) ;
 * 3. le devis et ses commandes rangés en `ON CONFLICT DO NOTHING` : un devis
 *    vivant déjà là pour ce groupe gagne, et le passage ne range rien ;
 * 4. si la base n'a pas pris toutes les commandes, empreinte et total sont
 *    recalculés sur celles qu'elle a prises ;
 * 5. le fait durable `period_quote.issued` écrit avec lui.
 *
 * Aucune issue dans `invoice_monthly_outcome`, aucun `invoice.signalled` :
 * le devis remplace la facture de ce groupe. Un refus est rendu à l'appelant,
 * qui le signale comme le refus d'une facture.
 */
@Injectable()
export class PeriodQuoteShelver {
  constructor(
    private readonly quotes: PeriodQuoteRepository,
    private readonly rows: OrderRowsLock,
    private readonly cancelled: CancelledOrdersReader,
    private readonly commitments: OrderBudgetCommitmentsReader,
    private readonly contents: PeriodQuoteOrdersReader,
    private readonly externalNumbers: OrderExternalNumbersReader,
    private readonly pointage: PointageReader,
    private readonly proposals: PendingProposalsReader,
    private readonly ids: IdGenerator,
    private readonly durable: DurablePublisher,
    private readonly uow: UnitOfWork,
  ) {}

  /** @throws ce que le devis ou la base refusent — rien n'est alors rangé. */
  shelve(planned: PayerInvoicePlan, issuance: Issuance): Promise<PayerIssue> {
    const { payerId } = planned;
    return this.uow.run(async (): Promise<PayerIssue> => {
      const { rows, cancelled, commitments, contents, externalNumbers } = this;
      const { pointage, proposals } = this;
      const group = await liveGroupUnderLock(
        { rows, cancelled, commitments, contents, externalNumbers, pointage, proposals },
        planned,
        issuance.context.commitmentRequirements,
      );
      if (group === null || group.billable.length === 0) {
        return { kind: "void", payerCompanyId: payerId };
      }
      // Un pointage tombé, ou une proposition faite, depuis la préparation
      // retient le groupe comme la facture : rien n'est rangé, le refus est signalé.
      const facts = group.billable.map((order) => ({ ...order, reference: order.orderNumber }));
      const held = [...orderPointageBlockers(facts), ...orderProposalBlockers(facts)];
      if (held.length > 0) {
        throw new InvoiceIssuanceBlockedError(held);
      }
      const quote = await this.draft(group, issuance);
      const kept = await this.quotes.insertAwaiting(quote);
      if (kept === null) {
        return { kind: "void", payerCompanyId: payerId };
      }
      if (kept.size === 0) {
        throw new PeriodQuoteOrdersTakenError(quote.toSnapshot().payerName);
      }
      const shelved = kept.size === quote.orderIds.length ? quote : quote.keeping(kept);
      if (shelved !== quote) {
        await this.quotes.save(shelved);
      }
      await this.durable.publish(new PeriodQuoteIssuedFact(shelved.id).durableFact());
      return { kind: "quoted", payerCompanyId: payerId, number: shelved.number };
    });
  }

  private async draft(group: PayerInvoicePlan, issuance: Issuance): Promise<PeriodQuote> {
    const closesAt = issuance.period.closesAt;
    return PeriodQuote.shelve({
      id: this.ids.next(),
      rank: await this.quotes.nextRank(issuance.legalEntityId, periodTagOf(closesAt)),
      legalEntityId: issuance.legalEntityId,
      payerCompanyId: group.payerId,
      payerName: issuance.context.names.get(group.payerId) ?? group.payerId,
      mandateId: group.mandate?.mandateId ?? null,
      serviceCode: group.budgetCommitment?.serviceCode ?? "",
      periodStartsAt: issuance.payerPeriodOf(group.payerId).startsAt,
      periodClosesAt: closesAt,
      orders: group.billable,
      createdAt: issuance.at,
    });
  }
}
