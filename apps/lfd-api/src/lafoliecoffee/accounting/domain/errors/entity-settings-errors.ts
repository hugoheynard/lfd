import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Une entité juridique existe sans sa ligne de **facturation**
 * (`invoice_issuer`).
 *
 * Inatteignable par le produit : la déclaration d'une entité crée ses
 * réglages dans la même transaction, et la migration les a copiés pour les
 * entités existantes. La rencontrer veut dire qu'une ligne a été écrite ou
 * retirée en dehors du produit ; on refuse plutôt que d'inventer un préfixe ou
 * des mentions.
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
 * Une entité juridique existe sans sa ligne de **réglages du prélèvement**
 * (`entity_collection_settings`). Même cause et même refus que
 * {@link InvoiceIssuerMissingError}.
 */
export class EntityCollectionSettingsMissingError extends TechnicalError {
  constructor(readonly legalEntityId: string) {
    super(
      "accounting.entity_collection_settings.missing",
      `Réglages de prélèvement absents pour l'entité juridique « ${legalEntityId} » ` +
        `(pré-notification, calendrier, mandats). Rien n'a été modifié : signalez-le à ` +
        `l'équipe technique, la ligne doit être recréée en base.`,
    );
  }
}

/**
 * Les réglages de l'entité ont été modifiés par un autre geste entre leur
 * lecture et leur écriture : écrire quand même écraserait ce geste. Code et
 * message sont ceux de la société : l'écran ne distingue pas les deux.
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

/** Un fichier téléchargé attend qu'on dise s'il est parti : on ne change pas de procédure. */
export class ProcedureModeBlockedError extends BusinessError {
  constructor(readonly batches: readonly string[]) {
    super(
      "accounting.entity_collection_settings.procedure_mode_blocked",
      `Un fichier de prélèvement a été téléchargé et n'est ni marqué envoyé ni annulé : ${batches.join(", ")}. ` +
        "Ouvrir sa procédure : s'il est à la banque, « J'ai déposé le fichier dans CENET » ; sinon, annuler le lot. " +
        "Changer de procédure ensuite.",
    );
  }
}
