import type { GuestAllergies } from "../entities/guest-allergies.js";
import { GuestAllergies as Answers, type AllergyDeclaration } from "../entities/guest-allergies.js";
import { CONSENT_VERSION } from "../consent.js";
import { AllergyMenu } from "../value-objects/allergy-menu.js";

export const EVENING = { type: "session", id: "s1" };
export const NUTS = { kind: "category", key: "tree_nuts" } as const;
export const HAZELNUT = { kind: "entry", key: "hazelnut" } as const;
export const MILK = { kind: "category", key: "milk" } as const;
export const MILK_ENTRY = { kind: "entry", key: "milk" } as const;

export const MENU = new AllergyMenu([
  {
    key: "tree_nuts",
    label: "Fruits à coque",
    entries: [{ code: "hazelnut", label: "Noisettes" }],
  },
  { key: "milk", label: "Lait", entries: [{ code: "milk", label: "Lait" }] },
]);

export function declaration(over: Partial<AllergyDeclaration> = {}): AllergyDeclaration {
  return {
    answer: "declared",
    choices: [HAZELNUT],
    note: "",
    consentVersion: CONSENT_VERSION,
    ...over,
  };
}

export function answered(
  ref: string,
  over: Partial<AllergyDeclaration> = {},
  personRev = 0,
): GuestAllergies {
  return Answers.record(EVENING, { ref, personRev }, declaration(over), MENU, new Date());
}
