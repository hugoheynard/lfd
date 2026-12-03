import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du bloc sur **la société émettrice** : il a les siens, et ne
 * prend rien à l'application qui le sollicite. Codes et messages sont ceux
 * que l'écran de la société lit déjà : le staff ne voit pas qui refuse.
 */

/** Un réglage de l'émetteur hors de ses bornes. */
export class InvalidLegalEntityError extends DomainError {
  constructor(
    readonly field: string,
    readonly reason: string,
  ) {
    super("accounting.legal_entity.invalid", `${field} : ${reason}`);
  }
}

/** Facturer demande un ICS **et** un compte où l'argent arrive. */
export class EntityCannotCollectError extends BusinessError {
  constructor(readonly missing: readonly string[]) {
    super(
      "accounting.legal_entity.cannot_collect",
      `Cette entité juridique ne peut pas encaisser par prélèvement : ${missing.join(", ")} ` +
        `${missing.length > 1 ? "manquent" : "manque"}. Complétez-la dans Comptabilité › Entités juridiques.`,
    );
  }
}

export class LegalEntityNotFoundError extends ResourceNotFoundError {
  constructor(readonly id: string) {
    super("accounting.legal_entity.not_found", `Aucune entité juridique « ${id} ».`);
  }
}

/**
 * Une entité juridique existe sans sa ligne de **facturation**
 * (`invoice_issuer`). Inatteignable par le produit : la déclaration d'une
 * entité l'ouvre dans la même transaction. On refuse plutôt que d'inventer un
 * préfixe ou des mentions.
 */
export class InvoiceIssuerMissingError extends TechnicalError {
  constructor(readonly legalEntityId: string) {
    super(
      "accounting.invoice_issuer.missing",
      `Réglages de facturation absents pour l'entité juridique « ${legalEntityId} » ` +
        `(préfixe, mentions de paiement, échéance au virement). Rien n'a été modifié : ` +
        `signalez-le à l'équipe technique, la ligne doit être recréée en base.`,
    );
  }
}

/**
 * Les réglages de l'émetteur ont été modifiés par un autre geste entre leur
 * lecture et leur écriture. Code et message sont ceux de la société : l'écran
 * ne distingue pas les deux.
 */
export class LegalEntityChangedConcurrentlyError extends BusinessError {
  constructor(readonly legalEntityId: string) {
    super(
      "accounting.legal_entity.changed_concurrently",
      "L'entité juridique a été modifiée par quelqu'un d'autre pendant votre saisie : rien n'a " +
        "été enregistré. Rechargez la fiche, vérifiez ce qui a changé, puis refaites votre geste.",
    );
  }
}
