import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";
import { namedList } from "../../../shared/domain/named-list.js";
import { COUNT_STATUS_WORDS, type CountStatus } from "../entities/count-state.js";

/**
 * Les refus des inventaires (`documentation/folie-shop/plan-stock.md`, § 5.8).
 * Chaque message nomme le cas et le geste de sortie : il est lu devant
 * l'étagère, sans le code sous les yeux.
 */

export class StockCountNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.stock_count.not_found",
      `L'inventaire « ${id} » n'existe pas : rechargez la liste des inventaires.`,
    );
  }
}

export class CountStatusError extends BusinessError {
  constructor(reference: string, status: CountStatus, rule: string) {
    super(
      "folie_shop.stock_count.status",
      `L'inventaire ${reference} est ${COUNT_STATUS_WORDS[status]} : ${rule}. Rechargez-le pour voir où il en est.`,
    );
  }
}

/** L'en-ligne partage les étagères de son entrepôt : on ne les compte qu'une fois, ensemble. */
export class OnlineCountError extends BusinessError {
  constructor(online: string, host: string) {
    super(
      "folie_shop.stock_count.online",
      `« ${online} » range ses pièces sur les étagères de « ${host} » : son stock se compte avec le sien. Ouvrez l'inventaire sur « ${host} ».`,
    );
  }
}

export class TransitCountError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock_count.transit",
      `« ${name} » est le transit : ses pièces roulent, personne ne peut les compter. Réceptionnez les transferts en route, l'écart s'y constate.`,
    );
  }
}

export class EmptyCountScopeError extends DomainError {
  constructor(kind: "items" | "bins") {
    super(
      "folie_shop.stock_count.scope_empty",
      kind === "items"
        ? "Cet inventaire ne compte aucun article : choisissez au moins un SKU, ou comptez tout l'emplacement."
        : "Cet inventaire ne compte aucune adresse : choisissez-en au moins une, ou comptez tout l'emplacement.",
    );
  }
}

export class UnknownCountSkuError extends DomainError {
  constructor(skus: readonly string[]) {
    super(
      "folie_shop.stock_count.sku_unknown",
      `Ni le catalogue ni le stock ne connaissent ${namedList(skus)} : vérifiez le SKU sur l'étiquette ou la fiche du produit.`,
    );
  }
}

export class OutOfCountScopeError extends BusinessError {
  constructor(reference: string, sku: string, bin: string, kind: "items" | "bins") {
    super(
      "folie_shop.stock_count.out_of_scope",
      `L'inventaire ${reference} ne compte pas « ${sku} » à l'adresse « ${bin} » : il porte sur une liste ${kind === "items" ? "d'articles" : "d'adresses"}. Ouvrez un autre inventaire pour cette pièce.`,
    );
  }
}

export class InvalidCountedError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_count.counted_invalid",
      `Le compté de « ${sku} » ne va pas : écrivez un nombre entier de pièces, zéro s'il n'y en a pas.`,
    );
  }
}

export class InvalidReadingAgeError extends DomainError {
  constructor(maxSeconds: number) {
    super(
      "folie_shop.stock_count.reading_age_invalid",
      `L'ancienneté de cette lecture ne va pas : un nombre entier de secondes, de 0 à ${String(maxSeconds)} (une semaine). Plus vieille, recomptez l'étagère.`,
    );
  }
}

export class CountLineNotFoundError extends ResourceNotFoundError {
  constructor(reference: string, sku: string) {
    super(
      "folie_shop.stock_count.line_not_found",
      `L'inventaire ${reference} n'a pas de ligne « ${sku} » à cette adresse : rechargez-le.`,
    );
  }
}

export class CountScanNotSetAsideError extends ResourceNotFoundError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_count.scan_not_set_aside",
      `Cette lecture n'est pas en attente dans l'inventaire ${reference} : rechargez-le.`,
    );
  }
}

export class CountScansSetAsideError extends BusinessError {
  constructor(reference: string, codes: readonly string[]) {
    super(
      "folie_shop.stock_count.scans_set_aside",
      `Des codes lus pour l'inventaire ${reference} n'ont désigné aucun article : ${namedList(codes)}. Comptez ces pièces à la main, puis écartez chaque lecture, avant de terminer.`,
    );
  }
}

export class UncountedLinesError extends BusinessError {
  constructor(reference: string, lines: readonly string[]) {
    super(
      "folie_shop.stock_count.uncounted",
      `L'inventaire ${reference} a des lignes non comptées : ${namedList(lines)}. Comptez-les, ou confirmez que le reste est absent.`,
    );
  }
}

/** Le solde a bougé d'une lecture à l'autre : on ne sait plus ce que le compté contient. */
export class MovedWhileCountedError extends BusinessError {
  constructor(reference: string, lines: readonly string[]) {
    super(
      "folie_shop.stock_count.moved",
      `Du stock a bougé pendant qu'on comptait, dans l'inventaire ${reference} : ${namedList(lines)}. Recomptez ces lignes depuis le début.`,
    );
  }
}

export class CountAlreadyCorrectedError extends BusinessError {
  constructor(reference: string, status: CountStatus, lines: readonly string[]) {
    super(
      "folie_shop.stock_count.already_corrected",
      `Un autre inventaire a corrigé ces étagères depuis leur comptage dans ${reference} : ${namedList(lines)}. ${recountAdvice(status)}`,
    );
  }
}

export class CountNoLongerCoveredError extends BusinessError {
  constructor(reference: string, status: CountStatus, lines: readonly string[]) {
    super(
      "folie_shop.stock_count.no_longer_covered",
      `Il ne reste plus assez de pièces pour appliquer l'écart de l'inventaire ${reference} : ${namedList(lines)}. ${recountAdvice(status)}`,
    );
  }
}

/** Les quatre yeux : une perte importante ne se valide pas par qui l'a constatée. */
export class OwnCountApprovalError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_count.own_approval",
      `Vous avez ouvert, compté ou terminé l'inventaire ${reference} : une autre personne doit l'approuver.`,
    );
  }
}

export class SendBackReasonMissingError extends DomainError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_count.send_back_reason",
      `Dites pourquoi l'inventaire ${reference} repart au comptage, en 500 caractères au plus : l'équipe saura quoi recompter.`,
    );
  }
}

function recountAdvice(status: CountStatus): string {
  return status === "pending_approval"
    ? "Renvoyez-le au comptage, et recomptez-les."
    : "Recomptez-les.";
}
