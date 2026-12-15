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

export class PackingListEmptyError extends BusinessError {
  constructor() {
    super(
      "folie_shop.packing_list.empty",
      "Toutes les lignes de la liste sont écartées : il n'y a rien à mettre dans le conteneur. Gardez-en au moins une.",
    );
  }
}
