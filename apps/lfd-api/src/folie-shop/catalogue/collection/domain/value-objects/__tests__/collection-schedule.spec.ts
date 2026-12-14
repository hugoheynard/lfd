import { InvalidCollectionScheduleError } from "../../errors/collection-errors.js";
import { CollectionSchedule } from "../collection-schedule.js";

/** Des instants comparés entre eux seulement. */
const START = new Date(0);
const END = new Date(START.getTime() + 60_000);

describe("CollectionSchedule", () => {
  it("accepte deux bords ouverts, un seul, ou une fin après le début", () => {
    expect(CollectionSchedule.of(null, null).equals(CollectionSchedule.ALWAYS)).toBe(true);
    expect(CollectionSchedule.of(START, null).startsAt).toBe(START);
    expect(CollectionSchedule.of(null, END).endsAt).toBe(END);
    expect(CollectionSchedule.of(START, END).endsAt).toBe(END);
  });

  it("refuse une fin au début ou avant", () => {
    expect(() => CollectionSchedule.of(START, START)).toThrow(InvalidCollectionScheduleError);
    expect(() => CollectionSchedule.of(END, START)).toThrow(InvalidCollectionScheduleError);
  });

  it("refuse un bord qui n'est pas un instant, plutôt qu'une erreur brute plus loin", () => {
    const valid = new Date(0);
    expect(() => CollectionSchedule.of(new Date(Number.NaN), null)).toThrow(
      InvalidCollectionScheduleError,
    );
    expect(() => CollectionSchedule.of(valid, new Date(Number.NaN))).toThrow(
      InvalidCollectionScheduleError,
    );
  });

  it("compare par instant, pas par objet", () => {
    expect(
      CollectionSchedule.of(START, END).equals(
        CollectionSchedule.of(new Date(START.getTime()), new Date(END.getTime())),
      ),
    ).toBe(true);
    expect(CollectionSchedule.of(START, null).equals(CollectionSchedule.of(null, START))).toBe(
      false,
    );
  });

  it("une fin d'une milliseconde après le début est valide, l'égalité exacte ne l'est pas", () => {
    expect(CollectionSchedule.of(START, new Date(START.getTime() + 1)).endsAt).toEqual(
      new Date(START.getTime() + 1),
    );
    expect(() => CollectionSchedule.of(START, new Date(START.getTime()))).toThrow(
      InvalidCollectionScheduleError,
    );
  });

  it("un bord ouvert ne se confond pas avec l'instant zéro", () => {
    expect(CollectionSchedule.of(new Date(0), null).equals(CollectionSchedule.ALWAYS)).toBe(false);
    expect(CollectionSchedule.of(null, new Date(0)).equals(CollectionSchedule.ALWAYS)).toBe(false);
  });
});
