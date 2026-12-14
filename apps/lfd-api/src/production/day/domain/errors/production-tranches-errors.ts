import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des **tranches de production** (Réglages › Production, plan
 * `documentation/fournil/le-previsionnel.md`, §4). Lus par qui
 * règle l'écran : chacun nomme le cas et ce qu'il faut faire.
 */

/** Une heure fixe qui n'est pas `HH:mm` sur 24 h. */
export class InvalidTrancheTimeError extends DomainError {
  constructor(raw: string) {
    super(
      "production.tranches.invalid_time",
      `La tranche « ${raw} » n'est pas une heure : saisissez-la au format HH:mm, entre 00:00 et 23:59.`,
    );
  }
}

/** La même heure deux fois. */
export class DuplicateTrancheError extends DomainError {
  constructor(time: string) {
    super(
      "production.tranches.duplicate",
      `La tranche ${time} est saisie deux fois : retirez l'une des deux lignes, puis enregistrez.`,
    );
  }
}

/** Plus d'heures que la borne. */
export class TooManyTranchesError extends DomainError {
  constructor(count: number, max: number) {
    super(
      "production.tranches.too_many",
      `${count} tranches fixes sont saisies, au plus ${max} sont admises : retirez-en ${count - max} avant d'enregistrer.`,
    );
  }
}

/** Un mode inconnu — ni fixe, ni calculé. */
export class UnknownTrancheModeError extends DomainError {
  constructor(raw: string) {
    super(
      "production.tranches.unknown_mode",
      `Le mode de tranches « ${raw} » n'existe pas : choisissez « Fixes », « Calculées » ou « Vagues ».`,
    );
  }
}

/** Le mode fixe sans aucune heure : une seule tranche, sans heure de sortie. */
export class EmptyFixedTranchesError extends DomainError {
  constructor() {
    super(
      "production.tranches.empty_fixed",
      "Les tranches fixes demandent au moins une heure : ajoutez-en une, ou choisissez « Calculées ».",
    );
  }
}

/** Une vague sans nom, ou au nom trop long pour une en-tête d'atelier. */
export class InvalidWaveLabelError extends DomainError {
  constructor(label: string, max: number) {
    super(
      "production.waves.invalid_label",
      label === ""
        ? "Une vague n'a pas de nom : nommez-la (par exemple « Matin »), ou retirez la ligne."
        : `Le nom de vague « ${label} » dépasse ${max} caractères : raccourcissez-le, puis enregistrez.`,
    );
  }
}

/** Le même nom pour deux vagues. */
export class DuplicateWaveLabelError extends DomainError {
  constructor(label: string) {
    super(
      "production.waves.duplicate_label",
      `Deux vagues s'appellent « ${label} » : renommez l'une des deux, puis enregistrez.`,
    );
  }
}

/** L'heure de début d'une vague qui n'est pas `HH:mm`. */
export class InvalidWaveStartError extends DomainError {
  constructor(label: string, raw: string) {
    super(
      "production.waves.invalid_start",
      `La vague « ${label} » commence à « ${raw} », qui n'est pas une heure : saisissez-la au format HH:mm, entre 00:00 et 23:59.`,
    );
  }
}

/** Deux vagues qui commencent à la même heure. */
export class DuplicateWaveStartError extends DomainError {
  constructor(time: string) {
    super(
      "production.waves.duplicate_start",
      `Deux vagues commencent à ${time} : changez l'heure de l'une des deux, puis enregistrez.`,
    );
  }
}

/** Plus de vagues que la borne. */
export class TooManyWavesError extends DomainError {
  constructor(count: number, max: number) {
    super(
      "production.waves.too_many",
      `${count} vagues sont saisies, au plus ${max} sont admises : retirez-en ${count - max} avant d'enregistrer.`,
    );
  }
}

/** Le mode vagues sans aucune vague. */
export class EmptyWavesError extends DomainError {
  constructor() {
    super(
      "production.waves.empty",
      "Le mode « Vagues » demande au moins une vague : ajoutez-en une (un nom et une heure de début), ou choisissez un autre mode.",
    );
  }
}
