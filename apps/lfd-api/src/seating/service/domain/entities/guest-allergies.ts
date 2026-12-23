import type { SeatingRef } from "../../../channels/subjects/index.js";
import { CONSENT_VERSION } from "../consent.js";
import {
  AllergyChoiceNotProposedError,
  InvalidAllergyAnswerError,
  OutdatedConsentError,
} from "../errors/service-errors.js";
import {
  choiceId,
  type AllergyChoice,
  type AllergyChoiceRef,
  type AllergyMenu,
} from "../value-objects/allergy-menu.js";

export const MAX_ALLERGY_CHOICES = 40;
export const MAX_ALLERGY_NOTE = 500;

export type GivenAnswer = "none" | "declared";

/** Ce que le convive dit, tel que l'équipe le saisit. */
export interface AllergyDeclaration {
  readonly answer: GivenAnswer;
  readonly choices: readonly AllergyChoiceRef[];
  readonly note: string;
  /** La version du texte d'accord qu'on lui a lu. */
  readonly consentVersion: string;
}

/** Qui répond : le convive, et la personne qu'il est à cet instant. */
export interface AnsweringGuest {
  readonly ref: string;
  readonly personRev: number;
}

export interface GuestAllergiesSnapshot {
  readonly subject: SeatingRef;
  readonly guestRef: string;
  readonly personRev: number;
  readonly answer: GivenAnswer;
  readonly choices: readonly AllergyChoice[];
  readonly note: string;
  readonly consentVersion: string;
  readonly answeredAt: Date;
}

/**
 * 🔴 **La réponse d'un convive sur ses allergies**, une donnée de santé
 * (`plan-de-table.md`, § 5 et § 11). Sans réponse, il n'y en a pas : « sans
 * réponse » ne se confond jamais avec « aucune ».
 *
 * Elle est celle d'UNE personne : elle garde le numéro qu'elle a lu, et ne vaut
 * plus dès qu'il avance. Chaque libellé est figé, pour rester lisible si la
 * liste change.
 */
export class GuestAllergies {
  private constructor(private readonly state: GuestAllergiesSnapshot) {}

  /**
   * @throws {OutdatedConsentError} l'accord porte sur un autre texte.
   * @throws {InvalidAllergyAnswerError}
   * @throws {AllergyChoiceNotProposedError}
   */
  static record(
    subject: SeatingRef,
    guest: AnsweringGuest,
    declaration: AllergyDeclaration,
    menu: AllergyMenu,
    at: Date,
  ): GuestAllergies {
    if (declaration.consentVersion !== CONSENT_VERSION) {
      throw new OutdatedConsentError();
    }
    const note = declaration.note.trim();
    assertConsistent(declaration.answer, declaration.choices, note);
    return new GuestAllergies({
      subject,
      guestRef: guest.ref,
      personRev: guest.personRev,
      answer: declaration.answer,
      choices: declaration.choices.map((ref) => labelled(ref, menu)),
      note,
      consentVersion: declaration.consentVersion,
      answeredAt: at,
    });
  }

  static rehydrate(snapshot: GuestAllergiesSnapshot): GuestAllergies {
    return new GuestAllergies(snapshot);
  }

  get guestRef(): string {
    return this.state.guestRef;
  }

  /** `false` : une autre personne a pris la place depuis, la réponse n'est pas la sienne. */
  isOf(guest: AnsweringGuest): boolean {
    return this.state.guestRef === guest.ref && this.state.personRev === guest.personRev;
  }

  /**
   * La réponse, au sujet qui remplace le sien. `null` : la place a changé de
   * personne depuis, et la réponse n'est pas celle de la nouvelle.
   */
  carriedTo(subject: SeatingRef, guest: AnsweringGuest): GuestAllergies | null {
    return this.state.personRev === guest.personRev
      ? new GuestAllergies({
          ...this.state,
          subject,
          guestRef: guest.ref,
          personRev: guest.personRev,
        })
      : null;
  }

  /** La même réponse de la même personne : l'enregistrer de nouveau ne changerait que sa date. */
  repeats(other: GuestAllergies): boolean {
    const [mine, theirs] = [this.state, other.state];
    return (
      this.isOf({ ref: theirs.guestRef, personRev: theirs.personRev }) &&
      mine.answer === theirs.answer &&
      mine.note === theirs.note &&
      mine.consentVersion === theirs.consentVersion &&
      choiceKeys(mine.choices) === choiceKeys(theirs.choices)
    );
  }

  toPersistence(): GuestAllergiesSnapshot {
    return this.state;
  }
}

function assertConsistent(
  answer: GivenAnswer,
  choices: readonly AllergyChoiceRef[],
  note: string,
): void {
  if (answer === "none" && (choices.length > 0 || note !== "")) {
    throw new InvalidAllergyAnswerError(
      "« Aucune allergie » ne porte ni choix ni précision : effacez-les, ou choisissez « une ou plusieurs ».",
    );
  }
  if (answer === "declared" && choices.length === 0 && note === "") {
    throw new InvalidAllergyAnswerError(
      "Choisissez au moins un allergène, ou écrivez une précision. Si le convive n'en a pas, choisissez « aucune allergie ».",
    );
  }
  if (note.length > MAX_ALLERGY_NOTE) {
    throw new InvalidAllergyAnswerError(
      `La précision tient en ${String(MAX_ALLERGY_NOTE)} caractères au plus.`,
    );
  }
  if (choices.length > MAX_ALLERGY_CHOICES) {
    throw new InvalidAllergyAnswerError(
      `Choisissez ${String(MAX_ALLERGY_CHOICES)} allergènes au plus : cochez une famille entière si besoin.`,
    );
  }
  if (new Set(choices.map(choiceId)).size < choices.length) {
    throw new InvalidAllergyAnswerError("Le même allergène est choisi deux fois : gardez-en un.");
  }
}

function labelled(ref: AllergyChoiceRef, menu: AllergyMenu): AllergyChoice {
  const label = menu.labelOf(ref);
  if (label === null) {
    throw new AllergyChoiceNotProposedError();
  }
  return { kind: ref.kind, key: ref.key, label };
}

/** L'ordre des cases cochées ne fait pas une autre réponse. */
function choiceKeys(choices: readonly AllergyChoiceRef[]): string {
  return choices.map(choiceId).sort().join("\n");
}
