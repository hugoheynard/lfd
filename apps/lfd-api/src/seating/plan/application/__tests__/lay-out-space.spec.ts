import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";
import { RecordingSeatingJournal } from "../../../journal/__tests__/recording-seating-journal.js";
import { SeatingRoom } from "../../../room/domain/entities/seating-room.js";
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
import { snapshot } from "../../domain/entities/__tests__/plan.fixture.js";
import { LayOutSeatingSpaceCommand, LayOutSeatingSpaceHandler } from "../lay-out-space.js";
import { PlanDesk } from "../plan-desk.js";
import { RoomCopier } from "../room-copier.js";

const CABARET = {
  id: "cabaret",
  roomId: "r1",
  name: "Cabaret",
  tables: [table({ number: 1 }), table({ number: 2 })],
  archivedAt: null,
  version: 1,
};
const OLD = { ...CABARET, id: "old", archivedAt: new Date() };

function scene(place: SeatingRef = PLACE) {
  const room = SeatingRoom.draw(
    { id: "r1", place },
    { name: "Salle", maxAttendance: null, doors: [], partitions: [], blocks: [], ...FLOOR },
  ).toPersistence();
  const walls = wallsOf(new OneEveningApplication());
  const plans = new InMemoryPlans(snapshot({ subject: SESSION }));
  const journal = new RecordingSeatingJournal();
  const handler = new LayOutSeatingSpaceHandler(
    new PlanDesk(walls, plans, journal, new DirectUnitOfWork()),
    walls,
    new RoomCopier(
      new InMemoryRoomReader(new Map([[room.id, room]])),
      new InMemorySetupReader(new Map([CABARET, OLD].map((setup) => [setup.id, setup]))),
    ),
    new FixedIdGenerator("table"),
  );
  const target = { subject: SESSION, staffUserId: INSIDER };
  const layOut = (setupId: string | null) =>
    handler.execute(new LayOutSeatingSpaceCommand(target, 1, { setupId }));
  return { plans, journal, layOut };
}

describe("changer la mise en place d'un espace", () => {
  it("copie ses tables sous leur propre identifiant ; refait, rien ne s'écrit", async () => {
    const { plans, journal, layOut } = scene();
    await layOut("cabaret");
    await layOut("cabaret");
    expect(plans.row?.spaces).toMatchObject([{ setupId: "cabaret" }]);
    expect(plans.row?.tables.map(({ id, number }) => [id, number])).toEqual([
      ["table_000001", 1],
      ["table_000002", 2],
    ]);
    expect(plans.saves).toBe(1);
    expect(journal.entries).toEqual([
      {
        type: "seating_plan.space_laid_out",
        subjectType: "seating_plan",
        subjectId: "s1",
        payload: {
          planSubjectType: "session",
          roomId: "r1",
          setupId: "cabaret",
          tableCount: 2,
          seatCount: 16,
        },
      },
    ]);
  });

  it("sans table, l'espace se vide", async () => {
    const { plans, layOut } = scene();
    await layOut(null);
    expect(plans.row).toMatchObject({ spaces: [{ setupId: null }], tables: [] });
  });

  it("refuse une inconnue, une archivée, et celle d'un autre lieu que la soirée", async () => {
    const { plans, layOut } = scene();
    await expect(layOut("absente")).rejects.toThrow(SeatingSetupNotFoundError);
    await expect(layOut("old")).rejects.toThrow(ArchivedSetupError);
    const abroad = scene({ ...PLACE, id: "v2" });
    await expect(abroad.layOut("cabaret")).rejects.toThrow(SeatingSetupNotFoundError);
    expect(plans.saves + abroad.plans.saves).toBe(0);
  });
});
