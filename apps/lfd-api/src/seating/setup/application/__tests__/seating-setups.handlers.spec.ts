import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import { SeatingRoom } from "../../../room/domain/entities/seating-room.js";
import { SeatingRoomNotFoundError } from "../../../room/domain/errors/room-errors.js";
import {
  InMemoryRoomReader,
  InMemoryRooms,
  InMemorySetupReader,
  InMemorySetups,
  INSIDER,
  OneEveningApplication,
  PLACE,
  wallsOf,
} from "../../../shared/application/__tests__/seating-doubles.js";
import { FLOOR, table } from "../../../shared/domain/__tests__/tables.fixture.js";
import {
  SeatingSetupNotFoundError,
  SetupNameTakenError,
} from "../../domain/errors/setup-errors.js";
import { ArchiveSeatingSetupCommand, ArchiveSeatingSetupHandler } from "../archive-setup.js";
import { CorrectSeatingSetupCommand, CorrectSeatingSetupHandler } from "../correct-setup.js";
import { DrawSeatingSetupCommand, DrawSeatingSetupHandler } from "../draw-setup.js";
import { GetSeatingSetupHandler, GetSeatingSetupQuery } from "../get-setup.js";
import { ListSeatingSetupsHandler, ListSeatingSetupsQuery } from "../list-setups.js";
import { RestoreSeatingSetupCommand, RestoreSeatingSetupHandler } from "../restore-setup.js";
import { SetupDesk } from "../setup-desk.js";

const NOW = new Date();
const OUTSIDER = "staff-autre";
const CABARET = { name: "Cabaret", tables: [table()] };
const ROOM = SeatingRoom.draw(
  { id: "r1", place: PLACE },
  { name: "Salle", maxAttendance: null, doors: [], partitions: [], blocks: [], ...FLOOR },
).toPersistence();

function scene() {
  const log: string[] = [];
  const walls = wallsOf(new OneEveningApplication());
  const rooms = new InMemoryRooms([ROOM], log);
  const setups = new InMemorySetups([], log);
  const [roomReader, reader] = [
    new InMemoryRoomReader(rooms.rows),
    new InMemorySetupReader(setups.rows),
  ];
  const journal = new RecordingSeatingJournal();
  const uow = new DirectUnitOfWork();
  const clock = new FixedClock(NOW);
  const drawing = new DrawSeatingSetupHandler(
    walls,
    roomReader,
    rooms,
    setups,
    reader,
    journal,
    uow,
    new FixedIdGenerator("setup"),
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
  );
  const desk = new SetupDesk(walls, rooms, setups, reader, journal, uow);
  return {
    log,
    setups,
    journal,
    draw: (click = "clic-1", staff = INSIDER, roomId = "r1") =>
      drawing.execute(new DrawSeatingSetupCommand(roomId, CABARET, staff, click)),
    correct: (id: string, name: string, staff = INSIDER) =>
      new CorrectSeatingSetupHandler(desk).execute(
        new CorrectSeatingSetupCommand(id, { ...CABARET, name }, 1, staff),
      ),
    archive: (id: string, staff = INSIDER) =>
      new ArchiveSeatingSetupHandler(desk, clock).execute(
        new ArchiveSeatingSetupCommand(id, 1, staff),
      ),
    restore: (id: string) =>
      new RestoreSeatingSetupHandler(desk).execute(new RestoreSeatingSetupCommand(id, 2, INSIDER)),
    one: (id: string, staff = INSIDER) =>
      new GetSeatingSetupHandler(walls, roomReader, reader).execute(
        new GetSeatingSetupQuery(id, staff),
      ),
    list: (roomId: string, staff = INSIDER) =>
      new ListSeatingSetupsHandler(walls, roomReader, reader).execute(
        new ListSeatingSetupsQuery(roomId, staff),
      ),
  };
}

describe("les mises en place d'un espace", () => {
  it("le double clic n'en dessine qu'une ; le fait compte les places, sans le nom", async () => {
    const { setups, journal, draw } = scene();
    expect(await draw()).toBe(await draw());
    expect(setups.rows.size).toBe(1);
    expect(journal.entries).toEqual([
      {
        type: "seating_setup.drawn",
        subjectType: "seating_setup",
        subjectId: "setup_000001",
        payload: {
          placeType: "venue",
          placeId: "v1",
          roomId: "r1",
          tableCount: 1,
          seatCount: 8,
        },
      },
    ]);
  });

  it("un nom pris se refuse ; archivée, elle le libère, et ne revient pas dessus", async () => {
    const { draw, archive, restore, journal } = scene();
    const id = await draw();
    await expect(draw("clic-2")).rejects.toThrow(SetupNameTakenError);
    await archive(id);
    await draw("clic-3");
    await expect(restore(id)).rejects.toThrow(SetupNameTakenError);
    expect(journal.types()).toEqual([
      "seating_setup.drawn",
      "seating_setup.archived",
      "seating_setup.drawn",
    ]);
  });

  it("verrouille l'espace avant elle ; refaite à l'identique, rien ne s'inscrit", async () => {
    const { log, journal, draw, correct } = scene();
    const id = await draw();
    log.length = 0;
    await correct(id, "Banquet");
    expect(log).toEqual(["room", "setup"]);
    await correct(id, "Banquet");
    expect(journal.types()).toEqual(["seating_setup.drawn", "seating_setup.corrected"]);
  });

  it("hors du mur, elle et son espace répondent comme inconnus", async () => {
    const { draw, archive, correct, one, list, setups } = scene();
    await expect(draw("clic-1", OUTSIDER)).rejects.toThrow(SeatingRoomNotFoundError);
    await expect(draw("clic-1", INSIDER, "absent")).rejects.toThrow(SeatingRoomNotFoundError);
    const id = await draw();
    for (const asked of [
      archive(id, OUTSIDER),
      correct(id, "Prise", OUTSIDER),
      one(id, OUTSIDER),
      archive("absente"),
      one("absente"),
    ]) {
      await expect(asked).rejects.toThrow(SeatingSetupNotFoundError);
    }
    await expect(list("r1", OUTSIDER)).rejects.toThrow(SeatingRoomNotFoundError);
    await expect(list("absent")).rejects.toThrow(SeatingRoomNotFoundError);
    expect(setups.rows.get(id)).toMatchObject({ name: "Cabaret", archivedAt: null, version: 1 });
  });

  it("se lit seule ou avec les autres, archivées comprises", async () => {
    const { draw, archive, one, list } = scene();
    const id = await draw();
    await archive(id);
    const view = { id, roomId: "r1", ...CABARET, archived: true, version: 2 };
    expect(await one(id)).toEqual(view);
    expect(await list("r1")).toEqual([view]);
  });
});
