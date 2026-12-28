import type { SeatingTableLayout, SeatingTableModelView } from "@lfd/backoffice-contracts";

import { overlaps, sticksOut } from "../geometry";
import {
  centimetresOf,
  duplicateOf,
  freeNumberAfter,
  hasDuplicateNumber,
  newTable,
  outsideWarning,
  overlapWarning,
  stockWarning,
} from "../room-draft";

const ROOM = { widthCm: 1000, lengthCm: 800 };

function table(number: number, xCm = 200, yCm = 200): SeatingTableLayout {
  return {
    number,
    shape: "round",
    xCm,
    yCm,
    widthCm: 150,
    lengthCm: 150,
    rotationDeg: 0,
    seats: 8,
    arrangement: "around",
    sections: [],
    closedSeats: [],
    modelId: null,
  };
}

describe("freeNumberAfter", () => {
  it("suit la numérotation de la salle, comme celle de la caisse", () => {
    expect(freeNumberAfter(0, [])).toBe(1);
    expect(freeNumberAfter(410, [table(410), table(411), table(500)])).toBe(412);
  });

  it("n'a pas de plafond à 999 ; au bout des entiers, dit qu'il n'y en a plus", () => {
    expect(freeNumberAfter(999, [])).toBe(1000);
    expect(freeNumberAfter(2_147_483_647, [])).toBeNull();
  });
});

describe("ajouter et dupliquer", () => {
  it("pose la table neuve dans la salle, sans toucher les autres", () => {
    const held = [table(1)];
    const added = newTable("rectangle", ROOM, held);
    expect(added).toMatchObject({ number: 2, shape: "rectangle", seats: 6 });
    if (added !== null) {
      expect(held.some((other) => overlaps(added, other))).toBe(false);
      expect(sticksOut(added, ROOM)).toBe(false);
    }
  });

  it("une salle pleine reçoit la table en son milieu", () => {
    expect(newTable("round", { widthCm: 200, lengthCm: 200 }, [])).toMatchObject({
      xCm: 100,
      yCm: 100,
    });
  });

  it("une table neuve prend la suite du plus grand numéro", () => {
    expect(newTable("round", ROOM, [table(410)])).toMatchObject({ number: 411 });
  });

  it("un modèle de la bibliothèque se pose tel quel", () => {
    const banquet = {
      shape: "rectangle",
      widthCm: 240,
      lengthCm: 80,
      seats: 8,
      arrangement: "facing",
    } as const;
    expect(newTable(banquet, ROOM, [])).toMatchObject({ ...banquet, number: 1 });
  });

  it("dupliquer pose la copie à côté de l'originale, découpe comprise", () => {
    const held = {
      ...table(410, 700, 500),
      sections: [
        [1, 2, 3, 4],
        [5, 6, 7, 8],
      ],
    };
    const copy = duplicateOf(held, { widthCm: 2000, lengthCm: 1500 }, [held]);
    expect(copy).toMatchObject({ number: 411, sections: held.sections });
    expect(Math.hypot((copy?.xCm ?? 0) - 700, (copy?.yCm ?? 0) - 500)).toBeLessThan(300);
  });

  it("dupliquer garde la forme et les places, sous un autre numéro", () => {
    const copy = duplicateOf({ ...table(1), seats: 11 }, ROOM, [table(1)]);
    expect(copy).toMatchObject({ number: 2, seats: 11, widthCm: 150 });
  });
});

describe("le stock d'un modèle", () => {
  const model = (stock: number | null): SeatingTableModelView => ({
    id: "m",
    name: "Banquet",
    stock,
    place: { type: "venue", id: "v" },
    shape: "round",
    widthCm: 150,
    lengthCm: 150,
    seats: 8,
    arrangement: "around",
    archived: false,
    version: 1,
  });
  const placed = [1, 2].map((number) => ({ ...table(number), modelId: "m" }));

  it("prévient quand on en pose plus qu'on n'en a ; sans quantité, jamais", () => {
    expect(stockWarning([model(1)], placed)?.message).toBe(
      "Plus de tables posées que disponibles : Banquet, 2 pour 1.",
    );
    expect(stockWarning([model(2)], placed)).toBeNull();
    expect(stockWarning([model(null)], placed)).toBeNull();
  });
});

describe("ce que l'éditeur signale", () => {
  it("nomme les tables qui se chevauchent", () => {
    const warning = overlapWarning([table(1), table(2, 260), table(3, 700)]);
    expect(warning?.message).toBe("Ces tables se chevauchent : 1 et 2.");
    expect([...(warning?.numbers ?? [])]).toEqual([1, 2]);
    expect(overlapWarning([table(1), table(3, 700)])).toBeNull();
  });

  it("nomme celles qui dépassent", () => {
    expect(outsideWarning([table(4, 10)], ROOM)?.message).toBe("La table 4 dépasse de l’espace.");
    expect(outsideWarning([table(4)], ROOM)).toBeNull();
  });

  it("voit deux numéros pareils", () => {
    expect(hasDuplicateNumber([table(1), table(1)])).toBe(true);
    expect(hasDuplicateNumber([table(1), table(2)])).toBe(false);
  });
});

describe("centimetresOf", () => {
  it("arrondit au centimètre, et refuse ce qui n'est pas une longueur", () => {
    expect(centimetresOf(12.345)).toBe(1235);
    expect(centimetresOf(0)).toBeNull();
    expect(centimetresOf(null)).toBeNull();
  });
});
