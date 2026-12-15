import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../../platform/shared/errors/app-error.js";
import { namedList } from "../../../shared/domain/named-list.js";
import { TRANSFER_STATUS_WORDS, type TransferStatus } from "../entities/transfer-state.js";

/**
 * Les refus des transferts (`documentation/folie-shop/plan-stock.md`, § 5.7).
 * Chaque message nomme le cas et le geste de sortie : il est lu à l'entrepôt
 * ou en boutique, sans le code sous les yeux.
 */

export class TransferNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.stock_transfer.not_found",
      `Le transfert « ${id} » n'existe pas : rechargez la liste des transferts.`,
    );
  }
}

export class TransferStatusError extends BusinessError {
  constructor(reference: string, status: TransferStatus, rule: string) {
    super(
      "folie_shop.stock_transfer.status",
      `Le transfert ${reference} est ${TRANSFER_STATUS_WORDS[status]} : ${rule}. Rechargez-le pour voir où il en est.`,
    );
  }
}

export class TransitAsTransferEndError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock_transfer.transit_end",
      `« ${name} » est le transit : les transferts y passent, aucun n'en part ni n'y va. Choisissez un entrepôt, une boutique, l'en-ligne ou une quarantaine.`,
    );
  }
}

export class SameTransferEndsError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock_transfer.same_ends",
      `Ce transfert partirait de « ${name} » pour y revenir : choisissez une autre destination, ou rangez les pièces d'une adresse à une autre.`,
    );
  }
}

export class HostedRouteError extends BusinessError {
  constructor(warehouse: string, online: string, gesture: "allouez" | "désallouez") {
    super(
      "folie_shop.stock_transfer.hosted_route",
      `« ${online} » range ses pièces dans « ${warehouse} » : rien ne voyage entre les deux. ${gesture === "allouez" ? "Allouez" : "Désallouez"} ces pièces plutôt que de les transférer.`,
    );
  }
}

export class InvalidTransferDayError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.stock_transfer.day_invalid",
      `« ${value} » n'est pas un jour : écrivez l'arrivée prévue au format AAAA-MM-JJ.`,
    );
  }
}

export class DuplicateTransferSkuError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_transfer.sku_twice",
      `« ${sku} » est deux fois dans ce transfert : gardez une seule ligne, avec la quantité totale.`,
    );
  }
}

export class TransferLineNotFoundError extends BusinessError {
  constructor(reference: string, sku: string) {
    super(
      "folie_shop.stock_transfer.line_not_found",
      `Le transfert ${reference} ne demande pas « ${sku} » : vérifiez le SKU, ou remettez la pièce à sa place.`,
    );
  }
}

export class EmptyTransferError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_transfer.empty",
      `Le transfert ${reference} n'a aucune ligne : ajoutez au moins un article avant de le préparer.`,
    );
  }
}

export class InvalidTransferCountError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_transfer.count_invalid",
      `La quantité de « ${sku} » ne va pas : écrivez un nombre entier de pièces, zéro s'il n'y en a pas.`,
    );
  }
}

export class TransferScanNotSetAsideError extends ResourceNotFoundError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_transfer.scan_not_set_aside",
      `Cette lecture n'est pas en attente dans le transfert ${reference} : rechargez-le.`,
    );
  }
}

export class TransferScansSetAsideError extends BusinessError {
  constructor(reference: string, codes: readonly string[]) {
    super(
      "folie_shop.stock_transfer.scans_set_aside",
      `Des codes lus pour le transfert ${reference} n'ont désigné aucun article : ${namedList(codes)}. Saisissez ces pièces à la main, puis écartez chaque lecture, avant de continuer.`,
    );
  }
}

export class NothingPickedError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_transfer.nothing_picked",
      `Rien n'est prélevé pour le transfert ${reference} : scannez les pièces, ou validez la liste de préparation proposée, avant d'expédier.`,
    );
  }
}

export class PickMismatchError extends BusinessError {
  constructor(reference: string, sku: string, picked: number, asked: number) {
    super(
      "folie_shop.stock_transfer.pick_mismatch",
      `Le transfert ${reference} demande ${String(asked)} « ${sku} », et ${String(picked)} sont prélevées : corrigez le prélèvement. S'il manque des pièces, remettez le transfert en brouillon et baissez la ligne.`,
    );
  }
}

export class ArrivalDayMissingError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_transfer.arrival_day_missing",
      `Le transfert ${reference} n'a pas de jour d'arrivée prévu : donnez-le avant d'expédier, la destination doit savoir quand l'attendre.`,
    );
  }
}

export class TransitNotOpenError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_transfer.transit_not_open",
      `Le transfert ${reference} ne peut pas partir : aucun transit n'est ouvert, et les pièces en route n'auraient nulle part où être. Ouvrez le transit dans les emplacements du stock, puis expédiez.`,
    );
  }
}

/** Le transit ne porte que ce qui est parti : un surplus vient d'un compte faux à l'origine. */
export class TransferOverCountError extends BusinessError {
  constructor(reference: string, sku: string, counted: number, shipped: number) {
    super(
      "folie_shop.stock_transfer.over_count",
      `Le transfert ${reference} a expédié ${String(shipped)} « ${sku} », et ${String(counted)} sont comptées à l'arrivée. Recomptez. Si les pièces sont bien là, réceptionnez la quantité expédiée, faites un inventaire à l'origine, puis un nouveau transfert pour le surplus.`,
    );
  }
}

/** La perte de tout un envoi se confirme : un comptage oublié n'est pas une perte. */
export class NothingArrivedError extends BusinessError {
  constructor(reference: string, counted: number) {
    super(
      "folie_shop.stock_transfer.nothing_arrived",
      counted === 0
        ? `Rien n'est compté pour le transfert ${reference} : scannez ou saisissez ce qui est arrivé. Si tout est perdu, confirmez-le.`
        : `${String(counted)} pièces sont comptées pour le transfert ${reference} : tout n'est pas perdu. Retirez la confirmation de perte, ou corrigez le compté.`,
    );
  }
}

export class TransferNumberingError extends TechnicalError {
  constructor(year: number) {
    super(
      "folie_shop.stock_transfer.numbering_failed",
      `Le compteur des transferts de ${String(year)} n'a rendu aucun numéro : réessayez, et signalez-le si cela recommence.`,
    );
  }
}
