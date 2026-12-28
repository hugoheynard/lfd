import { SeatingRoom } from "../../../../room/domain/entities/seating-room.js";
import { ArchivedRoomError } from "../../../../room/domain/errors/room-errors.js";
import { FLOOR, table } from "../../../../shared/domain/__tests__/tables.fixture.js";
import {
  InvalidTableError,
  StaleSeatingVersionError,
  TableNumberTakenError,
} from "../../../../shared/domain/layout-errors.js";
import {
  InvalidSetupNameError,
  SetupNameTakenError,
  SetupOutsideRoomError,
} from "../../errors/setup-errors.js";
import { SeatingSetup, type HostRoom, type SetupDrawing } from "../seating-setup.js";

const DECOR = { doors: [], partitions: [], blocks: [] };

function room(widthCm = FLOOR.widthCm): SeatingRoom {
  const drawing = { name: "Grande salle", maxAttendance: null, ...FLOOR, ...DECOR, widthCm };
  return SeatingRoom.draw({ id: "r1", place: { type: "venue", id: "v1" } }, drawing);
}

function archivedRoom(): SeatingRoom {
  const archived = room();
  archived.archive(new Date(), 1);
  return archived;
}

const host = (over: Partial<HostRoom> = {}): HostRoom => ({ room: room(), inService: [], ...over });
const drawing = (over: Partial<SetupDrawing> = {}): SetupDrawing => ({
  name: "Cabaret",
  tables: [table({ number: 2 }), table({ number: 1 })],
  ...over,
});
const draw = (over: Partial<SetupDrawing> = {}, where = host()) =>
  SeatingSetup.draw("s1", drawing(over), where);

/** Une autre, en service sous le même nom. */
const TAKEN = host({ inService: [{ id: "s2", name: "Cabaret" }] });

describe("une mise en place", () => {
  it("naît en service dans son espace, son nom rogné, ses tables par numéro", () => {
    const setup = draw({ name: "  Dîner assis " }).toPersistence();
    expect(setup).toMatchObject({
      name: "Dîner assis",
      roomId: "r1",
      archivedAt: null,
      version: 1,
    });
    expect(setup.tables.map(({ number }) => number)).toEqual([1, 2]);
  });

  it("refuse un nom vide, trop long ou pris, deux numéros pareils, une table hors du sol", () => {
    expect(() => draw({ name: "  " })).toThrow(InvalidSetupNameError);
    expect(() => draw({ name: "a".repeat(121) })).toThrow(InvalidSetupNameError);
    expect(() => draw({}, TAKEN)).toThrow(SetupNameTakenError);
    expect(() => draw({ tables: [table(), table()] })).toThrow(TableNumberTakenError);
    expect(() => draw({ tables: [table({ xCm: 1_001 })] })).toThrow(InvalidTableError);
  });

  it("ne se dessine, ne se corrige ni ne revient dans un espace archivé", () => {
    const closed = host({ room: archivedRoom() });
    expect(() => draw({}, closed)).toThrow(ArchivedRoomError);
    const setup = draw();
    expect(() => setup.correct(drawing({ name: "Autre" }), 1, closed)).toThrow(ArchivedRoomError);
    setup.archive(new Date(), 1);
    expect(() => setup.restoreToService(2, closed)).toThrow(ArchivedRoomError);
  });

  it("se corrige et avance de version ; la même ne change rien, même en retard", () => {
    const setup = draw();
    const moved = drawing({ tables: [table({ number: 1, xCm: 501 }), table({ number: 2 })] });
    expect(setup.correct(moved, 1, host())).toBe(true);
    expect(setup.correct(moved, 1, host())).toBe(false);
    expect(setup.toPersistence().version).toBe(2);
    expect(() => setup.correct(drawing(), 1, host())).toThrow(StaleSeatingVersionError);
  });

  it("garde son propre nom, ne prend pas celui d'une autre", () => {
    const setup = draw();
    const mine = host({ inService: [{ id: "s1", name: "Cabaret" }] });
    expect(setup.correct(drawing({ tables: [] }), 1, mine)).toBe(true);
    const other = host({ inService: [{ id: "s2", name: "Banquet" }] });
    expect(() => setup.correct(drawing({ name: "Banquet" }), 2, other)).toThrow(
      SetupNameTakenError,
    );
  });

  it("archivée puis sortie du sol, elle se corrige avant de revenir", () => {
    const setup = draw();
    expect(setup.archive(new Date(), 1)).toBe(true);
    expect(setup.archive(new Date(), 1)).toBe(false);
    const narrow = host({ room: room(400) });
    const reread = SeatingSetup.rehydrate(setup.toPersistence());
    expect(() => reread.restoreToService(2, narrow)).toThrow(SetupOutsideRoomError);
    expect(reread.correct(drawing({ tables: [table({ xCm: 200 })] }), 2, narrow)).toBe(true);
    expect(reread.restoreToService(3, narrow)).toBe(true);
    expect(reread.restoreToService(3, narrow)).toBe(false);
    expect(reread.toPersistence()).toMatchObject({ archivedAt: null, version: 4 });
  });

  it("archivée, elle ne revient pas sous un nom pris, mais peut en changer", () => {
    const setup = draw();
    setup.archive(new Date(), 1);
    expect(() => setup.restoreToService(1, host())).toThrow(StaleSeatingVersionError);
    expect(() => setup.restoreToService(2, TAKEN)).toThrow(SetupNameTakenError);
    expect(setup.correct(drawing({ name: "Cabaret d'hiver" }), 2, TAKEN)).toBe(true);
    expect(setup.restoreToService(3, TAKEN)).toBe(true);
  });
});
