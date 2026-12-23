import type { SeatingTableLayout } from "@lfd/backoffice-contracts";

import { dropTargetAt } from "../drop-target";
import { chairsOf, seatsBySide } from "../geometry";
import {
  drawnSections,
  evenSizes,
  sectionAt,
  sectionsFrom,
  spaceLabel,
  spacePerGuestCm,
} from "../table-sections";

function banquet(change: Partial<SeatingTableLayout> = {}): SeatingTableLayout {
  return {
    number: 410,
    shape: "rectangle",
    xCm: 500,
    yCm: 500,
    widthCm: 480,
    lengthCm: 80,
    rotationDeg: 0,
    seats: 16,
    arrangement: "facing",
    sections: [],
    closedSeats: [],
    modelId: null,
    ...change,
  };
}

describe("la répartition des places", () => {
  it("face à face : les deux grands côtés, les bouts vides", () => {
    expect(seatsBySide(banquet())).toEqual([8, 0, 8, 0]);
    expect(seatsBySide(banquet({ widthCm: 80, lengthCm: 480, seats: 7 }))).toEqual([0, 4, 0, 3]);
  });

  it("tout autour : les bouts reçoivent aussi quelqu'un", () => {
    expect(seatsBySide(banquet({ arrangement: "around" })).every((count) => count > 0)).toBe(true);
  });
});

describe("la place par convive", () => {
  it("180 cm à six, face à face : 60 cm chacun, et ce n'est pas serré", () => {
    const table = banquet({ widthCm: 180, seats: 6 });
    expect(spacePerGuestCm(table)).toBe(60);
    expect(spaceLabel(table)).toEqual({ text: "60 cm de table par convive.", tight: false });
    expect(spaceLabel({ ...table, seats: 8 })).toMatchObject({ tight: true });
  });

  it("une ronde partage son tour ; une place désactivée élargit les autres", () => {
    const round = banquet({ shape: "round", widthCm: 150, lengthCm: 150, seats: 8 });
    expect(spacePerGuestCm({ ...round, arrangement: "around" })).toBe(58);
    expect(spacePerGuestCm({ ...round, arrangement: "around" }, [1, 2])).toBe(78);
    const table = banquet({ widthCm: 180, seats: 6 });
    expect(spacePerGuestCm(table, [1])).toBe(60);
    expect(spacePerGuestCm(table, [1, 6])).toBe(90);
  });
});

describe("la découpe", () => {
  it("coupe en travers : ceux d'une partie se font face", () => {
    const sections = sectionsFrom(banquet(), [4, 8, 4]);
    expect(sections).toEqual([
      [1, 2, 15, 16],
      [3, 4, 5, 6, 11, 12, 13, 14],
      [7, 8, 9, 10],
    ]);
  });

  it("refuse une partie vide ou un compte faux ; d'un seul tenant, rien", () => {
    expect(sectionsFrom(banquet(), [16, 0])).toBeNull();
    expect(sectionsFrom(banquet(), [4, 4])).toBeNull();
    expect(sectionsFrom(banquet(), [16])).toEqual([]);
    expect(evenSizes(10, 3)).toEqual([4, 3, 3]);
  });

  it.each([0, 90, 200])(
    "la partie visée est celle qu'on voit, tournée de %i degrés",
    (rotationDeg) => {
      const table = banquet({ rotationDeg });
      const cut = { ...table, sections: sectionsFrom(table, [4, 8, 4]) ?? [], key: "t" };
      const drawn = drawnSections(cut);
      expect(drawn.map(({ name }) => name)).toEqual(["A", "B", "C"]);
      for (const { number, label } of drawn) {
        const point = { xCm: cut.xCm + label.xCm, yCm: cut.yCm + label.yCm };
        expect(sectionAt(cut, point)).toBe(number);
        expect(dropTargetAt([cut], point)).toMatchObject({
          seatNumber: null,
          sectionNumber: number,
        });
      }
    },
  );

  it("une ronde se coupe en quartiers, chaque chaise devant le sien", () => {
    const round = banquet({ shape: "round", widthCm: 200, lengthCm: 200, seats: 8 });
    const cut = { ...round, sections: sectionsFrom(round, [3, 5]) ?? [] };
    expect(cut.sections).toEqual([
      [1, 2, 3],
      [4, 5, 6, 7, 8],
    ]);
    for (const chair of chairsOf(cut)) {
      expect(sectionAt(cut, chair)).toBe(chair.number <= 3 ? 1 : 2);
    }
  });

  it("une chaise désactivée ne se vise pas", () => {
    const table = { ...banquet({ closedSeats: [1] }), key: "t" };
    const [first] = chairsOf(table);
    expect(dropTargetAt([table], first ?? table)).toMatchObject({ seatNumber: null });
  });
});
