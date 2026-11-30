import { localToInstant, POINTAGE_MAX_CLOSURES, type PointageClosuresView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { BillingModeDatesReader } from "../../../domain/ports/billing-mode-dates.reader.js";
import { PayerBillingModesReader } from "../../../domain/ports/payer-billing-modes.reader.js";
import { readInvoicingCalendar } from "../../../application/invoicing-calendar-support.js";
import { PointageWindowInvalidError } from "../../domain/errors/pointage-errors.js";
import { LiveDrafts } from "../services/live-drafts.js";
import { SUBSTITUTION_DRAFT_GESTURE } from "../services/substitution-draft-document.js";
import { LivePointagesReader } from "../../domain/ports/live-pointages.reader.js";
import { PayerTradeNamesReader } from "../../domain/ports/payer-trade-names.reader.js";
import { PointageHoldReader } from "../../domain/ports/pointage-hold.store.js";
import { closureBoard } from "../../domain/services/closure-board.js";
import { closuresInWindow } from "../../domain/services/closure-window.js";
import { ClosureBoardSource } from "../services/closure-board-source.js";
import { closureViewOf, holdViewOf, payerGroupViewOf } from "./closure-board.view.js";
import { ListPointageClosuresQuery } from "./list-pointage-closures.query.js";

/** Minuit de Paris, le début d'un jour. */
const MIDNIGHT = "00:00";

/**
 * **La page « Clôtures » des rattrapages** (`le-pointage-et-les-rattrapages.md`) : les clôtures de l'entité dans la fenêtre — au
 * calendrier même de l'émission (`InvoicingCalendar`), au plus douze — et,
 * pour chacune, les factures qui partiront ensemble : leurs bons, ce qui
 * reste à pointer, le verdict, les manques du payeur et la date limite d'une
 * facture retenue. Une seule passe de lectures pour toute la fenêtre.
 *
 * Elle n'écrit rien, et n'émet rien.
 *
 * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
 * @throws {PointageWindowInvalidError} un jour de la fenêtre ne se lit pas.
 */
@QueryHandler(ListPointageClosuresQuery)
export class ListPointageClosuresHandler implements IQueryHandler<
  ListPointageClosuresQuery,
  PointageClosuresView
> {
  constructor(
    private readonly source: ClosureBoardSource,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly holds: PointageHoldReader,
    private readonly tradeNames: PayerTradeNamesReader,
    private readonly pointages: LivePointagesReader,
    private readonly drafts: LiveDrafts,
  ) {}

  async execute(query: ListPointageClosuresQuery): Promise<PointageClosuresView> {
    await this.source.assertEntity(query.legalEntityId);
    const calendar = await readInvoicingCalendar(
      { modeDates: this.modeDates, payerModes: this.payerModes },
      query.legalEntityId,
    );
    const window = closuresInWindow(
      calendar,
      midnightOf(query.from),
      midnightOf(query.to),
      POINTAGE_MAX_CLOSURES,
    );
    const facts = await this.source.read(query.legalEntityId, calendar, window.closures);
    const boards = closureBoard(facts, window.closures);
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
    // noms des sous-comptes, les pointages, les brouillons vivants.
    const [hold, tradeNames, siteNames, live, drafted] = await Promise.all([
      this.holds.read(),
      this.tradeNames.tradeNamesOf(payerIds),
      this.tradeNames.namesOf(siteIds),
      this.pointages.liveOf(orderIds),
      this.drafts.ordersAmong(orderIds, SUBSTITUTION_DRAFT_GESTURE),
    ]);
    const byOrder = new Map(live.map((pointage) => [pointage.orderId, pointage]));
    return {
      entityId: query.legalEntityId,
      hold: holdViewOf(hold),
      closures: boards.map((closure) => ({
        ...closureViewOf(closure),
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

function midnightOf(day: string): Date {
  const instant = localToInstant(day, MIDNIGHT);
  if (instant === null) {
    throw new PointageWindowInvalidError(day);
  }
  return instant;
}
