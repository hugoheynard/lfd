import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import {
  InMemoryRooms,
  InMemorySetupReader,
  INSIDER,
  OneEveningApplication,
  PLACE,
  wallsOf,
} from "../../../shared/application/__tests__/seating-doubles.js";
import { FLOOR, table } from "../../../shared/domain/__tests__/tables.fixture.js";
import { SeatingPlaceNotFoundError } from "../../../shared/domain/seating-errors.js";
import { SeatingRoomNotFoundError } from "../../domain/errors/room-errors.js";
import type { SetupSnapshot } from "../../../setup/domain/entities/seating-setup.js";
import { SetupsLeftOutsideError } from "../../../setup/domain/errors/setup-errors.js";
import { ArchiveSeatingRoomCommand, ArchiveSeatingRoomHandler } from "../archive-room.js";
import { CorrectSeatingRoomCommand, CorrectSeatingRoomHandler } from "../correct-room.js";
import { DrawSeatingRoomCommand, DrawSeatingRoomHandler } from "../draw-room.js";
import { RoomDesk } from "../room-desk.js";

const DRAWING = {
  name: "Grande salle",
  maxAttendance: null,
  doors: [],
  partitions: [],
  blocks: [],
  ...FLOOR,
};
const NOW = new Date();

function scene(setups: readonly SetupSnapshot[] = []) {
  const walls = wallsOf(new OneEveningApplication());
  const rooms = new InMemoryRooms();
  const journal = new RecordingSeatingJournal();
  const uow = new DirectUnitOfWork();
  const clock = new FixedClock(NOW);
  const intents = new OncePerIntent(new InMemoryGestureIntentLedger(), clock);
  const drawing = new DrawSeatingRoomHandler(
    walls,
    rooms,
    journal,
    uow,
    new FixedIdGenerator("room"),
    intents,
  );
  const desk = new RoomDesk(walls, rooms, journal, uow);
  const archiving = new ArchiveSeatingRoomHandler(desk, clock);
  const correcting = new CorrectSeatingRoomHandler(
    desk,
    new InMemorySetupReader(new Map(setups.map((setup) => [setup.id, setup]))),
  );
  return {
    rooms,
    journal,
    draw: (staffUserId = INSIDER, place = PLACE) =>
      drawing.execute(new DrawSeatingRoomCommand(place, DRAWING, staffUserId, "clic-1")),
    narrow: (id: string) =>
      correcting.execute(
        new CorrectSeatingRoomCommand(id, { ...DRAWING, widthCm: 400 }, 1, INSIDER),
      ),
    archive: (id: string, staffUserId = INSIDER) =>
      archiving.execute(new ArchiveSeatingRoomCommand(id, 1, staffUserId)),
  };
}

describe("les salles d'un lieu", () => {
  it("le double clic n'en dessine qu'une ; le fait dit le lieu, sans le nom", async () => {
    const { rooms, journal, draw } = scene();
    expect(await draw()).toBe(await draw());
    expect(rooms.rows.size).toBe(1);
    expect(journal.entries).toEqual([
      {
        type: "seating_room.drawn",
        subjectType: "seating_room",
        subjectId: "room_000001",
        payload: { placeType: "venue", placeId: "v1" },
      },
    ]);
  });

  it("refuse un lieu hors du mur, ou d'une sorte que personne ne sert", async () => {
    const { rooms, draw } = scene();
    await expect(draw("staff-autre")).rejects.toThrow(SeatingPlaceNotFoundError);
    await expect(draw(INSIDER, { ...PLACE, type: "chalet" })).rejects.toThrow(
      SeatingPlaceNotFoundError,
    );
    expect(rooms.rows.size).toBe(0);
  });

  it("se corrige avec ses mises en place en service sous les yeux", async () => {
    const setup = (archivedAt: Date | null, roomId = "room_000001"): SetupSnapshot => ({
      id: `${roomId}-setup`,
      roomId,
      name: "Cabaret",
      tables: [table()],
      archivedAt,
      version: 1,
    });
    const held = scene([setup(null)]);
    const id = await held.draw();
    await expect(held.narrow(id)).rejects.toThrow(SetupsLeftOutsideError);
    expect(held.rooms.rows.get(id)?.version).toBe(1);
    expect(held.journal.types()).toEqual(["seating_room.drawn"]);

    for (const free of [scene([setup(NOW)]), scene([setup(null, "ailleurs")])]) {
      await free.narrow(await free.draw());
      expect(free.journal.types()).toEqual(["seating_room.drawn", "seating_room.corrected"]);
    }
  });

  it("une salle hors du mur répond comme une salle inconnue", async () => {
    const { rooms, journal, draw, archive } = scene();
    const id = await draw();
    await expect(archive(id, "staff-autre")).rejects.toThrow(SeatingRoomNotFoundError);
    await expect(archive("absente")).rejects.toThrow(SeatingRoomNotFoundError);
    expect(rooms.rows.get(id)?.archivedAt).toBeNull();
    await archive(id);
    await archive(id);
    expect(rooms.rows.get(id)?.archivedAt).toEqual(NOW);
    expect(journal.types()).toEqual(["seating_room.drawn", "seating_room.archived"]);
  });
});
