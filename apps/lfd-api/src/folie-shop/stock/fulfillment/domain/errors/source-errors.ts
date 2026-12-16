import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** Les refus des sources d'une commande en ligne (`documentation/folie-shop/plan-stock.md`, § 7.4). */

export class NotAShopSourceError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock.web_source_not_shop",
      `« ${name} » n'est pas une boutique : seule une boutique s'ouvre à la vente en ligne. Le stock du web, lui, se sert toujours : donnez-lui des pièces par une allocation.`,
    );
  }
}

export class InvalidWebSourceError extends DomainError {
  constructor(why: string) {
    super("folie_shop.stock.web_source_invalid", `Le réglage est refusé : ${why}`);
  }
}

/** La boutique ne s'est pas ouverte à ce service, ou l'emplacement ne sert pas la vente en ligne. */
export class SourceNotOpenError extends BusinessError {
  constructor(name: string, delivery: "shipping" | "pickup") {
    super(
      "folie_shop.stock.source_not_open",
      delivery === "pickup"
        ? `« ${name} » ne propose pas le retrait en boutique : choisissez une autre boutique, ou faites expédier la commande.`
        : `« ${name} » n'expédie pas de commande en ligne : choisissez une autre source.`,
    );
  }
}
