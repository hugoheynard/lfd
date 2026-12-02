import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de la société : données mal formées (400), gestes impossibles
 * (409), absences (404) et pannes (500). Codes et messages sont des valeurs
 * servies : ils gardent leur préfixe `accounting.` d'origine.
 */

export class InvalidSirenError extends DomainError {
  constructor(
    readonly raw: string,
    readonly reason: string,
  ) {
    super("accounting.siren.invalid", `SIREN « ${raw} » : ${reason}`);
  }
}

export class InvalidLegalAddressError extends DomainError {
  constructor(
    readonly field: string,
    readonly reason: string,
  ) {
    super("accounting.address.invalid", `${field} : ${reason}`);
  }
}

export class InvalidLegalEntityError extends DomainError {
  constructor(
    readonly field: string,
    readonly reason: string,
  ) {
    super("accounting.legal_entity.invalid", `${field} : ${reason}`);
  }
}

/**
 * Le logo déposé n'est pas dessinable sur un mandat.
 *
 * Le message porte la RAISON et le GESTE, pas un code : il est lu par une
 * assistante de gestion devant un écran de dépôt, qui doit savoir quoi refaire
 * du fichier qu'elle a sous la main — recadrer, réexporter, ou en reprendre un
 * autre.
 */
export class InvalidEntityLogoError extends DomainError {
  constructor(readonly reason: string) {
    super("accounting.entity_logo.invalid", `Logo refusé : ${reason}`);
  }
}

/**
 * On n'archive pas la dernière entité en service.
 *
 * Rien ne se corromprait : les documents déjà émis citent l'entité par son
 * identifiant, et archiver n'efface rien. Ce qui se casse est plus sournois —
 * **plus rien ne peut être émis ni prélevé**, et l'écran qui le dirait est
 * justement celui qu'on vient de vider. Le refus existe pour ça : c'est un
 * accident à un clic, dont le symptôme n'apparaît qu'au prochain cycle.
 *
 * Le message nomme le geste de sortie, parce qu'il est lu par quelqu'un qui n'a
 * pas le code sous les yeux : déclarer la remplaçante d'abord.
 */
export class LastActiveLegalEntityError extends BusinessError {
  constructor(readonly legalEntityId: string) {
    super(
      "accounting.legal_entity.last_active",
      "Cette entité est la seule en service : l'archiver empêcherait toute " +
        "émission et tout prélèvement. Déclarez d'abord celle qui la remplace.",
    );
  }
}

export class LegalEntityNotFoundError extends ResourceNotFoundError {
  constructor(readonly id: string) {
    super("accounting.legal_entity.not_found", `Aucune entité juridique « ${id} ».`);
  }
}

/** Aucun logo n'est attaché à cette entité — le cas courant, pas une anomalie. */
export class EntityLogoNotFoundError extends ResourceNotFoundError {
  constructor(readonly legalEntityId: string) {
    super(
      "accounting.entity_logo.not_found",
      `Aucun logo pour l'entité juridique « ${legalEntityId} ». ` +
        `Déposez-en un dans Comptabilité › Entités juridiques.`,
    );
  }
}

/**
 * Le logo rangé n'est plus une image que nous savons dessiner.
 *
 * Seul {@link EntityLogo} a pu écrire cet objet, donc ce refus ne peut pas venir
 * d'une saisie : il signale que le bucket et la base ne racontent plus la même
 * chose — une clé écrasée à la main, un objet remplacé hors du produit. C'est
 * une panne, et elle doit se voir plutôt que se rattraper en servant du vide.
 */
export class EntityLogoUnreadableError extends TechnicalError {
  constructor(readonly legalEntityId: string) {
    super(
      "accounting.entity_logo.unreadable",
      `Le logo rangé pour l'entité juridique « ${legalEntityId} » n'est ni un PNG ni un ` +
        `JPEG. Redéposez-le depuis Comptabilité › Entités juridiques, et signalez-le : ` +
        `le fichier a été remplacé en dehors du produit.`,
    );
  }
}

/**
 * L'entité a été modifiée par un autre geste entre sa lecture et son
 * écriture : écrire quand même écraserait ce geste.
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
