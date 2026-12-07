import { Injectable } from "@nestjs/common";

import { ClosureBoardSource } from "../../adjustments/application/services/closure-board-source.js";
import { closureBoard } from "../../adjustments/domain/services/closure-board.js";
import type { BoardClosure } from "../../adjustments/domain/services/closure-board.js";
import {
  UpcomingInvoicesCounter,
  type UpcomingInvoices,
} from "../../domain/ports/upcoming-invoices.counter.js";
import type { InvoicingCalendar } from "../../domain/services/invoicing-calendar.js";

/**
 * **Combien de factures partiront** à une clôture (§ 13) — le badge de
 * l'onglet « Factures » et le bouton « Émettre ». Compté sur le tableau du
 * pointage, comme la table des factures : une facture qui partira, une que
 * retient un manque. Un devis de période n'est pas une facture ; un groupe
 * repris est déjà sur une autre.
 */
@Injectable()
export class ClosureUpcomingInvoices extends UpcomingInvoicesCounter {
  constructor(private readonly source: ClosureBoardSource) {
    super();
  }

  async count(
    legalEntityId: string,
    calendar: InvoicingCalendar,
    closesAt: Date,
  ): Promise<UpcomingInvoices> {
    const facts = await this.source.read(legalEntityId, calendar, [closesAt]);
    const [board] = closureBoard(facts, [closesAt]);
    return upcomingInvoicesOf(board);
  }
}

/** Le compte, pur. */
export function upcomingInvoicesOf(board: BoardClosure | undefined): UpcomingInvoices {
  const groups = board?.groups ?? [];
  return {
    toIssue: groups.filter((group) => group.verdict === "will_leave" && !group.periodQuote).length,
    retained: groups.filter((group) => group.verdict === "retained").length,
  };
}
