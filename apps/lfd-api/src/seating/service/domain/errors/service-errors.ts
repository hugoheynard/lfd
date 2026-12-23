import {
  BusinessError,
  DomainError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * 🔴 Aucun de ces refus ne cite un allergène, une précision ou un nom : un
 * message se journalise, s'affiche et se copie dans une demande d'aide.
 */
export class InvalidAllergyAnswerError extends DomainError {
  constructor(reason: string) {
    super("seating.allergies.invalid", reason);
  }
}

/** Un des choix n'est pas, ou n'est plus, dans la liste proposée. */
export class AllergyChoiceNotProposedError extends DomainError {
  constructor() {
    super(
      "seating.allergies.choice_not_proposed",
      "Un des allergènes choisis n'est plus proposé : rechargez la liste, et écrivez-le en précision si le convive y est allergique.",
    );
  }
}

/** Le convive a donné son accord sur un texte qui n'est plus le bon. */
export class OutdatedConsentError extends BusinessError {
  constructor() {
    super(
      "seating.allergies.consent_outdated",
      "Le texte d'accord a changé : rechargez la page, lisez le nouveau texte au convive, puis enregistrez.",
    );
  }
}

/** On ne recueille pas une donnée de santé sans repas à préparer. */
export class NoMealServedError extends BusinessError {
  constructor() {
    super(
      "seating.allergies.no_meal",
      "Cette soirée ne sert pas de repas : ses convives n'ont pas d'allergie à déclarer. Si un repas est servi, cochez « On sert un repas » dans les réglages du plan.",
    );
  }
}

export class InvalidCelebrationError extends DomainError {
  constructor(reason: string) {
    super("seating.celebration.invalid", reason);
  }
}

/** Aucune application branchée ne répond de ce type : on ne sait pas qui vit, donc on n'efface pas. */
export class UnservedSubjectTypeError extends TechnicalError {
  constructor(type: string) {
    super(
      "seating.service.subject_type_unserved",
      `Aucune application du plan de table ne répond de « ${type} » : rien n'a été effacé pour ses sujets.`,
    );
  }
}

/** Des sujets n'ont pas pu être vérifiés : leurs données sont restées, et il faut le savoir. */
export class IncompleteServiceSweepError extends TechnicalError {
  constructor(failed: number, cause: unknown) {
    super(
      "seating.service.sweep_incomplete",
      `L'effacement des allergies et des célébrations a échoué pour ${String(failed)} sujet(s) : rien n'y a été effacé.`,
      cause,
    );
  }
}
