import { CONSENT_TEXT } from "../consent.js";
import {
  MAX_ALLERGY_CHOICES,
  MAX_ALLERGY_NOTE,
  type AllergyDeclaration,
} from "../entities/guest-allergies.js";
import {
  AllergyChoiceNotProposedError,
  InvalidAllergyAnswerError,
  OutdatedConsentError,
} from "../errors/service-errors.js";
import { isPastRetention, RETENTION_DAYS } from "../retention.js";
import { obsoleteData } from "../services/obsolete-data.js";
import { answered, HAZELNUT, MILK, MILK_ENTRY, NUTS } from "./service.fixture.js";

const DAY_MS = 86_400_000;

describe("la réponse d'un convive", () => {
  it("fige le libellé de chaque choix, famille ou allergène", () => {
    expect(answered("a1", { choices: [NUTS, HAZELNUT] }).toPersistence()).toMatchObject({
      guestRef: "a1",
      answer: "declared",
      choices: [
        { ...NUTS, label: "Fruits à coque" },
        { ...HAZELNUT, label: "Noisettes" },
      ],
    });
  });

  it("« aucune » est une réponse, et une précision seule aussi", () => {
    expect(answered("a1", { answer: "none", choices: [] }).toPersistence().answer).toBe("none");
    const noted = answered("a1", { choices: [], note: "  kiwi  " });
    expect(noted.toPersistence()).toMatchObject({ choices: [], note: "kiwi" });
  });

  it("une famille et un allergène de même clé ne sont pas un doublon", () => {
    expect(answered("a1", { choices: [MILK, MILK_ENTRY] }).toPersistence().choices).toHaveLength(2);
  });

  it.each<[string, Partial<AllergyDeclaration>]>([
    ["« aucune » avec un choix", { answer: "none" }],
    ["« aucune » avec une précision", { answer: "none", choices: [], note: "kiwi" }],
    ["déclarée sans rien", { choices: [], note: "   " }],
    ["une précision trop longue", { note: "a".repeat(MAX_ALLERGY_NOTE + 1) }],
    ["un doublon", { choices: [HAZELNUT, HAZELNUT] }],
    [
      "trop de choix",
      {
        choices: Array.from({ length: MAX_ALLERGY_CHOICES + 1 }, (_, index) => ({
          kind: "entry" as const,
          key: String(index),
        })),
      },
    ],
  ])("refuse %s", (_case, over) => {
    expect(() => answered("a1", over)).toThrow(InvalidAllergyAnswerError);
  });

  it("refuse un choix qui n'est plus proposé, sans le nommer", () => {
    const gone = () => answered("a1", { choices: [{ kind: "entry", key: "lupin" }] });
    expect(gone).toThrow(AllergyChoiceNotProposedError);
    expect(gone).not.toThrow(/lupin/u);
  });

  it("refuse un accord donné sur un autre texte", () => {
    expect(() => answered("a1", { consentVersion: "older" })).toThrow(OutdatedConsentError);
  });

  it("n'est plus celle du convive dès qu'une autre personne prend sa place", () => {
    const answer = answered("a1", {}, 3);
    expect(answer.isOf({ ref: "a1", personRev: 3 })).toBe(true);
    expect(answer.isOf({ ref: "a1", personRev: 4 })).toBe(false);
    expect(answer.isOf({ ref: "a2", personRev: 3 })).toBe(false);
  });

  it("se répète quand la même personne dit la même chose, dans n'importe quel ordre", () => {
    const first = answered("a1", { choices: [NUTS, HAZELNUT] });
    expect(first.repeats(answered("a1", { choices: [HAZELNUT, NUTS] }))).toBe(true);
    expect(first.repeats(answered("a1", { choices: [NUTS] }))).toBe(false);
    expect(first.repeats(answered("a1", { choices: [NUTS, HAZELNUT], note: "kiwi" }))).toBe(false);
    expect(first.repeats(answered("a1", { choices: [NUTS, HAZELNUT] }, 1))).toBe(false);
  });
});

describe("ce qui se garde", () => {
  it("jusqu'à l'échéance que le texte d'accord annonce, pas un instant de plus", () => {
    const now = new Date();
    const ended = (ms: number) => new Date(now.getTime() - ms);
    expect(isPastRetention(ended(RETENTION_DAYS * DAY_MS - 1), now)).toBe(false);
    expect(isPastRetention(ended(RETENTION_DAYS * DAY_MS), now)).toBe(true);
    expect(CONSENT_TEXT).toContain(`${String(RETENTION_DAYS)} jours`);
  });

  it("ni la réponse d'un mort ou d'un remplacé, ni la célébration d'une réservation morte", () => {
    const guest = (ref: string, personRev: number) => ({
      ref,
      name: null,
      categoryId: "entry",
      personRev,
    });
    const live = [{ ref: "a", name: "A", guests: [guest("a1", 0), guest("a2", 1)] }];
    const held = {
      answers: [
        { guestRef: "a1", personRev: 0 },
        { guestRef: "a2", personRev: 0 },
        { guestRef: "dead", personRev: 0 },
      ],
      bookingRefs: ["a", "b"],
    };
    expect(obsoleteData(held, live)).toEqual({
      answers: [
        { guestRef: "a2", personRev: 0 },
        { guestRef: "dead", personRev: 0 },
      ],
      bookingRefs: ["b"],
    });
  });
});
