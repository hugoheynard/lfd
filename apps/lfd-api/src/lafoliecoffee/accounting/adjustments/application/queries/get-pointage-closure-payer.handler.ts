import type { PointageClosurePayerView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { WorkTracer } from "../../../../../platform/observability/work-tracer.js";

import { NotABillingClosureError } from "../../../domain/errors/monthly-invoice-errors.js";
import { BillingModeDatesReader } from "../../../domain/ports/billing-mode-dates.reader.js";
import { PayerBillingModesReader } from "../../../domain/ports/payer-billing-modes.reader.js";
import {
  invoicingMomentOf,
  parsePeriodClosure,
} from "../../../domain/services/invoicing-closures.js";
import { readInvoicingCalendar } from "../../../application/invoicing-calendar-support.js";
import { LiveDrafts } from "../services/live-drafts.js";
import { LivePointagesReader } from "../../domain/ports/live-pointages.reader.js";
import { PointageHoldReader } from "../../domain/ports/pointage-hold.store.js";
import { closureBoard } from "../../domain/services/closure-board.js";
import { ClosureBoardSource } from "../services/closure-board-source.js";
import { BOARD_COMPUTE, BOARD_READ } from "../services/closure-board-spans.js";
import { closureFrameOf, holdViewOf, payerGroupViewOf } from "./closure-board.view.js";
import { GetPointageClosurePayerQuery } from "./get-pointage-closure-payer.query.js";

/**
 * **Un payeur dans sa clôture** — la page de travail du pointage
 * (`le-pointage-et-les-rattrapages.md`, corrigé par le § 28, B2) : ses
 * factures à cette clôture, rangées comme l'émission les rangerait, avec
 * chaque bon, son pointage vivant et ses écarts de v1. Une clôture passée
 * retenue montre les bons qu'aucune facture n'a encore pris.
 *
 * La même lecture que la liste, sur la seule clôture demandée : jamais le
 * dossier de facturation, qui ne voit ni une clôture retenue, ni au-delà de
 * la période en cours. Elle n'écrit rien.
 *
 * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
 * @throws {NotABillingClosureError} l'instant n'est pas une clôture de l'entité.
 */
@QueryHandler(GetPointageClosurePayerQuery)
export class GetPointageClosurePayerHandler implements IQueryHandler<
  GetPointageClosurePayerQuery,
  PointageClosurePayerView
> {
  constructor(
    private readonly source: ClosureBoardSource,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly holds: PointageHoldReader,
    private readonly pointages: LivePointagesReader,
    private readonly drafts: LiveDrafts,
    private readonly tracer: WorkTracer,
  ) {}

  async execute(query: GetPointageClosurePayerQuery): Promise<PointageClosurePayerView> {
    const closesAt = parsePeriodClosure(query.closesAt);
    const [, calendar] = await Promise.all([
      this.source.assertEntity(query.legalEntityId),
      readInvoicingCalendar(
        { modeDates: this.modeDates, payerModes: this.payerModes },
        query.legalEntityId,
      ),
    ]);
    if (!calendar.isClosure(closesAt)) {
      throw new NotABillingClosureError(closesAt);
    }
    const facts = await this.tracer.trace(BOARD_READ.op, BOARD_READ.name, () =>
      this.source.read(query.legalEntityId, calendar, [closesAt]),
    );
    const [closure] = this.tracer.trace(BOARD_COMPUTE.op, BOARD_COMPUTE.name, () =>
      closureBoard(facts, [closesAt]),
    );
    const groups = (closure?.groups ?? []).filter(
      (group) => group.payerId === query.payerCompanyId,
    );
    const ids = groups.flatMap((group) => group.orders.map((row) => row.order.orderId));
    const [live, drafted, hold] = await Promise.all([
      this.pointages.liveOf(ids),
      this.drafts.gesturesAmong(ids),
      this.holds.read(),
    ]);
    const byOrder = new Map(live.map((pointage) => [pointage.orderId, pointage]));
    return {
      entityId: query.legalEntityId,
      ...(closure === undefined ? frameOf(closesAt, facts.now) : closureFrameOf(closure)),
      payerCompanyId: query.payerCompanyId,
      hold: holdViewOf(hold),
      groups: groups.map((group) => payerGroupViewOf(group, byOrder, drafted)),
    };
  }
}

/** Le cadre d'une clôture, quand la vue n'en rend pas (`closureBoard` en rend une par demandée). */
function frameOf(
  closesAt: Date,
  now: Date,
): Pick<PointageClosurePayerView, "closesAt" | "issuesAt" | "passed"> {
  const issuesAt = invoicingMomentOf(closesAt);
  return {
    closesAt: closesAt.toISOString(),
    issuesAt: issuesAt.toISOString(),
    passed: issuesAt.getTime() <= now.getTime(),
  };
}
