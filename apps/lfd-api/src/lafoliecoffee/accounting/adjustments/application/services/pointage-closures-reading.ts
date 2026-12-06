import { localToInstant } from "@lfd/contracts";
import {
  type PointageClosuresView,
  type PointageOfferedOrderView,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { WorkTracer } from "../../../../../platform/observability/work-tracer.js";

import { BillingModeDatesReader } from "../../../domain/ports/billing-mode-dates.reader.js";
import { PayerBillingModesReader } from "../../../domain/ports/payer-billing-modes.reader.js";
import { readInvoicingCalendar } from "../../../application/invoicing-calendar-support.js";
import { PointageWindowInvalidError } from "../../domain/errors/pointage-errors.js";
import { LivePointagesReader } from "../../domain/ports/live-pointages.reader.js";
import { PayerTradeNamesReader } from "../../domain/ports/payer-trade-names.reader.js";
import { PointageHoldReader } from "../../domain/ports/pointage-hold.store.js";
import { closureBoard } from "../../domain/services/closure-board.js";
import { closuresInWindow } from "../../domain/services/closure-window.js";
import { closureViewOf, holdViewOf, payerGroupViewOf } from "../queries/closure-board.view.js";
import { ClosureBoardSource } from "./closure-board-source.js";
import { LiveDrafts } from "./live-drafts.js";
import { OfferedAtClosures } from "./offered-at-closures.js";
import { BOARD_COMPUTE, BOARD_READ } from "./closure-board-spans.js";

/** Minuit de Paris, le début d'un jour. */
const MIDNIGHT = "00:00";

/**
 * **La lecture des clôtures d'une fenêtre** (`le-pointage-et-les-rattrapages.md`),
 * partagée par la vue par clôture et la vue par jour : les clôtures de
 * l'entité dans `[from, to[` — au calendrier même de l'émission
 * (`InvoicingCalendar`), au plus `max` — et, pour chacune, ses factures, leurs
 * bons et leur pointage vivant. Une seule passe de lectures pour toute la
 * fenêtre, jamais une par jour, par payeur ni par clôture. Elle n'écrit rien.
 */
@Injectable()
export class PointageClosuresReading {
  constructor(
    private readonly source: ClosureBoardSource,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly holds: PointageHoldReader,
    private readonly tradeNames: PayerTradeNamesReader,
    private readonly pointages: LivePointagesReader,
    private readonly drafts: LiveDrafts,
    private readonly offered: OfferedAtClosures,
    private readonly tracer: WorkTracer,
  ) {}

  /**
   * @param from `AAAA-MM-JJ` (Paris), compris.
   * @param to `AAAA-MM-JJ` (Paris), exclu.
   * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
   * @throws {PointageWindowInvalidError} un jour de la fenêtre ne se lit pas.
   */
  async read(
    legalEntityId: string,
    from: string,
    to: string,
    max: number,
  ): Promise<PointageClosuresView> {
    const [, calendar] = await Promise.all([
      this.source.assertEntity(legalEntityId),
      readInvoicingCalendar(
        { modeDates: this.modeDates, payerModes: this.payerModes },
        legalEntityId,
      ),
    ]);
    const window = closuresInWindow(calendar, midnightOf(from), midnightOf(to), max);
    const facts = await this.tracer.trace(BOARD_READ.op, BOARD_READ.name, () =>
      this.source.read(legalEntityId, calendar, window.closures),
    );
    const boards = this.tracer.trace(BOARD_COMPUTE.op, BOARD_COMPUTE.name, () =>
      closureBoard(facts, window.closures),
    );
    const groups = boards.flatMap((closure) => closure.groups);
    const payerIds = [...new Set(groups.map((group) => group.payerId))];
    const orderIds = groups.flatMap((group) => group.orders.map((row) => row.order.orderId));
    // Les sous-comptes : les sociétés qui ont commandé sans être le payeur.
    const siteIds = [
      ...new Set(
        groups.flatMap((group) =>
          group.orders
            .map((row) => row.order.companyId)
            .filter((companyId) => companyId !== group.payerId),
        ),
      ),
    ];
    // Cinq lectures pour toute la fenêtre : le réglage, les enseignes, les
    // noms des sous-comptes, les pointages,
    // les brouillons vivants de tous les gestes ; puis les offertes, à côté
    // de l'assiette (§ 2.6 du plan des offertes).
    const [hold, tradeNames, siteNames, live, drafted, offered] = await Promise.all([
      this.holds.read(),
      this.tradeNames.tradeNamesOf(payerIds),
      this.tradeNames.namesOf(siteIds),
      this.pointages.liveOf(orderIds),
      this.drafts.gesturesAmong(orderIds),
      this.offered.read(calendar, window.closures),
    ]);
    const byOrder = new Map(live.map((pointage) => [pointage.orderId, pointage]));
    return {
      entityId: legalEntityId,
      hold: holdViewOf(hold),
      closures: boards.map((closure) => ({
        ...closureViewOf(closure),
        ...offeredOf(offered, closure.closesAt),
        groups: closure.groups.map((group) => {
          const view = payerGroupViewOf(group, byOrder, drafted);
          return {
            ...view,
            payerTradeName: tradeNames.get(group.payerId) ?? null,
            orders: view.orders.map((order) => ({
              ...order,
              site:
                order.companyId === group.payerId ? null : (siteNames.get(order.companyId) ?? null),
            })),
          };
        }),
      })),
      truncated: window.truncated,
    };
  }
}

/** Les offertes d'une clôture, absentes quand elle n'en a pas : le champ est facultatif. */
function offeredOf(
  offered: ReadonlyMap<string, readonly PointageOfferedOrderView[]>,
  closesAt: Date,
): { readonly offered?: readonly PointageOfferedOrderView[] } {
  const orders = offered.get(closesAt.toISOString());
  return orders === undefined ? {} : { offered: orders };
}

function midnightOf(day: string): Date {
  const instant = localToInstant(day, MIDNIGHT);
  if (instant === null) {
    throw new PointageWindowInvalidError(day);
  }
  return instant;
}
