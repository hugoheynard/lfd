import { checkedDoors, sameDoors, type Door } from "../doors.js";
import { InvalidDoorError, TooManyDoorsError } from "../layout-errors.js";

const FLOOR = { widthCm: 1_000, lengthCm: 600 };
/** 3-4-5 : cinq mètres, en biais. */
const SLANT = { number: 7, startXCm: 100, startYCm: 100, endXCm: 400, endYCm: 500 };
const door = (over: Partial<Door> = {}): Door => ({
  name: "",
  wall: "top",
  atCm: 500,
  widthCm: 90,
  flipped: false,
  emergency: false,
  ...over,
});
const check = (over: Partial<Door>) => checkedDoors([door(over)], FLOOR, [SLANT]);

describe("les portes d'un espace", () => {
  it("tiennent dans leur mur, jusqu'au coin", () => {
    expect(check({ name: "  Entrée ", atCm: 45 })).toEqual([door({ name: "Entrée", atCm: 45 })]);
    expect(check({ atCm: 955 })).toHaveLength(1);
    expect(() => check({ atCm: 44 })).toThrow(InvalidDoorError);
    expect(() => check({ atCm: 956 })).toThrow(InvalidDoorError);
  });

  it("un mur de côté a la longueur de l'espace, pas sa largeur", () => {
    expect(check({ wall: "left", atCm: 555 })).toHaveLength(1);
    expect(() => check({ wall: "right", atCm: 556 })).toThrow(InvalidDoorError);
  });

  it("une cloison en porte aussi, sur sa longueur, et s'ouvrent des deux côtés", () => {
    expect(check({ wall: 7, atCm: 455, flipped: true })[0]?.flipped).toBe(true);
    expect(() => check({ wall: 7, atCm: 456 })).toThrow(InvalidDoorError);
    expect(() => check({ wall: 8 })).toThrow(/cloison n'existe plus/);
    expect(check({ flipped: true })[0]?.flipped).toBe(false);
  });

  it("ont une largeur de porte, un nom court, et un nombre raisonnable", () => {
    expect(() => check({ widthCm: 49 })).toThrow(InvalidDoorError);
    expect(() => check({ widthCm: 601 })).toThrow(InvalidDoorError);
    expect(() => check({ widthCm: 90.5 })).toThrow(InvalidDoorError);
    expect(() => check({ atCm: 500.5 })).toThrow(InvalidDoorError);
    expect(() => check({ name: "a".repeat(61) })).toThrow(InvalidDoorError);
    const many = Array.from({ length: 41 }, () => door());
    expect(() => checkedDoors(many, FLOOR, [])).toThrow(TooManyDoorsError);
  });

  it("le refus nomme la porte, par son nom ou son rang", () => {
    expect(() => checkedDoors([door(), door({ atCm: 0 })], FLOOR, [])).toThrow(/^Porte 2 :/);
    expect(() => check({ name: "Entrée", atCm: 0 })).toThrow(/^Entrée :/);
  });

  it("se comparent champ par champ", () => {
    expect(sameDoors([door()], [door()])).toBe(true);
    expect(sameDoors([door()], [door({ wall: "left" })])).toBe(false);
    expect(sameDoors([door()], [door({ emergency: true })])).toBe(false);
    expect(sameDoors([door()], [])).toBe(false);
  });
});
