import { DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** Un taux de TVA hors de 0 à 100, ou à plus de deux décimales. */
export class InvalidVatRateError extends DomainError {
  constructor(of: string) {
    super(
      "folie_event.vat_rate_invalid",
      `${of} : le taux de TVA va de 0 à 100 %, à deux décimales au plus (5,5 ou 20 par exemple).`,
    );
  }
}

/** Un réglage du paiement de l'événement qui n'a pas de sens, nommé. */
export class InvalidPaymentSettingsError extends DomainError {
  constructor(message: string) {
    super("folie_event.event.payment_settings_invalid", message);
  }
}

/** Une marche de l'échelle de prix impossible, nommée. */
export class InvalidPriceStepError extends DomainError {
  constructor(message: string) {
    super("folie_event.ticket_type.price_step_invalid", message);
  }
}
