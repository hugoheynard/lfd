import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de la réception (`documentation/folie-shop/plan-stock.md`, § 5.6,
 * § 4.6). Chaque message nomme le cas et le geste de sortie : il est lu au
 * dépôt, sans le code sous les yeux. Aucun ne dit un montant.
 */

const NAMED_MAX = 5;

/** Les premiers d'une liste, et combien il en reste. */
function named(values: readonly string[]): string {
  const shown = values.slice(0, NAMED_MAX).map((value) => `« ${value} »`);
  const left = values.length - shown.length;
  return left > 0 ? `${shown.join(", ")} et ${String(left)} de plus` : shown.join(", ");
}

export class ReceiptNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.stock_receipt.not_found",
      `La réception « ${id} » n'existe pas : rechargez la liste des réceptions.`,
    );
  }
}

export class ShipmentToReceiveNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.stock_receipt.shipment_not_found",
      `Le conteneur « ${id} » n'existe pas : choisissez-le dans la liste des conteneurs arrivés.`,
    );
  }
}

export class ShipmentNotReceivableError extends BusinessError {
  constructor(reference: string, state: string) {
    super(
      "folie_shop.stock_receipt.shipment_not_arrived",
      `Le conteneur ${reference} est ${state} : sa réception s'ouvre une fois son arrivée au dépôt constatée, et une seule fois.`,
    );
  }
}

export class ReceiptAlreadyOpenError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_receipt.already_open",
      `Le conteneur ${reference} a déjà sa réception : reprenez-la dans la liste des réceptions.`,
    );
  }
}

/** La validation est définitive : c'est aussi ce qu'une seconde validation reçoit. */
export class ReceiptValidatedError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_receipt.validated",
      `La réception du conteneur ${reference} est déjà validée : elle ne change plus. Une erreur de comptage se corrige par un inventaire.`,
    );
  }
}

export class InvalidCountError extends DomainError {
  constructor(sku: string, max: number) {
    super(
      "folie_shop.stock_receipt.count_invalid",
      `Le compté de « ${sku} » ne va pas : écrivez un nombre entier de pièces bonnes et de pièces abîmées, de 0 à ${String(max)}.`,
    );
  }
}

export class UnknownReceivedSkuError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_receipt.sku_unknown",
      `Le SKU « ${sku} » n'existe pas au catalogue : vérifiez-le sur la fiche du produit, ou créez la déclinaison avant de compter la pièce.`,
    );
  }
}

export class ScanNotSetAsideError extends ResourceNotFoundError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_receipt.scan_not_set_aside",
      `Cette lecture n'est pas en attente dans la réception du conteneur ${reference} : rechargez-la.`,
    );
  }
}

export class SkuAnnouncedError extends BusinessError {
  constructor(sku: string, reference: string) {
    super(
      "folie_shop.stock_receipt.sku_announced",
      `Le conteneur ${reference} annonce « ${sku} » : ses pièces vont à sa ligne, même en surplus. Il n'y a rien à rattacher ni à déclarer.`,
    );
  }
}

export class NothingCountedError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_receipt.sku_not_counted",
      `Aucune pièce de « ${sku} » n'est comptée dans cette réception : scannez-la ou saisissez-la d'abord.`,
    );
  }
}

export class OrderItemNotAttachableError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_receipt.order_item_not_attachable",
      `Cet article de commande ne correspond pas : « ${sku} » se rattache à une commande passée, du même SKU, d'un fournisseur de ce conteneur. Choisissez-la dans la liste, ou déclarez la pièce hors commande.`,
    );
  }
}

export class ScansSetAsideError extends BusinessError {
  constructor(codes: readonly string[]) {
    super(
      "folie_shop.stock_receipt.scans_set_aside",
      `Des codes lus n'ont désigné aucun article : ${named(codes)}. Comptez ces pièces à la main, puis écartez chaque lecture, avant de valider.`,
    );
  }
}

export class UnexpectedItemsPendingError extends BusinessError {
  constructor(skus: readonly string[]) {
    super(
      "folie_shop.stock_receipt.unexpected_pending",
      `Le conteneur n'annonçait pas ${named(skus)} : rattachez ces pièces à une commande, ou déclarez-les hors commande, avant de valider.`,
    );
  }
}

export class NothingReceivedError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.stock_receipt.nothing_received",
      `Rien n'est compté pour le conteneur ${reference} : scannez ou saisissez ce qui est arrivé. Une réception se valide une seule fois.`,
    );
  }
}

export class ExchangeRateMissingError extends BusinessError {
  constructor(currencies: readonly string[]) {
    super(
      "folie_shop.stock_receipt.rate_missing",
      `Il manque le taux de change de ${named(currencies)} : une personne qui a le droit « Valeur du stock » le saisit, puis la réception se valide.`,
    );
  }
}

export class InvalidExchangeRateError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.stock_receipt.rate_invalid",
      `« ${value} » n'est pas un taux : écrivez combien d'unités de la devise valent un euro, comme la banque l'affiche (ex. 1,0832), avec six décimales au plus.`,
    );
  }
}

export class InvalidRateSourceError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.stock_receipt.rate_source_invalid",
      `Un taux dit d'où il vient (ex. « BNP, paiement du solde ») : écrivez-le, en ${String(max)} caractères au plus.`,
    );
  }
}

export class InvalidRateDayError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.stock_receipt.rate_day_invalid",
      `« ${value} » n'est pas le jour d'un taux connu : écrivez un jour passé ou aujourd'hui, au format AAAA-MM-JJ.`,
    );
  }
}

export class CurrencyNotInReceiptError extends BusinessError {
  constructor(currency: string) {
    super(
      "folie_shop.stock_receipt.currency_not_expected",
      `Aucune commande de cette réception n'est en « ${currency} » : il n'y a pas de taux à saisir. L'euro n'en demande jamais.`,
    );
  }
}

/** L'abîmé ne sait pas où entrer : le plan laisse ouvert le nombre de quarantaines d'un entrepôt. */
export class QuarantineNotSingleError extends BusinessError {
  constructor(warehouse: string, names: readonly string[]) {
    super(
      "folie_shop.stock_receipt.quarantine_not_single",
      names.length === 0
        ? `L'entrepôt « ${warehouse} » n'a pas de quarantaine en service, et des pièces abîmées sont comptées : ouvrez sa quarantaine, puis validez.`
        : `L'entrepôt « ${warehouse} » a plusieurs quarantaines en service (${named(names)}) : gardez-en une seule, les pièces abîmées y entreront.`,
    );
  }
}

/** Les achats n'ont pas rendu le prix d'une ligne reçue : rien ne s'écrit. */
export class PurchasePriceMissingError extends TechnicalError {
  constructor(orderItemId: string) {
    super(
      "folie_shop.stock_receipt.price_missing",
      `Les achats n'ont pas rendu le prix de l'article de commande ${orderItemId} : la réception n'est pas validée.`,
    );
  }
}

/** Des pièces abîmées sans quarantaine résolue : le geste doit l'avoir cherchée avant d'écrire. */
export class QuarantineUnresolvedError extends TechnicalError {
  constructor() {
    super(
      "folie_shop.stock_receipt.quarantine_unresolved",
      "Des pièces abîmées n'ont pas de quarantaine où entrer : la réception n'est pas validée.",
    );
  }
}
