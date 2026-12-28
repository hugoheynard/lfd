import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

export class InvalidEventSupplierNameError extends DomainError {
  constructor(readonly reason: string) {
    super("events.supplier.name", `Nom du fournisseur refusé : ${reason}.`);
  }
}

/** Deux fournisseurs du même nom ne se distinguent pas sur une ligne ni sur un bon. */
export class EventSupplierNameTakenError extends BusinessError {
  constructor(
    readonly supplierName: string,
    readonly isArchived: boolean,
  ) {
    super(
      "events.supplier.name_taken",
      isArchived
        ? `« ${supplierName} » est déjà dans « Entités du groupe », archivé : rétablissez-le ` +
            "plutôt que d'en créer un autre."
        : `« ${supplierName} » est déjà dans « Entités du groupe » : deux entités ne ` +
            "portent pas le même nom, sans compter majuscules ni espaces.",
    );
  }
}

/** « Commander à l'atelier » n'a qu'un destinataire. */
export class EventWorkshopTakenError extends BusinessError {
  /** `null` : un geste simultané vient de le poser, son nom n'est pas lu. */
  constructor(readonly workshopName: string | null) {
    super(
      "events.supplier.workshop_taken",
      `${workshopName === null ? "Un autre fournisseur" : `« ${workshopName} »`} est déjà l'atelier ` +
        "en vigueur, et il n'y en a qu'un : modifiez-le, ou archivez-le d'abord.",
    );
  }
}

export class EventSupplierArchivedError extends BusinessError {
  constructor(readonly supplierName: string) {
    super(
      "events.supplier.archived",
      `« ${supplierName} » est archivé : rétablissez-le dans « Entités du groupe » avant de le modifier.`,
    );
  }
}

/** Seul l'atelier se commande par notre système ; une autre entité ne reçoit qu'un bon. */
export class EventSupplierAccountNotAllowedError extends BusinessError {
  constructor(readonly supplierName: string) {
    super(
      "events.supplier.account_not_allowed",
      `« ${supplierName} » n'est pas notre atelier : seul l'atelier porte un compte maison. ` +
        "Enregistrez-le sans compte.",
    );
  }
}

export class EventSupplierAccountPendingError extends BusinessError {
  constructor(readonly companyName: string) {
    super(
      "events.supplier.account_pending",
      `Le compte « ${companyName} » est en attente de validation : validez-le depuis sa fiche ` +
        "client, ou choisissez un autre compte maison.",
    );
  }
}

export class EventSupplierAccountNotInHouseError extends BusinessError {
  constructor(readonly companyName: string) {
    super(
      "events.supplier.account_not_in_house",
      `« ${companyName} » n'est pas payé par un de nos comptes maison : ce que l'atelier fabrique ` +
        "lui serait facturé. Choisissez un compte maison, ou marquez-le comme tel sur sa fiche client.",
    );
  }
}

export class EventSupplierBuyerNotOfAccountError extends BusinessError {
  constructor(readonly companyName: string) {
    super(
      "events.supplier.buyer_unknown",
      `La personne choisie n'est pas un acheteur de « ${companyName} » : choisissez-en un dans la ` +
        "liste de ce compte, ou rattachez-la d'abord depuis sa fiche client.",
    );
  }
}

export class EventSupplierAccountNotFoundError extends ResourceNotFoundError {
  constructor(readonly companyId: string) {
    super(
      "events.supplier.account_not_found",
      "Ce compte est introuvable, suspendu ou fermé : rechargez la liste et choisissez-en un autre.",
    );
  }
}

export class EventSupplierNotFoundError extends ResourceNotFoundError {
  constructor(readonly supplierId: string) {
    super(
      "events.supplier.not_found",
      `Aucune entité « ${supplierId} » dans « Entités du groupe » : la liste a peut-être changé, rechargez-la.`,
    );
  }
}
