import type {
  RecordSeatingAllergiesPayload,
  SeatingAllergiesView,
  SeatingAllergyChoiceRef,
  SeatingAllergyChoiceView,
  SeatingAllergyOptionsView,
  SeatingAllergyOptionView,
} from "@lfd/backoffice-contracts";

export interface AllergyDraft {
  /** `null` : rien de choisi. « Aucune » ne se présume jamais. */
  readonly answer: RecordSeatingAllergiesPayload["answer"] | null;
  readonly choices: readonly SeatingAllergyChoiceRef[];
  readonly note: string;
  readonly consent: boolean;
}

/** Reprend la réponse tenue, mais jamais l'accord : il se redemande à chaque saisie. */
export function draftFrom(held: SeatingAllergiesView): AllergyDraft {
  return {
    answer: held.answer === "unanswered" ? null : held.answer,
    choices: held.choices.map(({ kind, key }) => ({ kind, key })),
    note: held.note,
    consent: false,
  };
}

export function holds(
  choices: readonly SeatingAllergyChoiceRef[],
  { kind, key }: SeatingAllergyChoiceRef,
): boolean {
  return choices.some((held) => held.kind === kind && held.key === key);
}

/** Cocher une famille décoche ses éléments : elle les contient tous. */
export function toggled(
  choices: readonly SeatingAllergyChoiceRef[],
  choice: SeatingAllergyChoiceRef,
  checked: boolean,
  family?: SeatingAllergyOptionView,
): readonly SeatingAllergyChoiceRef[] {
  const covered = new Set(checked ? (family?.entries ?? []).map(({ code }) => code) : []);
  const others = choices.filter(
    ({ kind, key }) =>
      !(kind === choice.kind && key === choice.key) && !(kind === "entry" && covered.has(key)),
  );
  return checked ? [...others, { kind: choice.kind, key: choice.key }] : others;
}

/** Les choix tenus que la liste ne propose plus : on les montre, on ne les perd pas. */
export function retiredChoices(
  held: SeatingAllergiesView,
  { categories }: SeatingAllergyOptionsView,
): readonly SeatingAllergyChoiceView[] {
  const families = new Set(categories.map(({ key }) => key));
  const entries = new Set(categories.flatMap((family) => family.entries.map(({ code }) => code)));
  return held.choices.filter(
    ({ kind, key }) => !(kind === "category" ? families : entries).has(key),
  );
}

/** `null` : pas encore envoyable. */
export function allergiesPayloadOf(
  { answer, choices, note, consent }: AllergyDraft,
  consentVersion: string,
): RecordSeatingAllergiesPayload | null {
  if (answer === null || !consent) {
    return null;
  }
  if (answer === "none") {
    return { answer, choices: [], note: "", consentGiven: true, consentVersion };
  }
  const text = note.trim();
  return choices.length === 0 && text === ""
    ? null
    : { answer, choices, note: text, consentGiven: true, consentVersion };
}
