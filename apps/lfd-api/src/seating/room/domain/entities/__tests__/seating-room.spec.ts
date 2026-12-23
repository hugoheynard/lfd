import {
  InvalidDoorError,
  StaleSeatingVersionError,
  TableNumberTakenError,
} from "../../../../shared/domain/layout-errors.js";
import { FLOOR, table } from "../../../../shared/domain/__tests__/tables.fixture.js";
import {
  ArchivedRoomError,
  InvalidRoomAttendanceError,
  InvalidRoomNameError,
} from "../../errors/room-errors.js";
import { SeatingRoom, type RoomDrawing } from "../seating-room.js";

const PLACE = { type: "venue", id: "v1" };
const drawing = (over: Partial<RoomDrawing> = {}): RoomDrawing => ({
  name: "Grande salle",
  maxAttendance: null,
  ...FLOOR,
  doors: [],
  partitions: [],
  blocks: [],
  tables: [table({ number: 2 }), table({ number: 1 })],
  ...over,
});
const draw = (over: Partial<RoomDrawing> = {}) =>
  SeatingRoom.draw({ id: "r1", place: PLACE }, drawing(over));

describe("une salle", () => {
  it("naît en service, son nom rogné, ses tables dans l'ordre des numéros", () => {
    const room = draw({ name: "  Terrasse " }).toPersistence();
    expect(room).toMatchObject({ name: "Terrasse", archivedAt: null, version: 1, place: PLACE });
    expect(room.tables.map(({ number }) => number)).toEqual([1, 2]);
  });

  it("refuse un nom vide ou trop long, et deux tables du même numéro", () => {
    expect(() => draw({ name: "  " })).toThrow(InvalidRoomNameError);
    expect(() => draw({ name: "a".repeat(121) })).toThrow(InvalidRoomNameError);
    expect(() => draw({ tables: [table(), table()] })).toThrow(TableNumberTakenError);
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
    expect(room.correct(drawing({ doors }), 1)).toBe(true);
    expect(room.correct(drawing({ doors }), 1)).toBe(false);
    expect(() => room.correct(drawing({ doors, widthCm: 920 }), 2)).toThrow(InvalidDoorError);
  });

  it("se corrige et avance de version ; le même dessin ne change rien, même en retard", () => {
    const room = draw();
    expect(room.correct(drawing({ name: "Petite salle" }), 1)).toBe(true);
    expect(room.toPersistence().version).toBe(2);
    expect(room.correct(drawing({ name: "Petite salle" }), 1)).toBe(false);
    expect(room.toPersistence().version).toBe(2);
  });

  it("une table bougée est une correction", () => {
    const moved = [table({ number: 1, xCm: 501 }), table({ number: 2 })];
    expect(draw().correct(drawing({ tables: moved }), 1)).toBe(true);
  });

  it("refuse une correction faite sur une version dépassée", () => {
    const room = draw();
    room.correct(drawing({ name: "Petite salle" }), 1);
    expect(() => room.correct(drawing({ name: "Autre" }), 1)).toThrow(StaleSeatingVersionError);
  });

  it("archivée, elle ne se corrige ni ne se copie ; remise en service, si", () => {
    const room = draw();
    const at = new Date();
    expect(room.archive(at, 1)).toBe(true);
    expect(room.archive(at, 1)).toBe(false);
    expect(() => room.correct(drawing({ name: "Autre" }), 2)).toThrow(ArchivedRoomError);
    expect(() => room.drawingToCopy()).toThrow(ArchivedRoomError);
    expect(room.restoreToService(2)).toBe(true);
    expect(room.restoreToService(2)).toBe(false);
    expect(room.drawingToCopy().name).toBe("Grande salle");
    expect(room.toPersistence()).toMatchObject({ archivedAt: null, version: 3 });
  });
});
