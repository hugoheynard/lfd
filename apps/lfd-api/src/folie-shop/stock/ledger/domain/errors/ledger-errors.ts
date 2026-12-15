import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du registre des mouvements et des soldes
 * (`documentation/folie-shop/plan-stock.md`, § 2, § 5.3, § 9.2). Chaque
 * message nomme le cas et le geste de sortie : il est lu par l'équipe de
 * l'entrepôt, sans le code sous les yeux.
 */

export class InvalidItemRefError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.stock.item_ref_invalid",
      `« ${value} » n'est pas une référence d'article : donnez le SKU de la déclinaison, sans espace.`,
    );
  }
}

export class InvalidStockQuantityError extends DomainError {
  constructor(itemRef: string, quantity: number) {
    super(
      "folie_shop.stock.quantity_invalid",
      `${String(quantity)} n'est pas une quantité pour « ${itemRef} » : un mouvement porte un nombre entier de pièces (ou de l'unité de l'article), au moins 1.`,
    );
  }
}

export class InvalidStockValueError extends DomainError {
  constructor(itemRef: string) {
    super(
      "folie_shop.stock.value_invalid",
      `La valeur qui entre pour « ${itemRef} » est négative : une entrée vaut zéro ou plus, en millicentimes.`,
    );
  }
}

export class StockUnitMismatchError extends BusinessError {
  constructor(itemRef: string, held: string, given: string) {
    super(
      "folie_shop.stock.unit_mismatch",
      `« ${itemRef} » se compte en ${held}, pas en ${given} : l'unité d'un article est posée à sa première entrée et ne change plus. Convertissez la quantité.`,
    );
  }
}

export class UnknownStockItemError extends BusinessError {
  constructor(itemRef: string) {
    super(
      "folie_shop.stock.unknown_item",
      `« ${itemRef} » n'est jamais entré au stock : rien ne peut en sortir ni bouger. Vérifiez le SKU.`,
    );
  }
}

/**
 * Le physique ne suffit pas : la ligne de solde a refusé la sortie.
 *
 * @param bin le code de l'adresse, quand c'est elle qui ne tient pas assez de pièces.
 */
export class StockShortageError extends BusinessError {
  constructor(itemRef: string, location: string, available: number, bin?: string) {
    const place = bin === undefined ? "" : `, adresse « ${bin} »`;
    super(
      "folie_shop.stock.shortage",
      `Il ne reste que ${String(available)} « ${itemRef} » de libre à « ${location} »${place} : réduisez la quantité, ou faites un inventaire si le compte vous paraît faux.`,
    );
  }
}

/**
 * Toute la société possède moins de pièces de l'article que la sortie n'en
 * demande : la valeur, qui compte tous les emplacements, le voit avant les
 * soldes — c'est le cas de deux sorties croisées de la dernière pièce.
 */
export class StockValueShortageError extends BusinessError {
  constructor(itemRef: string, held: number, asked: number) {
    super(
      "folie_shop.stock.value_shortage",
      `Il ne reste que ${String(held)} « ${itemRef} » dans tout le stock, et ${String(asked)} doivent sortir : réduisez la quantité, ou faites un inventaire si le compte vous paraît faux.`,
    );
  }
}

export class InvalidStockMoveError extends BusinessError {
  constructor(reason: string, why: string) {
    super("folie_shop.stock.move_invalid", `Un mouvement « ${reason} » ${why}`);
  }
}
