import type { PaymentModeTally } from "../revenue/revenue-payment-modes.js";
import type { DaySpan } from "../revenue/revenue-periods.js";

/** Le CA des sociétés par compte et mode de paiement, déjà additionné. */
export abstract class PaymentModeTalliesReader {
  /** Une seule lecture pour toutes les périodes ; un compte sans vente n'y est pas. */
  abstract talliesOf(spans: readonly DaySpan[]): Promise<readonly PaymentModeTally[]>;
}
