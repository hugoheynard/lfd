import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";

/** Les refus de l'allocation (`documentation/folie-shop/plan-stock.md`, § 5.1). */

export class NotAnOnlineLocationError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock_allocation.not_online",
      `« ${name} » n'est pas un emplacement en ligne : on n'alloue qu'à l'en-ligne, depuis l'entrepôt qui l'héberge. Pour une boutique, faites un transfert.`,
    );
  }
}
