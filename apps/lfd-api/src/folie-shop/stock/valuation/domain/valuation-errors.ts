import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Les refus des lectures de la valeur du stock (`documentation/folie-shop/plan-stock.md`, § 9.3). */

export class InvalidValuationDayError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.stock_value.day_invalid",
      `« ${value} » n'est pas un jour : écrivez-le AAAA-MM-JJ.`,
    );
  }
}

export class ReversedValuationPeriodError extends DomainError {
  constructor(from: string, to: string) {
    super(
      "folie_shop.stock_value.period_reversed",
      `La période va du ${from} au ${to} : son premier jour vient après le dernier. Inversez les deux dates.`,
    );
  }
}

export class FutureValuationPeriodError extends DomainError {
  constructor(to: string) {
    super(
      "folie_shop.stock_value.period_future",
      `Le ${to} n'est pas encore arrivé : terminez la période aujourd'hui au plus tard.`,
    );
  }
}

/** Sa valeur bougerait encore : elle ne se lit pas comme une valeur de fin de jour. */
export class UnfinishedValuationDayError extends DomainError {
  constructor(day: string) {
    super(
      "folie_shop.stock_value.day_unfinished",
      `Le ${day} n'est pas fini : choisissez un jour passé, ou lisez la valeur du stock maintenant.`,
    );
  }
}

export class InvalidValuationMonthError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.stock_value.month_invalid",
      `« ${value} » n'est pas un mois : écrivez-le AAAA-MM.`,
    );
  }
}

export class UnfinishedValuationMonthError extends DomainError {
  constructor(month: string) {
    super(
      "folie_shop.stock_value.month_unfinished",
      `Le mois ${month} n'est pas fini : son export changerait encore. Exportez-le à partir du premier jour du mois suivant.`,
    );
  }
}
