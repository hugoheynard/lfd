import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";

export class DiscrepancyClosedError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_discrepancy.closed",
      `L'écart sur « ${sku} » est déjà fermé par un inventaire : rechargez la liste des écarts.`,
    );
  }
}

export class NoOpenDiscrepancyError extends BusinessError {
  constructor(location: string) {
    super(
      "folie_shop.stock_discrepancy.none_open",
      `« ${location} » n'a aucun écart ouvert parmi ceux-là : rechargez la liste des écarts.`,
    );
  }
}
