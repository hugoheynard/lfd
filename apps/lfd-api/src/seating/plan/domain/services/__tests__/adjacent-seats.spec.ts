import { areAdjacent, pickSeats } from "../adjacent-seats.js";
import { fillTables, missingSeats } from "../fill-tables.js";

const set = (...seats: number[]) => new Set(seats);

describe("les places voisines, en cercle", () => {
  it.each([
    [8, [3, 4, 5], true],
    [8, [8, 1], true],
    [8, [7, 8, 1, 2], true],
    [8, [1, 3], false],
    [8, [8, 1, 3], false],
    [8, [5], true],
    [4, [1, 2, 3, 4], true],
    [2, [1, 2], true],
    [1, [1], true],
  ])("à %i places, %j : %s", (seats, chosen, expected) => {
    expect(areAdjacent(seats, new Set(chosen))).toBe(expected);
  });
});

describe("choisir des places", () => {
  it("commence à la première d'une table vide", () => {
    expect(pickSeats(8, set(), 3)).toEqual([1, 2, 3]);
  });

  it("passe de la dernière à la première", () => {
    expect(pickSeats(8, set(3, 4, 5, 6), 4)).toEqual([7, 8, 1, 2]);
  });

  it("prend le plus petit groupe qui suffit, et garde le grand", () => {
    expect(pickSeats(10, set(1, 6, 9), 2)).toEqual([7, 8]);
  });

  it("faute de voisines, prend les plus grands groupes", () => {
    expect(pickSeats(8, set(2, 5, 8), 3)).toEqual([3, 4, 6]);
  });

  it("rend ce qui reste, et rien à une table pleine", () => {
    expect(pickSeats(3, set(2), 5)).toEqual([3, 1]);
    expect(pickSeats(2, set(1, 2), 1)).toEqual([]);
    expect(pickSeats(1, set(1), 1)).toEqual([]);
    expect(pickSeats(4, set(), 0)).toEqual([]);
  });
});

describe("remplir des tables", () => {
  const whole = { sections: [], closedSeats: [] };
  const seven = { id: "t7", seats: 3, taken: set(2), ...whole };
  const eight = { id: "t8", seats: 4, taken: set(), ...whole };

  it("compte ce qui manque", () => {
    expect(missingSeats(8, [seven, eight])).toBe(2);
    expect(missingSeats(6, [seven, eight])).toBe(0);
  });

  it("remplit la première avant d'entamer la suivante, sans personne en double", () => {
    const placed = fillTables(["a", "b", "c", "d"], [seven, eight]);
    expect([...placed]).toEqual([
      ["a", { tableId: "t7", seatNumber: 3 }],
      ["b", { tableId: "t7", seatNumber: 1 }],
      ["c", { tableId: "t8", seatNumber: 1 }],
      ["d", { tableId: "t8", seatNumber: 2 }],
    ]);
  });
});
