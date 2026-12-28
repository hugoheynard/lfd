import type { SeatingAllergiesView, SeatingAllergyOptionsView } from "@lfd/backoffice-contracts";

import { allergiesPayloadOf, draftFrom, retiredChoices, toggled } from "../allergy-draft";

const NUTS = {
  key: "nuts",
  label: "Fruits à coque",
  entries: [
    { code: "hazelnut", label: "Noisettes" },
    { code: "walnut", label: "Noix" },
  ],
};
const OPTIONS: SeatingAllergyOptionsView = {
  categories: [NUTS, { key: "milk", label: "Lait", entries: [] }],
  consentText: "",
  consentVersion: "v1",
};
const HAZELNUT = { kind: "entry", key: "hazelnut" } as const;
const MILK = { kind: "category", key: "milk" } as const;
const FAMILY = { kind: "category", key: "nuts" } as const;
const held = (change: Partial<SeatingAllergiesView> = {}): SeatingAllergiesView => ({
  answer: "unanswered",
  choices: [],
  note: "",
  answeredAt: null,
  ...change,
});

describe("la saisie d’une réponse", () => {
  it("ne présume rien : ni réponse, ni accord, même déjà donné", () => {
    expect(draftFrom(held())).toMatchObject({ answer: null, consent: false });
    expect(draftFrom(held({ answer: "none" }))).toMatchObject({ answer: "none", consent: false });
  });

  it("une famille cochée absorbe ses éléments, et eux seuls", () => {
    expect(toggled([HAZELNUT, MILK], FAMILY, true, NUTS)).toEqual([MILK, FAMILY]);
    expect(toggled([MILK, FAMILY], FAMILY, false, NUTS)).toEqual([MILK]);
  });

  it("montre un choix que la liste ne propose plus", () => {
    const sesame = { kind: "entry", key: "old", label: "Ancien" } as const;
    const answer = held({
      answer: "declared",
      choices: [sesame, { ...HAZELNUT, label: "Noisettes" }],
    });
    expect(retiredChoices(answer, OPTIONS)).toEqual([sesame]);
  });

  it("ne part qu’avec un accord, et avec quelque chose à dire", () => {
    const draft = { answer: "declared", choices: [], note: " ", consent: true } as const;
    expect(allergiesPayloadOf({ ...draft, answer: null }, "v1")).toBeNull();
    expect(allergiesPayloadOf(draft, "v1")).toBeNull();
    expect(allergiesPayloadOf({ ...draft, choices: [MILK], consent: false }, "v1")).toBeNull();
    expect(allergiesPayloadOf({ ...draft, note: " kiwi " }, "v1")).toEqual({
      answer: "declared",
      choices: [],
      note: "kiwi",
      consentGiven: true,
      consentVersion: "v1",
    });
  });

  it("« aucune » n’emporte pas ce qui était coché avant", () => {
    const draft = { answer: "none", choices: [MILK], note: "x", consent: true } as const;
    expect(allergiesPayloadOf(draft, "v1")).toMatchObject({ choices: [], note: "" });
  });
});
