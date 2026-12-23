import { areOpenNeighbours, openSeats, pickOpenSeats } from "../adjacent-seats.js";
import { fillTables, missingSeats } from "../fill-tables.js";
import { onlySection, pickSectionSeats, sectionName, shareSection } from "../table-sections.js";

/** Une table de 8, face à face, en trois parties : les places du milieu ne se suivent pas. */
const SECTIONS = [
  [1, 8],
  [2, 3, 6, 7],
  [4, 5],
];

describe("une table découpée", () => {
  it("prend la plus petite partie où tout le groupe tient", () => {
    expect(pickSectionSeats(SECTIONS, new Set(), 2)).toEqual([1, 8]);
    expect(pickSectionSeats(SECTIONS, new Set([8]), 2)).toEqual([4, 5]);
    expect(pickSectionSeats(SECTIONS, new Set(), 3)).toEqual([2, 3, 6]);
  });

  it("trop nombreux pour une partie, ils en remplissent plusieurs", () => {
    expect(pickSectionSeats(SECTIONS, new Set(), 6)).toEqual([2, 3, 6, 7, 1, 8]);
  });

  it("dans une même partie, on est ensemble", () => {
    expect(shareSection(SECTIONS, new Set([2, 7]))).toBe(true);
    expect(shareSection(SECTIONS, new Set([1, 2]))).toBe(false);
    expect(shareSection([], new Set([1, 2]))).toBe(false);
  });

  it("viser une partie ferme les autres", () => {
    expect([...onlySection(SECTIONS, 3, new Set([4]))].sort()).toEqual([1, 2, 3, 4, 6, 7, 8]);
    expect(sectionName(3)).toBe("C");
  });
});

describe("les places désactivées", () => {
  const table = { id: "t", seats: 6, taken: new Set<number>(), sections: [], closedSeats: [2, 3] };

  it("ne reçoivent personne, et ne comptent pas", () => {
    expect(missingSeats(5, [table])).toBe(1);
    expect(missingSeats(5, [{ ...table, taken: new Set([2]) }])).toBe(1);
    const placed = fillTables(["a", "b", "c", "d"], [table]);
    expect([...placed.values()].map(({ seatNumber }) => seatNumber)).toEqual([1, 4, 5, 6]);
  });

  it("n'écartent pas leurs deux voisins", () => {
    const open = openSeats(6, [2, 3]);
    expect(areOpenNeighbours(open, new Set([1, 4]))).toBe(true);
    expect(areOpenNeighbours(open, new Set([1, 5]))).toBe(false);
    expect(pickOpenSeats(open, new Set([1]), 2)).toEqual([4, 5]);
  });

  it("ni dans une partie", () => {
    const cut = { ...table, seats: 8, sections: SECTIONS, closedSeats: [8] };
    expect([...fillTables(["a", "b"], [cut]).values()].map(({ seatNumber }) => seatNumber)).toEqual(
      [4, 5],
    );
  });
});
