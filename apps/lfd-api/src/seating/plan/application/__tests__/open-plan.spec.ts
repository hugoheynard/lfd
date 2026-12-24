import type { OpenSeatingPlanPayload } from "@lfd/backoffice-contracts";

import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import type { SeatingRef, SeatingSource } from "../../../channels/subjects/index.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import { SeatingRoom, type RoomSnapshot } from "../../../room/domain/entities/seating-room.js";
import {
  ArchivedRoomError,
  SeatingRoomNotFoundError,
} from "../../../room/domain/errors/room-errors.js";
import { SeatingSetup } from "../../../setup/domain/entities/seating-setup.js";
import {
  ArchivedSetupError,
  SeatingSetupNotFoundError,
} from "../../../setup/domain/errors/setup-errors.js";
import {
  InMemoryPlans,
  InMemoryRoomReader,
  InMemorySetupReader,
  INSIDER,
  OneEveningApplication,
  PLACE,
  SESSION,
  wallsOf,
} from "../../../shared/application/__tests__/seating-doubles.js";
import { FLOOR, table } from "../../../shared/domain/__tests__/tables.fixture.js";
import {
  RescheduledPlanToCarryError,
  SeatingPlanAlreadyOpenError,
} from "../../domain/errors/plan-errors.js";
import { SetupWithoutSpaceError } from "../../domain/errors/space-errors.js";
import { SeatingPlanSnapshots } from "../../domain/ports/seating-plan-snapshots.js";
import { OpenSeatingPlanCommand, OpenSeatingPlanHandler } from "../open-plan.js";
import { RoomCopier } from "../room-copier.js";

/** Seule « ancienne » a un plan. */
class OldPlan extends SeatingPlanSnapshots {
  one(): Promise<null> {
    return Promise.resolve(null);
  }

  tableCounts(_type: string, ids: readonly string[]): Promise<ReadonlyMap<string, number>> {
    return Promise.resolve(new Map(ids.filter((id) => id === "ancienne").map((id) => [id, 0])));
  }

  guestDeadlineHours(): Promise<null> {
    return Promise.resolve(null);
  }
}

const DRAWN = SeatingRoom.draw(
  { id: "r1", place: PLACE },
  {
    name: "Grande salle",
    maxAttendance: null,
    doors: [],
    partitions: [],
    blocks: [],
    ...FLOOR,
  },
);
const ROOM = DRAWN.toPersistence();
const DINNER = SeatingSetup.draw(
  "dinner",
  { name: "Dîner assis", tables: [table({ number: 1 }), table({ number: 2 })] },
  { room: DRAWN, inService: [] },
).toPersistence();
/** Archivée, et d'un autre espace : aucune des deux ne se copie. */
const OLD = { ...DINNER, id: "old", archivedAt: new Date() };
const ELSEWHERE = { ...DINNER, id: "elsewhere", roomId: "r2" };

function scene(over: Partial<RoomSnapshot> = {}, sources: readonly SeatingSource[] = []) {
  const application = new OneEveningApplication();
  application.sources = sources;
  const plans = new InMemoryPlans(null);
  const journal = new RecordingSeatingJournal();
  const handler = new OpenSeatingPlanHandler(
    wallsOf(application),
    new RoomCopier(
      new InMemoryRoomReader(new Map([[ROOM.id, { ...ROOM, ...over }]])),
      new InMemorySetupReader(new Map([DINNER, OLD, ELSEWHERE].map((setup) => [setup.id, setup]))),
    ),
    plans,
    new OldPlan(),
    journal,
    new DirectUnitOfWork(),
    new FixedIdGenerator("table"),
    new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(new Date())),
  );
  const open = (opening: Partial<OpenSeatingPlanPayload>, click = "clic-1") =>
    handler.execute(
      new OpenSeatingPlanCommand(
        SESSION,
        {
          roomId: null,
          setupId: null,
          widthCm: 500,
          lengthCm: 600,
          seatedCategoryIds: ["dinner"],
          ...opening,
        },
        INSIDER,
        click,
      ),
    );
  return { plans, journal, open };
}

describe("ouvrir le plan d'une soirée", () => {
  it("copie la salle et sa mise en place, les tables avec leur propre identifiant", async () => {
    const { plans, journal, open } = scene();
    await open({ roomId: "r1", setupId: "dinner" });
    expect(plans.row).toMatchObject({
      spaces: [
        {
          number: 1,
          name: "Grande salle",
          roomId: "r1",
          setupId: "dinner",
          xCm: 0,
          yCm: 0,
          ...FLOOR,
        },
      ],
    });
    expect(plans.row?.tables.map(({ id, number }) => [id, number])).toEqual([
      ["table_000001", 1],
      ["table_000002", 2],
    ]);
    expect(journal.entries[0]?.payload).toEqual({
      planSubjectType: "session",
      roomId: "r1",
      setupId: "dinner",
      tableCount: 2,
      seatCount: 16,
    });
  });

  it("copie la salle sans table", async () => {
    const { plans, open } = scene();
    await open({ roomId: "r1" });
    expect(plans.row).toMatchObject({ spaces: [{ roomId: "r1", setupId: null }], tables: [] });
  });

  it("refuse une mise en place inconnue, d'un autre espace, archivée ou sans espace", async () => {
    const { plans, open } = scene();
    const copy = (setupId: string) => open({ roomId: "r1", setupId });
    await expect(copy("absente")).rejects.toThrow(SeatingSetupNotFoundError);
    await expect(copy("elsewhere")).rejects.toThrow(SeatingSetupNotFoundError);
    await expect(copy("old")).rejects.toThrow(ArchivedSetupError);
    await expect(open({ setupId: "dinner" })).rejects.toThrow(SetupWithoutSpaceError);
    expect(plans.saves).toBe(0);
  });

  it("sans salle, prend les dimensions demandées et aucune table", async () => {
    const { plans, open } = scene();
    await open({});
    expect(plans.row).toMatchObject({
      spaces: [{ name: "", roomId: null, widthCm: 500, lengthCm: 600 }],
      tables: [],
    });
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

  it("refuse un plan neuf à une soirée reportée dont l'ancienne en avait un", async () => {
    const from = (id: string, replacements: SeatingSource["replacements"]) =>
      scene({}, [{ id, label: "Avant", replacements }]);
    const rescheduled = from("ancienne", new Map());
    await expect(rescheduled.open({})).rejects.toThrow(RescheduledPlanToCarryError);
    expect(rescheduled.plans.saves).toBe(0);
    await expect(from("sans plan", new Map()).open({})).resolves.toBeUndefined();
    await expect(from("ancienne", null).open({})).resolves.toBeUndefined();
  });
});
