import type { MailDocumentViolation } from "@lfd/mail-blocks";

import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../platform/shared/errors/app-error.js";

/** L'e-mail demandé n'est pas au registre de cette version. */
export class UnknownMailTemplateError extends ResourceNotFoundError {
  constructor(template: string) {
    super(
      "MAIL_TEMPLATE_UNKNOWN",
      `L'e-mail « ${template} » n'existe pas dans cette version : il a été retiré ou renommé. Revenez à la liste des e-mails pour l'ouvrir de nouveau.`,
    );
  }
}

/**
 * Le document refusé par les règles du paquet (`validateMailDocument`,
 * `validateMailDocumentForPublication`). Le message reprend chaque refus,
 * écrit pour l'équipe ; la liste reste lisible par l'écran.
 */
export class MailDocumentRefusedError extends DomainError {
  constructor(
    template: string,
    gesture: "enregistré" | "publié" | "prévisualisé",
    readonly violations: readonly MailDocumentViolation[],
  ) {
    super(
      "MAIL_DOCUMENT_REFUSED",
      `L'arrangement de l'e-mail « ${template} » ne peut pas être ${gesture} : ${violations
        .map((violation) => violation.message)
        .join(" ")}`,
    );
  }
}

/** Quelqu'un a écrit ce document depuis que l'écran l'a lu. */
export class MailDocumentChangedError extends BusinessError {
  constructor(template: string) {
    super(
      "MAIL_DOCUMENT_CHANGED",
      `L'arrangement de l'e-mail « ${template} » a été modifié par quelqu'un d'autre pendant que vous l'aviez ouvert. Rechargez l'éditeur pour voir sa version, puis refaites votre modification.`,
    );
  }
}

/** « Publier » sans brouillon d'arrangement ni phrase en attente pour cet e-mail. */
export class NothingToPublishForMailError extends BusinessError {
  constructor(template: string) {
    super(
      "MAIL_DOCUMENT_NOTHING_TO_PUBLISH",
      `Rien n'attend d'être publié pour l'e-mail « ${template} » : déplacez un bloc, ajoutez-en un ou réécrivez une phrase avant de publier.`,
    );
  }
}

/** « Revenir au modèle d'origine » sur un e-mail qui y est déjà. */
export class NothingToRevertError extends BusinessError {
  constructor(template: string) {
    super(
      "MAIL_DOCUMENT_NOTHING_TO_REVERT",
      `L'e-mail « ${template} » part déjà dans son arrangement d'origine, sans brouillon : il n'y a rien à retirer.`,
    );
  }
}

/**
 * Un document rangé n'a plus la forme d'un document : écrit par un code plus
 * récent, ou touché à la main. L'éditeur ne peut pas le rouvrir.
 */
export class StoredMailDocumentUnreadableError extends TechnicalError {
  constructor(template: string) {
    super(
      "MAIL_DOCUMENT_UNREADABLE",
      `L'arrangement rangé de l'e-mail « ${template} » est illisible par cette version de l'API. L'e-mail part dans l'ordre du code en attendant ; prévenez l'équipe technique avant toute modification.`,
    );
  }
}

/** Le cas demandé à l'aperçu n'est pas un cas de cet e-mail. */
export class UnknownMailCaseError extends ResourceNotFoundError {
  constructor(template: string, caseId: string) {
    super(
      "MAIL_CASE_UNKNOWN",
      `L'e-mail « ${template} » n'a pas de cas « ${caseId} » dans cette version. Rechargez l'éditeur et choisissez un cas dans sa liste.`,
    );
  }
}

/**
 * Une situation (retrait ou livraison) demandée pour un e-mail dont aucun
 * bloc ne dépend du mode de retrait (§ 24, 2026-11-07).
 */
export class MailSituationNotSettableError extends DomainError {
  constructor(template: string) {
    super(
      "MAIL_SITUATION_NOT_SETTABLE",
      `L'e-mail « ${template} » s'affiche de la même façon pour un retrait et pour une livraison : son aperçu ne se règle pas sur une situation. Rechargez l'éditeur, qui ne propose ce réglage que pour les e-mails concernés.`,
    );
  }
}

/**
 * Désigne une image d'un document pour l'équipe : son rang, et son texte de
 * remplacement en français s'il en a un — l'identifiant d'un bloc ne dit rien
 * à qui n'a pas le code sous les yeux.
 */
export interface MailDocumentImageRef {
  readonly blockId: string;
  readonly rank: number;
  readonly label: string | null;
}

function imageNamed(image: MailDocumentImageRef): string {
  const rank = image.rank === 1 ? "1ʳᵉ" : `${String(image.rank)}ᵉ`;
  return image.label === null ? `la ${rank} image` : `la ${rank} image (« ${image.label} »)`;
}

/** Le geste qui copie les images : le refus dit ce qui n'est pas parti, et quoi refaire. */
export type MailDocumentImageGesture = "publication" | "trial";

const GESTURE_WORDS: Readonly<
  Record<MailDocumentImageGesture, { readonly undone: string; readonly again: string }>
> = {
  publication: { undone: "n'a pas été publié", again: "publiez de nouveau" },
  trial: { undone: "n'est pas parti en essai", again: "renvoyez l'essai" },
};

/**
 * Une image du document n'a pas pu être copiée pour une raison qui tient à
 * l'image (origine non admise, trop lourde, pas une image) : le geste est
 * refusé, rien n'est publié ni envoyé. Le message reprend celui de la copie.
 */
export class MailDocumentImageRefusedError extends DomainError {
  constructor(
    template: string,
    readonly image: MailDocumentImageRef,
    cause: Error,
    gesture: MailDocumentImageGesture = "publication",
  ) {
    super(
      "MAIL_DOCUMENT_IMAGE_REFUSED",
      `L'e-mail « ${template} » ${GESTURE_WORDS[gesture].undone} : ${imageNamed(image)} ne peut pas être copiée. ${cause.message} Remplacez-la dans le bloc, puis ${GESTURE_WORDS[gesture].again}.`,
      cause,
    );
  }
}

/**
 * Une image du document n'a pas pu être copiée pour une raison technique
 * (téléchargement, stockage non configuré ou indisponible) : rien n'est
 * publié ni envoyé, et un nouvel essai peut réussir.
 */
export class MailDocumentImageUnavailableError extends TechnicalError {
  constructor(
    template: string,
    readonly image: MailDocumentImageRef,
    cause: Error,
    gesture: MailDocumentImageGesture = "publication",
  ) {
    super(
      "MAIL_DOCUMENT_IMAGE_UNAVAILABLE",
      `L'e-mail « ${template} » ${GESTURE_WORDS[gesture].undone} : ${imageNamed(image)} n'a pas pu être copiée. ${cause.message} Réessayez ; si l'échec persiste, prévenez l'équipe technique.`,
      cause,
    );
  }
}

/**
 * Une image du brouillon arrive à la publication sans sa copie : la version
 * publiée pointerait vers la médiathèque, et casserait le jour où l'image y
 * serait retirée. Ne survient que si le brouillon a changé entre la copie et
 * la publication.
 */
export class MailDocumentImageNotCopiedError extends BusinessError {
  constructor(template: string) {
    super(
      "MAIL_DOCUMENT_IMAGE_NOT_COPIED",
      `L'e-mail « ${template} » n'a pas été publié : une de ses images a changé pendant la publication. Rechargez l'éditeur, puis publiez de nouveau.`,
    );
  }
}

/**
 * Le gabarit d'un e-mail n'a pas posé la coquille commune : l'éditeur n'a
 * aucun bloc à montrer (S5f). Un défaut du code, pas de l'équipe.
 */
export class MailTemplateWithoutLayoutError extends TechnicalError {
  constructor(template: string) {
    super(
      "MAIL_TEMPLATE_WITHOUT_LAYOUT",
      `L'e-mail « ${template} » ne passe pas par la mise en page commune : l'éditeur ne peut pas le découper en blocs. Ouvrez l'aperçu fidèle pour le voir, et signalez-le à l'équipe technique.`,
    );
  }
}
