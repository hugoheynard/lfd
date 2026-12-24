import type { MoneyFigures } from "../../../report/domain/ports/event-report.reader.js";
import type { ComparedPeriods } from "../week.js";

/** Les billets émis, annulés depuis compris, sans les réémis d'un report ou d'une cession. */
export interface TakenTickets {
  readonly paid: number;
  readonly offered: number;
  readonly free: number;
}

export interface PeriodSales {
  readonly tickets: TakenTickets;
  /** Commandes payées, avant remboursement. */
  readonly collectedCents: number;
}

export interface ComparedSales {
  readonly current: PeriodSales;
  readonly previous: PeriodSales;
}

/** **Les ventes de plusieurs sociétés**, le mur dans chaque `where`. */
export abstract class SalesReader {
  abstract during(
    periods: ComparedPeriods,
    legalEntityIds: readonly string[],
  ): Promise<ComparedSales>;

  /** Depuis toujours, sur le calcul du bilan ; une société sans commande payée est absente. */
  abstract totals(
    legalEntityIds: readonly string[],
  ): Promise<readonly (MoneyFigures & { readonly legalEntityId: string })[]>;
}
