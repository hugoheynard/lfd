import { DomainError } from "../../../../../platform/shared/errors/app-error.js";
import {
  FOLIE_EVENT_LANGUAGES,
  optionalText,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";

const MAX_AGE = 99;
export const MAX_ENTRY_CONDITIONS = 2000;

export class InvalidMinimumAgeError extends DomainError {
  constructor() {
    super(
      "folie_event.event.minimum_age_invalid",
      `L'âge minimum est un nombre entier de 1 à ${String(MAX_AGE)} ; laissez-le vide pour n'en annoncer aucun.`,
    );
  }
}

export class EntryConditionsTooLongError extends DomainError {
  constructor() {
    super(
      "folie_event.event.entry_conditions_too_long",
      `Les conditions d'entrée tiennent en ${String(MAX_ENTRY_CONDITIONS)} caractères par langue au plus.`,
    );
  }
}

/** Ce que l'équipe saisit. Un champ absent garde la valeur en place. */
export interface EntryRulesInput {
  readonly minimumAge?: number | null | undefined;
  readonly entryConditions?: LocalizedInput | null | undefined;
}

/**
 * **Qui peut entrer, et à quelles conditions** : annoncé au public, jamais
 * vérifié par la vente — c'est la porte qui contrôle.
 */
export interface EntryRules {
  readonly minimumAge: number | null;
  readonly entryConditions: LocalizedText | null;
}

export const NO_ENTRY_RULES: EntryRules = { minimumAge: null, entryConditions: null };

/**
 * @throws {InvalidMinimumAgeError} hors de 1 à 99, ou pas entier.
 * @throws {EntryConditionsTooLongError} une langue dépasse la limite.
 */
export function checkedEntryRules(
  { minimumAge, entryConditions }: EntryRulesInput,
  held: EntryRules,
): EntryRules {
  return {
    minimumAge: minimumAge === undefined ? held.minimumAge : checkedAge(minimumAge),
    entryConditions:
      entryConditions === undefined ? held.entryConditions : checkedConditions(entryConditions),
  };
}

function checkedAge(value: number | null): number | null {
  if (value !== null && (!Number.isInteger(value) || value < 1 || value > MAX_AGE)) {
    throw new InvalidMinimumAgeError();
  }
  return value;
}

function checkedConditions(input: LocalizedInput | null): LocalizedText | null {
  const text = optionalText("conditions d'entrée", input);
  if (FOLIE_EVENT_LANGUAGES.all.some((l) => (text?.[l] ?? "").length > MAX_ENTRY_CONDITIONS)) {
    throw new EntryConditionsTooLongError();
  }
  return text;
}
