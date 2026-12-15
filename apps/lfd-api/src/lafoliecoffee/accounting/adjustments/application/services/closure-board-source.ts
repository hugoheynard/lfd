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
import { InHousePayersReader } from "../../../../account/domain/ports/in-house-payers.reader.js";
import type { BillingFollow } from "../../../domain/ports/statement-billing.reader.js";
import { billedPayerOf } from "../../../domain/services/billed-payer.js";
import { ClosureBoardReader, type ClosureOrder } from "../../domain/ports/closure-board.reader.js";
import { PendingProposalsReader } from "../../domain/ports/pending-proposals.reader.js";
import { PointageReader } from "../../domain/ports/pointage.reader.js";
import type { BoardFacts } from "../../domain/services/closure-board.js";

/** Un jour de plus que la dernière clôture : les arrêts ouverts du jour comptent. */
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * **Ce que la vue par clôture lit**, une fois pour toute la fenêtre
 * (`le-pointage-et-les-rattrapages.md`) : l'assiette de l'émission sur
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
    private readonly inHouse: InHousePayersReader,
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
    // Trois vagues, chacune lancée d'un coup : ce que rien n'attend, puis les
    // bons (qui attendent le plancher) et leurs rattachements, puis tout ce
    // qui ne lit que les bons. Une lecture coûte surtout son aller-retour.
    const [floor, progress, outcomes, sellers] = await Promise.all([
      this.reader.invoicingFloor(),
      this.board.progress(),
      first === undefined ? Promise.resolve([]) : this.board.outcomesSince(legalEntityId, first),
      this.issuers.activeIssuers(),
    ]);
    const read =
      floor === null || last === undefined || floor.getTime() >= last.getTime()
        ? []
        : await this.board.ordersBetween(floor, last);
    const follows = await this.reader.billingFollowsOf(unique(read.map((r) => r.order.companyId)));
    const orders = await this.withoutInHouse(read, follows);
    const payerOrders = ordersByPayer(
      orders.map((row) => row.order),
      follows,
    );
    const ids = orders.map((row) => row.order.orderId);
    const [facts, unpointed, pendingProposals, openStops] = await Promise.all([
      readMonthlyFacts(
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
      ),
      this.pointage.unpointedAmong(ids),
      this.proposals.pendingAmong(ids),
      this.openStopsOf(floor, last),
    ]);
    return {
      calendar,
      orders,
      follows,
      progress,
      outcomes,
      unpointed,
      pendingProposals,
      openStops,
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

  /** Les bons que l'émission prendrait : ceux de nos restaurants ne se facturent jamais. */
  private async withoutInHouse(
    rows: readonly ClosureOrder[],
    follows: readonly BillingFollow[],
  ): Promise<readonly ClosureOrder[]> {
    const payers = rows.map((row) => billedPayerOf(row.order, follows));
    const inHouse = await this.inHouse.inHouseAmong(unique(payers));
    return rows.filter((_, index) => !inHouse.has(payers[index] ?? ""));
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
