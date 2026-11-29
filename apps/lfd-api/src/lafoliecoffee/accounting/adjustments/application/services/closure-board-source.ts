import { Injectable } from "@nestjs/common";

import { OpenStopOrdersReader } from "../../../../../delivery/channels/commerce/index.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import { CollectionMandatesReader } from "../../../domain/ports/collection-mandates.reader.js";
import { CreditorReader } from "../../../domain/ports/creditor.reader.js";
import { InvoiceIssuersReader } from "../../../domain/ports/invoice-issuers.reader.js";
import { MonthlyInvoicingReader } from "../../../domain/ports/monthly-invoicing.reader.js";
import { PayerCommitmentRequirementsReader } from "../../../domain/ports/payer-commitment-requirements.reader.js";
import { PayersCollectionMeansReader } from "../../../domain/ports/payers-collection-means.reader.js";
import { StatementBuyerReader } from "../../../domain/ports/statement-buyer.reader.js";
import { payerIssuanceBlockers } from "../../../domain/services/invoice-issuance-blockers.js";
import type { InvoicingCalendar } from "../../../domain/services/invoicing-calendar.js";
import { ordersByPayer } from "../../../domain/services/monthly-invoicing.js";
import { parisDay } from "../../../domain/services/pending-order-cycle.js";
import {
  monthlyContextOf,
  readMonthlyFacts,
} from "../../../application/monthly-invoice-support.js";
import { unique } from "../../../application/unique-ids.js";
import { ClosureBoardReader } from "../../domain/ports/closure-board.reader.js";
import { PendingProposalsReader } from "../../domain/ports/pending-proposals.reader.js";
import { PointageReader } from "../../domain/ports/pointage.reader.js";
import type { BoardFacts } from "../../domain/services/closure-board.js";

/** Un jour de plus que la dernière clôture : les arrêts ouverts du jour comptent. */
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * **Ce que la vue par clôture lit**, une fois pour toute la fenêtre
 * (`plan-pointage-avant-facture.md`, § 28, B2) : l'assiette de l'émission sur
 * `[plancher, dernière clôture[`, qui paie pour qui, où en est la facture, ses
 * issues rangées, ce qui range les bons en factures (mandats, moyens, fiches
 * Chorus — `readMonthlyFacts`, la lecture de l'émission), les manques des
 * payeurs, les arrêts ouverts, ce que le pointage en dit et les propositions
 * qui attendent leur validation. Jamais une
 * lecture par payeur ni par clôture.
 */
@Injectable()
export class ClosureBoardSource {
  constructor(
    private readonly board: ClosureBoardReader,
    private readonly creditors: CreditorReader,
    private readonly issuers: InvoiceIssuersReader,
    private readonly reader: MonthlyInvoicingReader,
    private readonly buyers: StatementBuyerReader,
    private readonly mandates: CollectionMandatesReader,
    private readonly means: PayersCollectionMeansReader,
    private readonly requirements: PayerCommitmentRequirementsReader,
    private readonly openStops: OpenStopOrdersReader,
    private readonly pointage: PointageReader,
    private readonly proposals: PendingProposalsReader,
    private readonly clock: Clock,
  ) {}

  /** @throws {LegalEntityNotFoundError} l'entité n'existe pas. */
  async assertEntity(legalEntityId: string): Promise<void> {
    if ((await this.creditors.snapshot(legalEntityId)) === null) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
  }

  /** Les faits de la vue pour ces clôtures (la plus ancienne d'abord). */
  async read(
    legalEntityId: string,
    calendar: InvoicingCalendar,
    closures: readonly Date[],
  ): Promise<BoardFacts> {
    const now = this.clock.now();
    const last = closures.at(-1);
    const first = closures[0];
    const floor = await this.reader.invoicingFloor();
    const orders =
      floor === null || last === undefined || floor.getTime() >= last.getTime()
        ? []
        : await this.board.ordersBetween(floor, last);
    const follows = await this.reader.billingFollowsOf(
      unique(orders.map((r) => r.order.companyId)),
    );
    const payerOrders = ordersByPayer(
      orders.map((row) => row.order),
      follows,
    );
    const facts = await readMonthlyFacts(
      {
        reader: this.reader,
        buyers: this.buyers,
        mandates: this.mandates,
        means: this.means,
        requirements: this.requirements,
      },
      payerOrders,
      now,
      legalEntityId,
    );
    const sellers = await this.issuers.activeIssuers();
    const ids = orders.map((row) => row.order.orderId);
    return {
      calendar,
      orders,
      follows,
      progress: await this.board.progress(),
      outcomes: first === undefined ? [] : await this.board.outcomesSince(legalEntityId, first),
      unpointed: await this.pointage.unpointedAmong(ids),
      pendingProposals: await this.proposals.pendingAmong(ids),
      openStops: await this.openStopsOf(floor, last),
      contextAt: (closesAt) => ({
        legalEntityId,
        ...monthlyContextOf(
          facts,
          follows,
          (payerId) => calendar.payerPeriodOf(payerId, closesAt).startsAt,
        ),
      }),
      payerBlockers: (payerId) => payerIssuanceBlockers(sellers, facts.buyers.get(payerId) ?? null),
      now,
    };
  }

  private async openStopsOf(
    floor: Date | null,
    last: Date | undefined,
  ): Promise<ReadonlySet<string>> {
    if (floor === null || last === undefined) {
      return new Set();
    }
    const until = parisDay(
      new Date(Math.max(last.getTime(), this.clock.now().getTime()) + ONE_DAY_MS),
    );
    return new Set(await this.openStops.orderIdsServedBetween(parisDay(floor), until));
  }
}
