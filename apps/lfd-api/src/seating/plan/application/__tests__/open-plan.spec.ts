import type { OpenSeatingPlanPayload } from "@lfd/backoffice-contracts";

import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import { SeatingRoom, type RoomSnapshot } from "../../../room/domain/entities/seating-room.js";
import {
  ArchivedRoomError,
  SeatingRoomNotFoundError,
} from "../../../room/domain/errors/room-errors.js";
import { SeatingRoomReader } from "../../../room/domain/ports/seating-room.reader.js";
import {
  InMemoryPlans,
  INSIDER,
  OneEveningApplication,
  PLACE,
  SESSION,
  wallsOf,
} from "../../../shared/application/__tests__/seating-doubles.js";
import { FLOOR, table } from "../../../shared/domain/__tests__/tables.fixture.js";
import { SeatingPlanAlreadyOpenError } from "../../domain/errors/plan-errors.js";
import { OpenSeatingPlanCommand, OpenSeatingPlanHandler } from "../open-plan.js";

class OneRoomReader extends SeatingRoomReader {
  constructor(private readonly room: RoomSnapshot) {
    super();
  }

  inPlace(): Promise<readonly RoomSnapshot[]> {
    return Promise.resolve([this.room]);
  }

  one(id: string): Promise<SeatingRoom | null> {
    return Promise.resolve(id === this.room.id ? SeatingRoom.rehydrate(this.room) : null);
  }
}

const ROOM = SeatingRoom.draw(
  { id: "r1", place: PLACE },
  { name: "Grande salle", ...FLOOR, tables: [table({ number: 1 }), table({ number: 2 })] },
).toPersistence();

function scene(over: Partial<RoomSnapshot> = {}) {
  const plans = new InMemoryPlans(null);
  const journal = new RecordingSeatingJournal();
  const handler = new OpenSeatingPlanHandler(
    wallsOf(new OneEveningApplication()),
    new OneRoomReader({ ...ROOM, ...over }),
    plans,
    journal,
    new DirectUnitOfWork(),
    new FixedIdGenerator("table"),
    new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(new Date())),
  );
  const open = (opening: Partial<OpenSeatingPlanPayload>, click = "clic-1") =>
    handler.execute(
      new OpenSeatingPlanCommand(
        SESSION,
        { roomId: null, widthCm: 500, lengthCm: 600, seatedCategoryIds: ["dinner"], ...opening },
        INSIDER,
        click,
      ),
    );
  return { plans, journal, open };
}

describe("ouvrir le plan d'une soirée", () => {
  it("copie la salle, ses tables avec leur propre identifiant", async () => {
    const { plans, journal, open } = scene();
    await open({ roomId: "r1" });
    expect(plans.row).toMatchObject(FLOOR);
    expect(plans.row?.tables.map(({ id, number }) => [id, number])).toEqual([
      ["table_000001", 1],
      ["table_000002", 2],
    ]);
    expect(journal.entries[0]?.payload).toEqual({
      planSubjectType: "session",
      roomId: "r1",
      tableCount: 2,
      seatCount: 16,
    });
  });

  it("sans salle, prend les dimensions demandées et aucune table", async () => {
    const { plans, open } = scene();
    await open({});
    expect(plans.row).toMatchObject({ widthCm: 500, lengthCm: 600, tables: [] });
  });

  it.each<[string, SeatingRef]>([
    ["d'un autre lieu", { ...PLACE, id: "v2" }],
    ["d'une autre sorte de lieu", { ...PLACE, type: "chalet" }],
  ])("refuse une salle %s comme si elle n'existait pas", async (_case, place) => {
    await expect(scene({ place }).open({ roomId: "r1" })).rejects.toThrow(SeatingRoomNotFoundError);
    await expect(scene().open({ roomId: "absente" })).rejects.toThrow(SeatingRoomNotFoundError);
  });

  it("refuse une salle archivée, et un second plan ; le double clic, lui, réussit", async () => {
    await expect(scene({ archivedAt: new Date() }).open({ roomId: "r1" })).rejects.toThrow(
      ArchivedRoomError,
    );
    const { plans, open } = scene();
    await open({});
    await open({});
    expect(plans.saves).toBe(1);
    await expect(open({}, "clic-2")).rejects.toThrow(SeatingPlanAlreadyOpenError);
  });
});
