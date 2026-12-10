import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Le motif d'une suppression de compte est mal formé (400) : vide, ou trop long. */
export class InvalidDeletionReasonError extends DomainError {
  constructor(reason: string) {
    super("account.archive.invalid_reason", `Motif de la suppression du compte : ${reason}`);
  }
}

/**
 * Le compte a des commandes (409) : il a servi, il ne disparaît pas des listes.
 * Le geste de sortie est la résiliation, qui le garde visible.
 */
export class CompanyHasOrdersError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.archive.has_orders",
      "Ce compte a des commandes : il ne peut pas être supprimé. Résiliez-le.",
    );
  }
}

/** Le compte est un site rattaché à un principal (409) : il se détache d'abord. */
export class SiteCannotBeDeletedError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.archive.is_site",
      "Ce compte est un site rattaché à une fiche principale : il ne peut pas être supprimé tel quel. Détachez-le de sa fiche principale, puis supprimez-le.",
    );
  }
}

/** Le compte est déjà supprimé (409) : on n'écrase pas le motif ni l'auteur du premier geste. */
export class CompanyAlreadyDeletedError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.archive.already_archived",
      "Ce compte est déjà supprimé. Restaurez-le d'abord si vous voulez changer le motif.",
    );
  }
}

/** Le compte n'est pas supprimé (409) : il n'y a rien à restaurer. */
export class CompanyNotDeletedError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.archive.not_archived",
      "Ce compte n'est pas supprimé : il est déjà dans la liste des clients, il n'y a rien à restaurer.",
    );
  }
}

/**
 * Le compte est le principal de sites rattachés (409) : il ne se supprime pas
 * tant qu'ils y sont — le pendant d'un site, qui se détache d'abord.
 * Décidé par Hugo le 2026-11-22.
 */
export class PrincipalWithSitesCannotBeDeletedError extends BusinessError {
  constructor(readonly companyId: string) {
    super("account.archive.has_sites", "Ce compte a des sites rattachés : détachez-les d'abord.");
  }
}

/** Une société supprimée ne se rattache pas comme site (409) : elle se restaure d'abord. */
export class DeletedCompanyCannotBeAttachedError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.archive.attach_archived",
      "Ce compte est supprimé : il ne peut pas devenir le site d'une fiche principale. Restaurez-le depuis sa fiche, puis rattachez-le.",
    );
  }
}

/**
 * Une fiche principale supprimée ne reçoit pas de site (409) : un principal
 * supprimé n'a pas de sites, par la règle même de la suppression.
 */
export class DeletedPrincipalCannotReceiveSitesError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.archive.parent_archived",
      "La fiche principale choisie est supprimée : elle ne peut pas recevoir de site. Restaurez-la depuis sa fiche, ou choisissez-en une autre.",
    );
  }
}

/**
 * Le SIRET du compte supprimé a été repris par un autre compte (409) : deux
 * comptes non supprimés ne portent pas le même SIRET.
 */
export class DeletedCompanySiretTakenError extends BusinessError {
  constructor(
    readonly companyId: string,
    readonly siret: string,
    readonly holder: { readonly reference: string; readonly name: string },
  ) {
    super(
      "account.restore.siret_taken",
      `Le SIRET ${siret} est désormais porté par le compte ${holder.reference} (${holder.name}). ` +
        "Corrigez ou videz le SIRET de l'un des deux avant de restaurer ce compte.",
    );
  }
}
