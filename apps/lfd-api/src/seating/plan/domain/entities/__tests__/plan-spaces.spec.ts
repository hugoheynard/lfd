import { table } from "../../../../shared/domain/__tests__/tables.fixture.js";
import { InvalidTableError } from "../../../../shared/domain/layout-errors.js";
import { TableOccupiedError } from "../../errors/plan-errors.js";
import {
  InvalidSpaceSpotError,
  LastSpaceError,
  PlanSpaceNotFoundError,
  SpaceAlreadyPlacedError,
  SpacesOverlapError,
  TooManySpacesError,
} from "../../errors/space-errors.js";
import { SeatingPlan } from "../seating-plan.js";
import { booking, seated, snapshot, SPACE } from "./plan.fixture.js";

/** Un second espace de 6 m sur 4 m ; le premier, de 10 m sur 10 m, est à l'origine. */
const TERRACE = { ...SPACE, name: "Terrasse", roomId: "r2", widthCm: 600, lengthCm: 400 };
const beside = { ...TERRACE, xCm: 1_000, yCm: 0 };

const load = (over = {}) => SeatingPlan.rehydrate(snapshot(over), [booking("a", 2)]);
const spotsOf = (plan: SeatingPlan) =>
  Object.fromEntries(plan.tables.map(({ number, xCm, yCm }) => [number, [xCm, yCm]]));

describe("poser un espace", () => {
  it("il apporte ses tables, décalées avec lui ; les autres ne bougent pas", () => {
    const plan = load();
    plan.addSpace(beside, [{ id: "n1", ...table({ number: 20, xCm: 300, yCm: 200 }) }]);
    expect(plan.floor.spaces.map(({ number, name, xCm }) => [number, name, xCm])).toEqual([
      [1, "Grande salle", 0],
      [2, "Terrasse", 1_000],
    ]);
    expect(spotsOf(plan)).toMatchObject({ 7: [500, 500], 20: [1_300, 200] });
  });

  it("un numéro pris reçoit le premier libre après lui, sans toucher aux autres", () => {
    const plan = load();
    const { tables } = plan.addSpace(
      beside,
      [7, 8, 10].map((number, index) => ({
        id: `n${String(index)}`,
        ...table({ number, xCm: 300, yCm: 200 }),
      })),
    );
    expect(tables.map(({ number }) => number)).toEqual([11, 12, 10]);
  });

  it("à gauche du premier, son coin est négatif et rien d'autre ne bouge", () => {
    const plan = load();
    plan.addSpace({ ...TERRACE, xCm: -600, yCm: -100 }, []);
    expect(spotsOf(plan)[7]).toEqual([500, 500]);
    plan.addTable("t30", table({ number: 30, xCm: -300, yCm: 100 }));
    expect(spotsOf(plan)[30]).toEqual([-300, 100]);
  });

  it("dit où se trouve un point, sauf quand il n'y a qu'un espace", () => {
    const plan = load();
    expect(plan.floor.spaceNameAt({ xCm: 500, yCm: 500 })).toBeNull();
    plan.addSpace({ ...beside, name: "" }, []);
    expect(plan.floor.spaceNameAt({ xCm: 500, yCm: 500 })).toBe("Grande salle");
    expect(plan.floor.spaceNameAt({ xCm: 1_300, yCm: 200 })).toBe("Espace 2");
  });

  it("se touchent, ne se recouvrent pas", () => {
    expect(() => load().addSpace({ ...beside, xCm: 999 }, [])).toThrow(SpacesOverlapError);
    expect(() => load().addSpace(beside, [])).not.toThrow();
  });

  it("pas deux fois le même, pas trop, pas trop loin", () => {
    expect(() => load().addSpace({ ...beside, roomId: "r1" }, [])).toThrow(SpaceAlreadyPlacedError);
    expect(() => load().addSpace({ ...beside, xCm: 1_000.5 }, [])).toThrow(InvalidSpaceSpotError);
    expect(() => load().addSpace({ ...beside, xCm: 100_001 }, [])).toThrow(InvalidSpaceSpotError);
    const spaces = Array.from({ length: 12 }, (_, index) => ({
      ...SPACE,
      number: index + 1,
      roomId: `s${String(index)}`,
      xCm: index * 1_000,
      yCm: 0,
    }));
    expect(() => load({ spaces }).addSpace({ ...beside, yCm: 5_000 }, [])).toThrow(
      TooManySpacesError,
    );
  });
});

describe("une table dans un plan à plusieurs espaces", () => {
  it("se pose dans n'importe lequel, jamais entre eux", () => {
    const plan = load();
    plan.addSpace({ ...beside, xCm: 1_500 }, []);
    plan.changeTable("t7", table({ number: 7, seats: 4, xCm: 1_800, yCm: 200 }));
    expect(spotsOf(plan)[7]).toEqual([1_800, 200]);
    expect(() =>
      plan.changeTable("t7", table({ number: 7, seats: 4, xCm: 1_200, yCm: 200 })),
    ).toThrow(InvalidTableError);
  });
});

describe("déplacer un espace", () => {
  const twoSpaces = () => {
    const plan = load({ assignments: seated({ a1: "t7#1" }) });
    plan.addSpace(beside, [{ id: "n1", ...table({ number: 20, xCm: 300, yCm: 200 }) }]);
    return plan;
  };

  it("emporte ses tables et ceux qui y sont assis, et seulement elles", () => {
    const plan = twoSpaces();
    expect(plan.moveSpace(1, { xCm: 0, yCm: 400 })).toBe(true);
    expect(spotsOf(plan)).toMatchObject({ 7: [500, 900], 20: [1_300, 200] });
    expect(plan.seatOf("a1")).toEqual({ tableId: "t7", seatNumber: 1 });
  });

  it("là où il est déjà, rien ne change ; sur un autre, refusé et rien n'a bougé", () => {
    const plan = twoSpaces();
    const before = plan.toPersistence();
    expect(plan.moveSpace(2, { xCm: 1_000, yCm: 0 })).toBe(false);
    expect(() => plan.moveSpace(2, { xCm: 500, yCm: 0 })).toThrow(SpacesOverlapError);
    expect(() => plan.moveSpace(9, { xCm: 0, yCm: 0 })).toThrow(PlanSpaceNotFoundError);
    expect(plan.toPersistence()).toEqual(before);
  });

  it("retiré, il emporte ses tables ; pas si quelqu'un y est assis, ni le dernier", () => {
    const plan = twoSpaces();
    expect(() => plan.removeSpace(1)).toThrow(TableOccupiedError);
    expect(plan.removeSpace(2).tables.map(({ number }) => number)).toEqual([20]);
    expect(plan.tables.map(({ number }) => number)).toEqual([7, 8, 9]);
    expect(() => plan.removeSpace(1)).toThrow(LastSpaceError);
  });
});
