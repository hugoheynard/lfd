import { Logger } from "@nestjs/common";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  InvoiceAutopilotRanEvent,
  type InvoiceAutopilotIssue,
} from "../../domain/events/invoice-autopilot.events.js";
import { InvoicingNotYetOpenError } from "../../domain/errors/monthly-invoice-errors.js";
import { AutomaticMonthlyInvoicer } from "../../domain/ports/automatic-monthly-invoicer.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { InvoiceAutopilotSwitch } from "../../domain/ports/invoice-autopilot-switch.js";
import { InvoiceAutopilotRuns } from "../../domain/ports/invoice-autopilot-runs.js";
import { InvoiceIssuersReader } from "../../domain/ports/invoice-issuers.reader.js";
import { InvoicingFloorReader } from "../../domain/ports/invoicing-floor.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import type { BillingCycle } from "../../domain/services/billing-cycle.js";
import type { MonthlyInvoiceReport } from "../../domain/services/monthly-invoice-report.js";
import {
  RunInvoiceAutopilotCommand,
  type InvoiceAutopilotReport,
  type InvoiceAutopilotRunReport,
} from "./run-invoice-autopilot.command.js";
import { readInvoicingCalendar } from "../invoicing-calendar-support.js";

/** L'entité émettrice telle que le passage la nomme au journal. */
interface Issuer {
  readonly legalEntityId: string;
  readonly name: string;
}

/**
 * **Le passage automatique de la facture par période** (lot E4 ; par clôture
 * depuis R3, `plan-rythme-de-facturation.md` §9 et §10).
 *
 * Pour chaque entité émettrice en service : les clôtures de SON calendrier
 * (M2 : celles d'au moins un payeur, ou du mensuel — `InvoicingCalendar`) dont
 * la veille à 23h55 est passée et qui n'ont jamais été tentées — la dernière,
 * et toutes celles manquées depuis la dernière tentée (ou depuis le
 * plancher), de la plus ancienne à la plus récente. Pour chacune, UNE
 * tentative — la même commande que le bouton, sous l'acteur système. Son
 * issue est rangée (`invoice_autopilot_run`) et journalisée
 * (`invoice.autopilot_ran`) dans la même transaction, comme le prélèvement.
 *
 * Gardé par l'interrupteur `InvoiceAutopilotSwitch`, coupé par défaut : la
 * facture est un geste du staff (décidé par Hugo le 2026-12-01). Coupé, le
 * passage ne tente rien et ne range aucune trace. Le passage se tait
 * sur une clôture déjà tentée, et ne retente jamais : le bouton reste ouvert
 * pour reprendre les payeurs signalés.
 */
@CommandHandler(RunInvoiceAutopilotCommand)
export class RunInvoiceAutopilotHandler implements ICommandHandler<
  RunInvoiceAutopilotCommand,
  InvoiceAutopilotReport
> {
  private readonly logger = new Logger(RunInvoiceAutopilotHandler.name);

  constructor(
    private readonly issuers: InvoiceIssuersReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly floors: InvoicingFloorReader,
    private readonly runs: InvoiceAutopilotRuns,
    private readonly invoicer: AutomaticMonthlyInvoicer,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly autopilot: InvoiceAutopilotSwitch,
  ) {}

  async execute(): Promise<InvoiceAutopilotReport> {
    if (!this.autopilot.enabled()) {
      return { runs: [] };
    }
    const now = this.clock.now();
    const floor = await this.floors.floor();
    const reports: InvoiceAutopilotRunReport[] = [];
    for (const issuer of await this.issuers.activeIssuers()) {
      for (const period of await this.periodsOf(issuer.legalEntityId, now, floor)) {
        const report = await this.tryClosure(issuer, period, now);
        if (report !== null) {
          reports.push(report);
        }
      }
    }
    return { runs: reports };
  }

  /**
   * Les clôtures à tenter, chacune avec la période qu'en dit le journal (la
   * plus longue qui s'y clôt) : depuis la dernière tentée, ou le plancher, le
   * plus tard des deux.
   */
  private async periodsOf(
    legalEntityId: string,
    now: Date,
    floor: Date | null,
  ): Promise<readonly BillingCycle[]> {
    const calendar = await readInvoicingCalendar(
      { modeDates: this.modeDates, payerModes: this.payerModes },
      legalEntityId,
    );
    const last = await this.runs.lastAttempted(legalEntityId);
    return calendar
      .closuresToAttempt(now, latest(last, floor))
      .map((closesAt) => calendar.periodOf(closesAt));
  }

  /** Une clôture : tentée une fois, son issue rangée et journalisée ensemble. */
  private async tryClosure(
    { legalEntityId, name }: Issuer,
    period: BillingCycle,
    now: Date,
  ): Promise<InvoiceAutopilotRunReport | null> {
    const { closesAt } = period;
    if (await this.runs.attempted(legalEntityId, closesAt)) {
      return null;
    }
    // La trace d'abord : c'est l'insertion qui décide qui tente.
    if (!(await this.runs.claim(legalEntityId, closesAt, now))) {
      return null;
    }
    const issue = await this.attempt(legalEntityId, closesAt);
    await this.uow.run(async () => {
      await this.runs.settle(legalEntityId, closesAt, issue.outcome, issue.message);
      await this.events.publishTraced(
        new InvoiceAutopilotRanEvent({ id: legalEntityId, name }, period, issue, now),
      );
    });
    return { legalEntityId, periodClosesAt: closesAt.toISOString(), outcome: issue.outcome };
  }

  private async attempt(legalEntityId: string, closesAt: Date): Promise<InvoiceAutopilotIssue> {
    try {
      return issueOf(await this.invoicer.issue(legalEntityId, closesAt));
    } catch (error) {
      if (error instanceof InvoicingNotYetOpenError) {
        return { ...NOTHING_DONE, outcome: "not_yet_open", message: error.message };
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error({ message: "invoice_autopilot_failed", legalEntityId, error: message });
      return { ...NOTHING_DONE, outcome: "failed", message };
    }
  }
}

/** Un passage qui n'a rien émis ni signalé : le refus est venu avant le premier payeur. */
const NOTHING_DONE = { issuedCount: 0, signalledCount: 0 } as const;

/** Le plus tard de deux instants, l'un ou l'autre pouvant manquer. */
function latest(left: Date | null, right: Date | null): Date | null {
  if (left === null || right === null) {
    return left ?? right;
  }
  return left.getTime() >= right.getTime() ? left : right;
}

/**
 * Le rapport d'un passage réussi, dit en une issue, deux nombres et une phrase.
 *
 * Les devis de période rangés (P2 bis) n'ont pas d'issue à eux — le CHECK de
 * `invoice_autopilot_run` et les issues « passées » restent : une clôture qui
 * ne range que des devis est `nothing_to_invoice`, et la phrase les compte
 * (plan `plan-clients-publics-chorus.md`, § 6 sexies, v5 S3).
 */
function issueOf(report: MonthlyInvoiceReport): InvoiceAutopilotIssue {
  const counts = { issuedCount: report.issued.length, signalledCount: report.blocked.length };
  const signaled =
    report.blocked.length === 0 ? null : `${String(report.blocked.length)} payeur(s) signalé(s)`;
  const quoted = report.quoted === 0 ? null : `${String(report.quoted)} devis de période rangé(s)`;
  if (report.issued.length > 0) {
    return { ...counts, outcome: "issued", message: joined(signaled, quoted) };
  }
  return {
    ...counts,
    outcome: "nothing_to_invoice",
    message:
      joined(signaled, quoted === null ? null : `Aucun bon à facturer ; ${quoted}`) ??
      "Aucun bon à facturer pour cette période.",
  };
}

/** Les phrases présentes, séparées d'un point-virgule ; `null` s'il n'y en a aucune. */
function joined(...parts: readonly (string | null)[]): string | null {
  const present = parts.filter((part): part is string => part !== null);
  return present.length === 0 ? null : present.join(" ; ");
}
