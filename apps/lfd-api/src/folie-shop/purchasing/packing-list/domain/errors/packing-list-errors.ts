import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/** Les refus de l'import d'une liste de colisage (`documentation/folie-shop/plan-stock.md`, § 4.4 bis). */

export class PackingListNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.packing_list.not_found",
      `La liste de colisage « ${id} » n'est pas dans ce conteneur : rechargez-le.`,
    );
  }
}

export class UnreadablePackingListError extends DomainError {
  constructor(reason: string) {
    super("folie_shop.packing_list.unreadable", `La liste de colisage ne se lit pas : ${reason}`);
  }
}

export class InvalidPackingListLayoutError extends DomainError {
  constructor(reason: string) {
    super("folie_shop.packing_list.layout_invalid", `Les colonnes ne vont pas : ${reason}`);
  }
}

export class PackingListLayoutMissingError extends BusinessError {
  constructor(supplier: string) {
    super(
      "folie_shop.packing_list.layout_missing",
      `Les colonnes des listes de ${supplier} n'ont jamais été désignées : dites laquelle porte le carton, les pièces et le code de l'article, puis recommencez.`,
    );
  }
}

export class UnknownPackingListRowError extends DomainError {
  constructor(line: number) {
    super(
      "folie_shop.packing_list.row_unknown",
      `La correction vise la ligne ${line}, qui n'est pas dans le fichier : relancez l'aperçu.`,
    );
  }
}

export class PackingListUnresolvedError extends BusinessError {
  constructor(lines: readonly number[]) {
    super(
      "folie_shop.packing_list.unresolved",
      `${lines.length} ligne(s) ne se rattachent pas encore (ligne ${lines.slice(0, 10).join(", ")}) : corrigez-les ou écartez-les dans l'aperçu, puis confirmez.`,
    );
  }
}

/** Une ligne partirait du conteneur sans que la personne l'ait vue dans l'aperçu. */
export class PackingListRemovalUnseenError extends BusinessError {
  constructor(sku: string, orderReference: string, pieces: number, closed: boolean) {
    super(
      "folie_shop.packing_list.removal_unseen",
      closed
        ? `La liste n'annonce pas ${pieces} pièces de « ${sku} » déjà dans ce conteneur, et leur commande ${orderReference} est soldée : une fois retirées, elles n'y reviendraient plus. Ajoutez-les à la liste ; si elles ne sont vraiment pas dans ce conteneur, retirez d'abord leur ligne du conteneur, puis recommencez.`
        : `La liste retirerait ${pieces} pièces de « ${sku} » (commande ${orderReference}) que l'aperçu ne montrait pas : le conteneur a changé depuis. Relancez l'aperçu, puis confirmez.`,
    );
  }
}

/** Une ligne est entrée dans le conteneur pendant l'import. */
export class ShipmentChangedDuringImportError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.packing_list.shipment_changed",
      `Le contenu du conteneur ${reference} vient de changer : relancez l'aperçu, puis confirmez.`,
    );
  }
}

export class PackingListEmptyError extends BusinessError {
  constructor() {
    super(
      "folie_shop.packing_list.empty",
      "Toutes les lignes de la liste sont écartées : il n'y a rien à mettre dans le conteneur. Gardez-en au moins une.",
    );
  }
}
