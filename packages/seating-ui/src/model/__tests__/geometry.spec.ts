import type { FloorTable } from "../geometry";
import { dropTargetAt } from "../drop-target";
import { chairsOf, insideRoom, overlaps, pointInRoom, sticksOut } from "../geometry";

function round(change: Partial<FloorTable> = {}): FloorTable {
  return {
    key: "r",
    number: 1,
    shape: "round",
    xCm: 500,
    yCm: 500,
    widthCm: 160,
    lengthCm: 160,
    rotationDeg: 0,
    seats: 8,
    arrangement: "around",
    sections: [],
    closedSeats: [],
    modelId: null,
    ...change,
  };
}

function rectangle(change: Partial<FloorTable> = {}): FloorTable {
  return round({ key: "q", shape: "rectangle", widthCm: 200, lengthCm: 80, ...change });
}

const distance = (
  a: { xCm: number; yCm: number } | undefined,
  b: { xCm: number; yCm: number } | undefined,
): number => Math.hypot((a?.xCm ?? 0) - (b?.xCm ?? 0), (a?.yCm ?? 0) - (b?.yCm ?? 0));

describe("chairsOf", () => {
  it("numérote autour d'une table ronde : la dernière touche la première", () => {
    const chairs = chairsOf(round());
    expect(chairs.map(({ number }) => number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(distance(chairs[7], chairs[0])).toBeCloseTo(distance(chairs[0], chairs[1]));
    expect(chairs[0]?.xCm).toBeCloseTo(500);
    expect(chairs[0]?.yCm).toBeLessThan(500 - 80);
  });

  it("répartit une table rectangulaire selon ses côtés, dans le sens des aiguilles", () => {
    const chairs = chairsOf(rectangle({ seats: 8 }));
    const above = chairs.filter(({ yCm }) => yCm < 460).map(({ number }) => number);
    const below = chairs.filter(({ yCm }) => yCm > 540).map(({ number }) => number);
    expect(above).toEqual([1, 2, 3]);
    expect(below).toEqual([5, 6, 7]);
    expect(chairs[3]?.xCm).toBeGreaterThan(600);
    expect(chairs[7]?.xCm).toBeLessThan(400);
  });

  it("deux personnes se font face", () => {
    const [first, second] = chairsOf(rectangle({ widthCm: 70, lengthCm: 70, seats: 2 }));
    expect(first?.xCm).toBeCloseTo(second?.xCm ?? 0);
    expect(first?.yCm).toBeLessThan(second?.yCm ?? 0);
  });

  it.each([1, 3, 5, 7, 13, 60])(
    "place exactement %i chaises, sans deux au même endroit",
    (seats) => {
      for (const table of [round({ seats }), rectangle({ seats })]) {
        const chairs = chairsOf(table);
        expect(chairs).toHaveLength(seats);
        const spots = new Set(chairs.map(({ xCm, yCm }) => `${xCm.toFixed(2)}/${yCm.toFixed(2)}`));
        expect(spots.size).toBe(seats);
      }
    },
  );

  it("les chaises tournent avec la table", () => {
    const [first] = chairsOf(rectangle({ widthCm: 70, lengthCm: 70, seats: 2, rotationDeg: 90 }));
    expect(first?.xCm).toBeGreaterThan(535);
    expect(first?.yCm).toBeCloseTo(500);
  });
});

describe("dropTargetAt", () => {
  it("vise la chaise la plus proche, sinon la table, sinon rien", () => {
    const table = round();
    const [first] = chairsOf(table);
    expect(dropTargetAt([table], first ?? table)).toEqual({
      tableKey: "r",
      seatNumber: 1,
      sectionNumber: null,
    });
    expect(dropTargetAt([table], { xCm: 500, yCm: 500 })).toEqual({
      tableKey: "r",
      seatNumber: null,
      sectionNumber: null,
    });
    expect(dropTargetAt([table], { xCm: 50, yCm: 50 })).toBeNull();
  });
});

describe("overlaps", () => {
  it("se toucher n'est pas se chevaucher", () => {
    expect(overlaps(round(), round({ xCm: 660 }))).toBe(false);
    expect(overlaps(round(), round({ xCm: 640 }))).toBe(true);
    expect(overlaps(rectangle(), rectangle({ yCm: 580 }))).toBe(false);
  });

  it("tient compte de la rotation", () => {
    const beside = rectangle({ xCm: 650 });
    expect(overlaps(rectangle(), beside)).toBe(true);
    expect(overlaps(rectangle(), { ...beside, rotationDeg: 90 })).toBe(false);
  });

  it("une ronde glissée dans le coin d'une rectangulaire ne la touche pas", () => {
    expect(overlaps(round({ xCm: 660, yCm: 600 }), rectangle())).toBe(false);
    expect(overlaps(rectangle(), round({ xCm: 640, yCm: 550 }))).toBe(true);
  });
});

describe("les murs", () => {
  const room = { widthCm: 1000, lengthCm: 800 };

  it("garde la table entière dans la salle", () => {
    expect(insideRoom(round(), { xCm: -50, yCm: 2000 }, room)).toEqual({ xCm: 80, yCm: 720 });
    expect(insideRoom(round({ widthCm: 1200 }), { xCm: 0, yCm: 0 }, room).xCm).toBe(500);
  });

  it("voit une table qui dépasse, rotation comprise", () => {
    expect(sticksOut(rectangle({ yCm: 60 }), room)).toBe(false);
    expect(sticksOut(rectangle({ yCm: 60, rotationDeg: 90 }), room)).toBe(true);
  });
});

describe("pointInRoom", () => {
  it("convertit les pixels en centimètres ; sans taille, rien", () => {
    const view = { x: -10, y: -10, width: 1020, height: 820 };
    const box = { left: 100, top: 50, width: 510, height: 410 };
    expect(pointInRoom(box, view, 355, 255)).toEqual({ xCm: 500, yCm: 400 });
    expect(pointInRoom({ ...box, width: 0 }, view, 1, 1)).toBeNull();
  });
});
