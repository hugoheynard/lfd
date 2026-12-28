import {
  InvalidDoorError,
  StaleSeatingVersionError,
} from "../../../../shared/domain/layout-errors.js";
import { FLOOR, table } from "../../../../shared/domain/__tests__/tables.fixture.js";
import {
  ArchivedRoomError,
  InvalidRoomAttendanceError,
  InvalidRoomNameError,
} from "../../errors/room-errors.js";
import {
  ArchivedSetupError,
  SeatingSetupNotFoundError,
  SetupOutsideRoomError,
  SetupsLeftOutsideError,
} from "../../../../setup/domain/errors/setup-errors.js";
import { SeatingRoom, type RoomDrawing, type SetupToCopy } from "../seating-room.js";

const PLACE = { type: "venue", id: "v1" };
const drawing = (over: Partial<RoomDrawing> = {}): RoomDrawing => ({
  name: "Grande salle",
  maxAttendance: null,
  ...FLOOR,
  doors: [],
  partitions: [],
  blocks: [],
  ...over,
});
const draw = (over: Partial<RoomDrawing> = {}) =>
  SeatingRoom.draw({ id: "r1", place: PLACE }, drawing(over));

describe("une salle", () => {
  it("naît en service, son nom rogné", () => {
    const room = draw({ name: "  Terrasse " }).toPersistence();
    expect(room).toMatchObject({ name: "Terrasse", archivedAt: null, version: 1, place: PLACE });
  });

  it("refuse un nom vide ou trop long", () => {
    expect(() => draw({ name: "  " })).toThrow(InvalidRoomNameError);
    expect(() => draw({ name: "a".repeat(121) })).toThrow(InvalidRoomNameError);
  });

  it("a une jauge entière, ou aucune", () => {
    expect(draw({ maxAttendance: 120 }).toPersistence().maxAttendance).toBe(120);
    expect(() => draw({ maxAttendance: 0 })).toThrow(InvalidRoomAttendanceError);
    expect(() => draw({ maxAttendance: 1.5 })).toThrow(InvalidRoomAttendanceError);
  });

  it("une porte ajoutée est une correction ; un mur raccourci la refuse", () => {
    const room = draw();
    const doors = [
      { name: "Entrée", wall: "bottom", atCm: 900, widthCm: 90, flipped: false, emergency: false },
    ] as const;
    expect(room.correct(drawing({ doors }), 1, [])).toBe(true);
    expect(room.correct(drawing({ doors }), 1, [])).toBe(false);
    expect(() => room.correct(drawing({ doors, widthCm: 920 }), 2, [])).toThrow(InvalidDoorError);
  });

  it("se corrige et avance de version ; le même dessin ne change rien, même en retard", () => {
    const room = draw();
    expect(room.correct(drawing({ name: "Petite salle" }), 1, [])).toBe(true);
    expect(room.toPersistence().version).toBe(2);
    expect(room.correct(drawing({ name: "Petite salle" }), 1, [])).toBe(false);
    expect(room.toPersistence().version).toBe(2);
  });

  it("refuse une correction faite sur une version dépassée", () => {
    const room = draw();
    room.correct(drawing({ name: "Petite salle" }), 1, []);
    expect(() => room.correct(drawing({ name: "Autre" }), 1, [])).toThrow(StaleSeatingVersionError);
  });

  it("archivée, elle ne se corrige ni ne se copie ; remise en service, si", () => {
    const room = draw();
    const at = new Date();
    expect(room.archive(at, 1)).toBe(true);
    expect(room.archive(at, 1)).toBe(false);
    expect(() => room.correct(drawing({ name: "Autre" }), 2, [])).toThrow(ArchivedRoomError);
    expect(() => room.copyWith(null)).toThrow(ArchivedRoomError);
    expect(room.restoreToService(2)).toBe(true);
    expect(room.restoreToService(2)).toBe(false);
    expect(room.copyWith(null).drawing.name).toBe("Grande salle");
    expect(room.toPersistence()).toMatchObject({ archivedAt: null, version: 3 });
  });
});

describe("une salle et ses mises en place", () => {
  const cabaret = (over: Partial<SetupToCopy> = {}): SetupToCopy => ({
    roomId: "r1",
    name: "Cabaret",
    archivedAt: null,
    tables: [table()],
    ...over,
  });

  it("ne rétrécit pas sous une table en service, et nomme les mises en place à corriger", () => {
    const room = draw();
    const dinner = cabaret({ name: "Dîner assis", tables: [table({ xCm: 100, yCm: 100 })] });
    const narrow = () => room.correct(drawing({ widthCm: 499 }), 1, [dinner, cabaret()]);
    expect(narrow).toThrow(SetupsLeftOutsideError);
    expect(narrow).toThrow(/« Cabaret »/u);
    expect(narrow).not.toThrow(/Dîner assis/u);
    expect(room.toPersistence()).toMatchObject({ widthCm: 1_000, version: 1 });
    expect(room.correct(drawing({ widthCm: 500 }), 1, [dinner, cabaret()])).toBe(true);
  });

  it("se copie avec une des siennes, ou sans table", () => {
    expect(draw().copyWith(cabaret()).tables).toEqual([table()]);
    expect(draw().copyWith(null).tables).toEqual([]);
  });

  it("refuse d'en copier une d'un autre espace, archivée, ou sortie du sol", () => {
    const copy = (over: Partial<SetupToCopy>) => () => draw().copyWith(cabaret(over));
    expect(copy({ roomId: "r2" })).toThrow(SeatingSetupNotFoundError);
    expect(copy({ archivedAt: new Date() })).toThrow(ArchivedSetupError);
    expect(copy({ tables: [table({ yCm: 1_001 })] })).toThrow(SetupOutsideRoomError);
  });
});
