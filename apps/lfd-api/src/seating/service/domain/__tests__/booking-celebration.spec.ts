import {
  BookingCelebration,
  MAX_CELEBRATION_NOTE,
  type CelebrationDetails,
} from "../entities/booking-celebration.js";
import { InvalidCelebrationError } from "../errors/service-errors.js";
import { EVENING } from "./service.fixture.js";

const BOOKING = { ref: "a", guests: [{ ref: "a1" }, { ref: "a2" }] };

const celebrated = (over: Partial<CelebrationDetails> = {}) =>
  BookingCelebration.record(EVENING, BOOKING, {
    kind: "birthday",
    note: "",
    guestRef: "a1",
    surprise: false,
    ...over,
  });

describe("la célébration d'une réservation", () => {
  it("garde ce qui est fêté, et sa note sans espaces autour", () => {
    expect(celebrated({ note: "  40 ans ", surprise: true }).toPersistence()).toEqual({
      subject: EVENING,
      bookingRef: "a",
      kind: "birthday",
      note: "40 ans",
      guestRef: "a1",
      surprise: true,
    });
  });

  it.each<[string, Partial<CelebrationDetails>]>([
    ["une autre occasion sans note", { kind: "other", note: "  " }],
    ["une note trop longue", { note: "a".repeat(MAX_CELEBRATION_NOTE + 1) }],
    ["un fêté d'une autre réservation", { guestRef: "b1" }],
  ])("refuse %s", (_case, over) => {
    expect(() => celebrated(over)).toThrow(InvalidCelebrationError);
  });

  it("le billet du fêté mort, elle reste, sans personne", () => {
    expect(celebrated().celebratedIn(BOOKING)).toBe("a1");
    expect(celebrated().celebratedIn({ ref: "a", guests: [{ ref: "a2" }] })).toBeNull();
  });

  it("se répète à l'identique, pas quand un détail change", () => {
    expect(celebrated().repeats(celebrated())).toBe(true);
    expect(celebrated().repeats(celebrated({ surprise: true }))).toBe(false);
    expect(celebrated().repeats(celebrated({ guestRef: null }))).toBe(false);
  });
});
