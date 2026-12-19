import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Une position de remboursement incohérente : c'est `payment` ou le code qui
 * se trompe, pas la personne. La transaction de `payment` est défaite, et
 * l'issue se rejoue quand la position est juste.
 */
export class InvalidOrderRefundError extends DomainError {
  constructor(reason: string) {
    super("folie_event.order_refund.invalid", reason);
  }
}
