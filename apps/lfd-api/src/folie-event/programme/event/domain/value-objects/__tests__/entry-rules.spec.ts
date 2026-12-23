import {
  checkedEntryRules,
  EntryConditionsTooLongError,
  InvalidMinimumAgeError,
  MAX_ENTRY_CONDITIONS,
  NO_ENTRY_RULES,
} from "../entry-rules.js";

const HELD = { minimumAge: 16, entryConditions: { fr: "Tenue correcte" } };

describe("les conditions d'entrée", () => {
  it("un champ absent garde sa valeur, un champ nul l'efface", () => {
    expect(checkedEntryRules({}, HELD)).toEqual(HELD);
    expect(checkedEntryRules({ minimumAge: null, entryConditions: null }, HELD)).toEqual(
      NO_ENTRY_RULES,
    );
    expect(checkedEntryRules({ minimumAge: 18 }, HELD)).toEqual({ ...HELD, minimumAge: 18 });
  });

  it("un texte vide dans toutes les langues n'est pas un texte", () => {
    expect(checkedEntryRules({ entryConditions: { fr: " ", en: "" } }, HELD)).toMatchObject({
      entryConditions: null,
    });
  });

  it.each([1, 99])("%s ans se dit", (minimumAge) => {
    expect(checkedEntryRules({ minimumAge }, NO_ENTRY_RULES).minimumAge).toBe(minimumAge);
  });

  it.each([0, 100, -1, 17.5, Number.NaN])("%s ans se refuse", (minimumAge) => {
    expect(() => checkedEntryRules({ minimumAge }, NO_ENTRY_RULES)).toThrow(InvalidMinimumAgeError);
  });

  it("la limite vaut pour chaque langue", () => {
    const full = "a".repeat(MAX_ENTRY_CONDITIONS);
    expect(checkedEntryRules({ entryConditions: { fr: full } }, NO_ENTRY_RULES)).toMatchObject({
      entryConditions: { fr: full },
    });
    expect(() =>
      checkedEntryRules({ entryConditions: { fr: "a", en: `${full}a` } }, NO_ENTRY_RULES),
    ).toThrow(EntryConditionsTooLongError);
  });
});
