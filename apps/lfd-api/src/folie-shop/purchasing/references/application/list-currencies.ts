import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CurrencyCode } from "../../shared/domain/currency-code.js";

/** Une devise qu'un fournisseur peut facturer. */
export interface CurrencyView {
  /** ISO 4217. */
  readonly code: string;
  /** Les décimales de son unité mineure : 2 pour le dollar, 0 pour le yen. */
  readonly exponent: number;
}

export class ListCurrenciesQuery {}

/** Les devises acceptées, par code (`plan-stock.md`, § 4.6) : toute autre est refusée à la saisie. */
@QueryHandler(ListCurrenciesQuery)
export class ListCurrenciesHandler implements IQueryHandler<
  ListCurrenciesQuery,
  readonly CurrencyView[]
> {
  execute(): Promise<readonly CurrencyView[]> {
    return Promise.resolve(CurrencyCode.all().map(({ code, exponent }) => ({ code, exponent })));
  }
}
