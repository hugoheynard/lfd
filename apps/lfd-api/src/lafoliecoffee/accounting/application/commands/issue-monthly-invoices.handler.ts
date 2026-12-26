import { Logger } from "@nestjs/common";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PendingProposalsReader } from "../../adjustments/domain/ports/pending-proposals.reader.js";
import { PointageReader } from "../../adjustments/domain/ports/pointage.reader.js";
import { InvoiceSignalledEvent } from "../../domain/events/invoice-autopilot.events.js";
import {
  InvoicingFloorMissingError,
  InvoicingNotYetOpenError,
  NotABillingClosureError,
  PeriodNotYetInvoiceableError,
} from "../../domain/errors/monthly-invoice-errors.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { CardGroupedClosureInvoicing } from "../../domain/ports/card-grouped-closure-invoicing.js";
import { CollectionMandatesReader } from "../../domain/ports/collection-mandates.reader.js";
import { CancelledOrdersReader } from "../../domain/ports/cancelled-orders.reader.js";
import { CreditorReader } from "../../domain/ports/creditor.reader.js";
import { InvoiceIssuersReader } from "../../domain/ports/invoice-issuers.reader.js";
import {
  MonthlyInvoiceOutcomes,
  type MonthlyInvoiceOutcomeKey,
} from "../../domain/ports/monthly-invoice-outcomes.js";
import { MonthlyInvoicingReader } from "../../domain/ports/monthly-invoicing.reader.js";
import { OrderBudgetCommitmentsReader } from "../../domain/ports/order-budget-commitments.reader.js";
import { OrderExternalNumbersReader } from "../../domain/ports/order-external-numbers.reader.js";
import { OrderRowsLock } from "../../domain/ports/order-rows-lock.js";
import { PeriodQuoteOrdersReader } from "../../domain/ports/period-quote-orders.reader.js";
import { PayerCommitmentRequirementsReader } from "../../domain/ports/payer-commitment-requirements.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { PayersCollectionMeansReader } from "../../domain/ports/payers-collection-means.reader.js";
import { StatementBuyerReader } from "../../domain/ports/statement-buyer.reader.js";
import type { BillingCycle } from "../../domain/services/billing-cycle.js";
import type { MonthlyInvoiceReport } from "../../domain/services/monthly-invoice-report.js";
import {
  withPendingProposals,
  withPointage,
} from "../../domain/services/invoice-group-under-lock.js";
import type { InvoicingCalendar } from "../../domain/services/invoicing-calendar.js";
import {
  invoicingMomentOf,
  parsePeriodClosure,
  periodLabelOf,
} from "../../domain/services/invoicing-closures.js";
import {
  ordersByPayer,
  planMonthlyInvoices,
  type PayerInvoicePlan,
} from "../../domain/services/monthly-invoicing.js";
import {
  invoicesLeavingAt,
  withNeutralSeparations,
} from "../../domain/services/separate-invoices.js";
import {
  splitForPeriodQuotes,
  type PeriodQuoteSplit,
} from "../../domain/services/period-quote-split.js";
import {
  requestOf,
  outcomeKey,
  payerPeriodLabelOf,
  report,
  separateOrderIdField,
  separateOrderIdsOf,
  type Issuance,
  type PayerIssue,
} from "../monthly-invoice-issuance.js";
import { closureIssuance, readIssuingParties } from "../closure-issuance.js";
import { readInvoicingCalendar } from "../invoicing-calendar-support.js";
import { liveGroupUnderLock } from "../live-invoice-group.js";
import { unique } from "../unique-ids.js";
import { InHousePayersReader } from "../../../account/domain/ports/in-house-payers.reader.js";
import { InvoiceNoticeHolding } from "../services/invoice-notice-holding.js";
import { InvoicePayLinkOpener } from "../services/invoice-pay-link-opener.js";
import { OrderInvoiceRequests } from "../services/order-invoice-requests.js";
import { PeriodQuoteShelver } from "../services/period-quote-shelver.js";
import { IssueMonthlyInvoicesCommand } from "./issue-monthly-invoices.command.js";

/**
 * **La facture de la période** (plan `facture-emise.md` ; par clôture depuis
 * R3, par payeur depuis M2, `plan-rythme-de-facturation.md` §16.3).
 *
 * La clôture demandée est une clôture du CALENDRIER de l'entité
 * (`InvoicingCalendar` : celle d'au moins un payeur, ou du mensuel) ; un
 * instant qui n'en est pas une est refusé. Les bons lus vont du plancher à la
 * clôture, pour TOUS les payeurs — la lecture SQL ne connaît pas les modes ;
 * le tri se fait ensuite en mémoire : seul un payeur (`billedPayerOf`, sites
 * compris) dont la suite clôt à cet instant est facturé. Les bons des autres
 * attendent leur clôture. Un bon passé entre 23h55 et minuit la veille d'une
 * clôture déjà facturée est rattrapé par la suivante de son payeur.
 *
 * Pour chaque payeur légal qui clôt ici et a des bons passés au compte
 * avant la clôture et pas encore facturés : UNE facture 380 **par mandat
 * effectif** de ses bons (E4b, option b — une seule s'il n'en a qu'un, ou
 * aucun), calculée par
 * `simulateInvoiceDossier` puis `invoiceFromDossier`, numérotée et écrite
 * par `OrderInvoiceRequests` — **une transaction courte par payeur**, pour ne pas
 * tenir le compteur pendant toute la période des autres.
 *
 * - émise la **veille de la clôture** (jour local), échéance = la date de
 *   prélèvement du lot qui la prendra (`invoiceDueDay`) — sauf au virement :
 *   le jour d'émission plus le réglage de l'entité (`transferDueDay`, V6) ;
 * - moyen figé (BG-16) : le virement si SA période l'est (K10), la carte (48)
 *   si elle est à la carte par lien — son lien de paiement s'ouvre alors dans
 *   la transaction de la facture ; sinon le mandat effectif, aucun pour la
 *   facture des bons sans mandat ;
 * - un refus (manque nommé, numérotation, base) : la facture n'est pas
 *   émise, le payeur est **signalé** — rangé dans `invoice_monthly_outcome`,
 *   journalisé (`invoice.signalled`, dans la transaction de l'issue) — et les
 *   autres continuent. Rien n'est avalé ;
 * - un bon non facturable est signalé et laissé hors de la facture ;
 * - un payeur public qui donne son numéro sur le devis (`on_period_quote`,
 *   plan `plan-clients-publics-chorus.md`, § 6 sexies) : ses groupes sans
 *   numéro sont RANGÉS dans un devis de période (`PeriodQuoteShelver`), pas
 *   facturés — aucune issue, le rapport les compte (`quoted`) ;
 * - un bon tenu d'être pointé et qui ne l'est pas retient la facture de son
 *   groupe (`order_not_pointed`), avant tout devis, relu sous le verrou
 *   (`le-pointage-et-les-rattrapages.md`) ; de même un bon qu'un
 *   rattrapage d'argent proposé attend de valider (`adjustment_pending`, § 29) ;
 * - une commande facturée à part fait sa propre facture, avec ses compléments ;
 *   à une clôture déjà passée, elle attend la suivante, sauf si son refus y est
 *   rangé (`invoicesLeavingAt`) ;
 * - un payeur maison (un de nos restaurants) n'est ni facturé ni signalé, et
 *   le tableau du pointage ne le range pas non plus ;
 * - interrupteur de l'émission automatique coupé : l'e-mail de la facture est
 *   retenu dans sa transaction (`InvoiceNoticeHolding`), jusqu'à « Envoyer
 *   aux clients » ;
 * - puis les factures regroupées des payeurs qui paient par carte
 *   (`CardGroupedClosureInvoicing`), à part ; le rapport ne les compte pas.
 *
 * ⚠️ L'échéance est celle du calendrier AU JOUR de l'émission : un lot
 * préparé tard (D4) prélève après elle ; la facture ne se réécrit pas.
 */
@CommandHandler(IssueMonthlyInvoicesCommand)
export class IssueMonthlyInvoicesHandler implements ICommandHandler<
  IssueMonthlyInvoicesCommand,
  MonthlyInvoiceReport
> {
  private readonly logger = new Logger(IssueMonthlyInvoicesHandler.name);

  constructor(
    private readonly reader: MonthlyInvoicingReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly creditors: CreditorReader,
    private readonly issuers: InvoiceIssuersReader,
    private readonly buyers: StatementBuyerReader,
    private readonly mandates: CollectionMandatesReader,
    private readonly means: PayersCollectionMeansReader,
    private readonly requests: OrderInvoiceRequests,
    private readonly outcomes: MonthlyInvoiceOutcomes,
    private readonly rows: OrderRowsLock,
    private readonly cancelled: CancelledOrdersReader,
    private readonly commitments: OrderBudgetCommitmentsReader,
    private readonly contents: PeriodQuoteOrdersReader,
    private readonly externalNumbers: OrderExternalNumbersReader,
    private readonly requirements: PayerCommitmentRequirementsReader,
    private readonly quotes: PeriodQuoteShelver,
    private readonly notices: InvoiceNoticeHolding,
    private readonly pointage: PointageReader,
    private readonly proposals: PendingProposalsReader,
    private readonly ids: IdGenerator,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly inHouse: InHousePayersReader,
    private readonly cardGrouped: CardGroupedClosureInvoicing,
    private readonly payLinks: InvoicePayLinkOpener,
  ) {}

  async execute(command: IssueMonthlyInvoicesCommand): Promise<MonthlyInvoiceReport> {
    const at = this.clock.now();
    const closesAt = parsePeriodClosure(command.periodClosesAt);
    const calendar = await readInvoicingCalendar(
      { modeDates: this.modeDates, payerModes: this.payerModes },
      command.legalEntityId,
    );
    if (!calendar.isClosure(closesAt)) {
      throw new NotABillingClosureError(closesAt);
    }
    const period = calendar.periodOf(closesAt);
    const opensAt = invoicingMomentOf(closesAt);
    if (at.getTime() < opensAt.getTime()) {
      throw new PeriodNotYetInvoiceableError(periodLabelOf(period), opensAt);
    }
    const { plan, invoiced, issuance } = await this.prepare(
      command.legalEntityId,
      { period, calendar },
      at,
    );
    const issues: PayerIssue[] = [];
    for (const group of plan.toQuote) {
      issues.push(await this.quoteFor(group, issuance));
    }
    for (const invoice of plan.toIssue) {
      issues.push(await this.issueFor(invoice, issuance));
    }
    // Les factures regroupées des paiements par carte, à part : jamais mêlées
    // aux bons au compte (`plan-facture-carte-regroupee.md`, § 3.4).
    const cardGrouped = await this.cardGrouped.issueAt(
      { id: command.legalEntityId, name: issuance.creditor.name },
      calendar,
      closesAt,
      at,
    );
    const separateIds = separateOrderIdsOf(issues);
    const separateOrders =
      separateIds.length === 0 ? new Map() : await this.reader.separateOrdersOf(separateIds);
    return report(issuance, issues, invoiced.size, plan.toIssue, cardGrouped, separateOrders);
  }

  /** Tout ce qu'on lit avant la première facture — une fois pour tous les payeurs. */
  private async prepare(
    legalEntityId: string,
    { period, calendar }: { readonly period: BillingCycle; readonly calendar: InvoicingCalendar },
    at: Date,
  ): Promise<{
    readonly plan: PeriodQuoteSplit;
    readonly invoiced: ReadonlySet<string>;
    readonly issuance: Issuance;
  }> {
    const { creditors, issuers, reader, buyers, mandates, means, requirements } = this;
    const parties = await readIssuingParties({ creditors, issuers }, legalEntityId);
    const { closesAt } = period;
    const periodLabel = periodLabelOf(period);
    const floor = await this.openFloor(periodLabel, closesAt);
    const read = await this.reader.uninvoicedOrders(floor, closesAt);
    const readIds = read.map((order) => order.orderId);
    const orders = withPendingProposals(
      withPointage(read, await this.pointage.unpointedAmong(readIds)),
      await this.proposals.pendingAmong(readIds),
    );
    const follows = await this.reader.billingFollowsOf(unique(orders.map((o) => o.companyId)));
    const invoiced = await this.reader.invoicedGroups(legalEntityId, closesAt);
    const standing = await this.reader.closureStanding(legalEntityId, closesAt);
    const byPayer = ordersByPayer(orders, follows);
    const inHouse = await this.inHouse.inHouseAmong(byPayer.map((payer) => payer.payerId));
    // Seuls les payeurs qui closent ici : les bons des autres attendent leur
    // clôture. Nos restaurants ne se facturent jamais, même pour une commande
    // passée avant leur marquage (Hugo, 2026-12-15).
    const payers = byPayer.filter(
      (payer) => calendar.closesFor(payer.payerId, closesAt) && !inHouse.has(payer.payerId),
    );
    const issuance = await closureIssuance(
      { reader, buyers, mandates, means, requirements },
      parties,
      {
        legalEntityId,
        period,
        periodLabel,
        closures: calendar,
        payerPeriodOf: (payerId) => calendar.payerPeriodOf(payerId, closesAt),
        at,
      },
      payers,
      follows,
    );
    const { context } = issuance;
    const { invoices } = planMonthlyInvoices(
      withNeutralSeparations(payers, context.commitmentRequirements),
      { legalEntityId, ...context },
      invoiced,
    );
    // Après le plan : les groupes n'existent qu'une fois faits (v5 B4).
    const plan = splitForPeriodQuotes(
      invoicesLeavingAt(invoices, standing),
      context.commitmentRequirements,
    );
    return { plan, invoiced, issuance };
  }

  private async openFloor(periodLabel: string, closesAt: Date): Promise<Date> {
    const floor = await this.reader.invoicingFloor();
    if (floor === null) {
      throw new InvoicingFloorMissingError();
    }
    if (floor.getTime() >= closesAt.getTime()) {
      throw new InvoicingNotYetOpenError(periodLabel, floor);
    }
    return floor;
  }

  /**
   * Une facture (payeur × mandat) : elle et son issue ensemble, ou son refus
   * rangé.
   *
   * Dans la transaction et AVANT le numéro, le groupe est relu sous le
   * verrou de TOUS ses bons (`liveGroupUnderLock`) : une annulation qui
   * attend ce verrou relira une commande facturée.
   */
  private async issueFor(planned: PayerInvoicePlan, issuance: Issuance): Promise<PayerIssue> {
    const { payerId } = planned;
    let key = outcomeKey(planned, issuance);
    try {
      return await this.uow.run(async () => {
        const { rows, cancelled, commitments, contents, externalNumbers } = this;
        const { pointage, proposals } = this;
        const payer = await liveGroupUnderLock(
          { rows, cancelled, commitments, contents, externalNumbers, pointage, proposals },
          planned,
          issuance.context.commitmentRequirements,
        );
        if (payer === null) {
          return { kind: "void", payerCompanyId: payerId };
        }
        key = outcomeKey(payer, issuance);
        if (payer.billable.length === 0) {
          const message = `Aucun bon facturable sur la période ${payerPeriodLabelOf(payerId, issuance)} : ${key.unbillableOrders.join(", ")} (bon incohérent ou sans taux de TVA) — le signaler à l'équipe technique.`;
          return this.signal(key, message);
        }
        const invoice = await this.requests.invoice(
          await requestOf(payer, issuance, this.ids.next(), this.requests),
          "account",
        );
        // Une facture à la carte par lien : son lien s'ouvre dans la même
        // transaction (S10). Une clôture rejouée ne la réémet pas
        // (`alreadyInvoiced`), donc n'en ouvre pas de second.
        await this.payLinks.openFor(invoice);
        await this.outcomes.recordIssued(key, invoice.id);
        await this.notices.holdIfManual(key, invoice.id);
        return {
          kind: "issued",
          payerCompanyId: payerId,
          number: invoice.number,
          issuedOn: issuance.issuedOn,
          ...separateOrderIdField(key),
        };
      });
    } catch (error) {
      this.warn(payerId, error);
      return this.signal(key, messageOf(error));
    }
  }

  /**
   * Le groupe rangé dans un devis de période (P2 bis) ; son refus est signalé
   * comme celui d'une facture, et les autres payeurs continuent.
   */
  private async quoteFor(planned: PayerInvoicePlan, issuance: Issuance): Promise<PayerIssue> {
    try {
      return await this.quotes.shelve(planned, issuance);
    } catch (error) {
      this.warn(planned.payerId, error);
      return this.signal(outcomeKey(planned, issuance), messageOf(error));
    }
  }

  private warn(payerId: string, error: unknown): void {
    this.logger.warn({ message: "monthly_invoice_blocked", payerId, reason: messageOf(error) });
  }

  /**
   * Le payeur signalé : son issue rangée et son fait au journal, ensemble. Le
   * même refus déjà rangé (une émission rejouée) ne se rejournalise pas.
   */
  private async signal(key: MonthlyInvoiceOutcomeKey, message: string): Promise<PayerIssue> {
    await this.uow.run(async () => {
      if (!(await this.outcomes.recordBlocked(key, message))) {
        return;
      }
      await this.events.publishTraced(
        new InvoiceSignalledEvent(
          { id: key.payerCompanyId, name: key.payerName },
          { startsAt: key.periodStartsAt, closesAt: key.periodClosesAt },
          message,
          key.at,
        ),
      );
    });
    return {
      kind: "blocked",
      payerCompanyId: key.payerCompanyId,
      message,
      ...separateOrderIdField(key),
    };
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
