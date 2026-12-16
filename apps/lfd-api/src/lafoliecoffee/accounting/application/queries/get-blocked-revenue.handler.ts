import type { BlockedRevenueView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ClosureBoardSource } from "../../adjustments/application/services/closure-board-source.js";
import {
  closureBoard,
  type BoardClosure,
} from "../../adjustments/domain/services/closure-board.js";
import { closuresInWindow } from "../../adjustments/domain/services/closure-window.js";
import { CollectionAssemblyReaders } from "../collection-constitution-ports.js";
import { readInvoicingCalendar } from "../invoicing-calendar-support.js";
import { blockedRevenue } from "../services/blocked-revenue.js";
import { judgedCollection } from "../services/judged-collection.js";
import { GetBlockedRevenueQuery } from "./collection-procedure-queries.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Une facture retenue garde ses bons à chaque clôture suivante : six mois la retrouvent. */
const PAST_DAYS = 183;
/** La prochaine clôture de chaque rythme, mensuel compris. */
const NEXT_DAYS = 32;
/** Vingt-sept clôtures hebdomadaires passées, cinq à venir, et les mensuelles. */
const MAX_CLOSURES = 64;

/**
 * **L'argent bloqué d'une entité** : les factures que les clôtures passées
 * n'ont pas laissé partir, et les factures émises qu'aucun fichier ne peut
 * prélever. Une lecture : ni verrou, ni écriture.
 *
 * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
 */
@QueryHandler(GetBlockedRevenueQuery)
export class GetBlockedRevenueHandler implements IQueryHandler<
  GetBlockedRevenueQuery,
  BlockedRevenueView
> {
  constructor(
    private readonly source: ClosureBoardSource,
    private readonly readers: CollectionAssemblyReaders,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetBlockedRevenueQuery): Promise<BlockedRevenueView> {
    await this.source.assertEntity(query.legalEntityId);
    const now = this.clock.now();
    const [closures, collection] = await Promise.all([
      this.closures(query.legalEntityId, now),
      judgedCollection(this.readers, query.legalEntityId, now),
    ]);
    return blockedRevenue(closures, collection);
  }

  private async closures(legalEntityId: string, now: Date): Promise<readonly BoardClosure[]> {
    const calendar = await readInvoicingCalendar(this.readers.calendar, legalEntityId);
    const { closures } = closuresInWindow(
      calendar,
      new Date(now.getTime() - PAST_DAYS * DAY_MS),
      new Date(now.getTime() + NEXT_DAYS * DAY_MS),
      MAX_CLOSURES,
    );
    return closureBoard(await this.source.read(legalEntityId, calendar, closures), closures);
  }
}
