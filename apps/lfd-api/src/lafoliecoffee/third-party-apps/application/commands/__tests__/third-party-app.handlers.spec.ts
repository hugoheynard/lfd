import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { ThirdPartyAppState } from "../../../domain/entities/third-party-app.js";
import { ThirdPartyAppList } from "../../../domain/entities/third-party-app-list.js";
import {
  ThirdPartyAppNameTakenError,
  ThirdPartyAppNotFoundError,
} from "../../../domain/errors/third-party-app-errors.js";
import { ThirdPartyAppListRepository } from "../../../domain/ports/third-party-app-list.repository.js";
import { ArchiveThirdPartyAppCommand } from "../archive-third-party-app.command.js";
import { ArchiveThirdPartyAppHandler } from "../archive-third-party-app.handler.js";
import { CreateThirdPartyAppCommand } from "../create-third-party-app.command.js";
import { CreateThirdPartyAppHandler } from "../create-third-party-app.handler.js";
import { RenameThirdPartyAppCommand } from "../rename-third-party-app.command.js";
import { RenameThirdPartyAppHandler } from "../rename-third-party-app.handler.js";
import { UnarchiveThirdPartyAppCommand } from "../unarchive-third-party-app.command.js";
import { UnarchiveThirdPartyAppHandler } from "../unarchive-third-party-app.handler.js";

const NOW = new Date("2026-12-18T10:00:00.000Z");

/** La liste gardée comme la base la garde : un état relu à chaque chargement, écrit par ce qui a été touché. */
class MemoryAppList extends ThirdPartyAppListRepository {
  readonly rows = new Map<string, ThirdPartyAppState>();
  saves = 0;

  load(): Promise<ThirdPartyAppList> {
    return Promise.resolve(ThirdPartyAppList.rehydrate([...this.rows.values()]));
  }

  save(list: ThirdPartyAppList): Promise<void> {
    this.saves += 1;
    for (const app of list.touched()) {
      this.rows.set(app.id, app.toState());
    }
    return Promise.resolve();
  }
}

function world() {
  const clock = new FixedClock(NOW);
  const lists = new MemoryAppList();
  const uow = new DirectUnitOfWork();
  const intents = new OncePerIntent(new InMemoryGestureIntentLedger(), clock);
  return {
    lists,
    create: new CreateThirdPartyAppHandler(lists, uow, intents, clock, new FixedIdGenerator("tpa")),
    rename: new RenameThirdPartyAppHandler(lists, uow, intents),
    archive: new ArchiveThirdPartyAppHandler(lists, uow, intents, clock),
    unarchive: new UnarchiveThirdPartyAppHandler(lists, uow, intents),
  };
}

describe("les gestes sur la liste des applications tierces", () => {
  it("crée, renomme, archive puis désarchive — chaque geste écrit l'agrégat", async () => {
    const { lists, create, rename, archive, unarchive } = world();

    const id = await create.execute(new CreateThirdPartyAppCommand(" Uber Eats ", "staff_1", "k1"));
    await rename.execute(new RenameThirdPartyAppCommand(id, "UberEats", "staff_1", "k2"));
    await archive.execute(new ArchiveThirdPartyAppCommand(id, "staff_1", "k3"));
    expect(lists.rows.get(id)?.archivedAt).toEqual(NOW);
    await unarchive.execute(new UnarchiveThirdPartyAppCommand(id, "staff_1", "k4"));

    expect(lists.rows.get(id)).toEqual({
      id: "tpa_000001",
      name: "UberEats",
      archivedAt: null,
      createdAt: NOW,
      createdByStaffId: "staff_1",
    });
    expect(lists.saves).toBe(4);
  });

  it("un double clic sur la création rend la même application, sans en créer une seconde", async () => {
    const { lists, create } = world();

    const first = await create.execute(
      new CreateThirdPartyAppCommand("Deliveroo", "staff_1", "k1"),
    );
    const again = await create.execute(
      new CreateThirdPartyAppCommand("Deliveroo", "staff_1", "k1"),
    );

    expect(again).toBe(first);
    expect(lists.rows.size).toBe(1);
  });

  it("refuse un nom déjà pris sans rien écrire", async () => {
    const { lists, create } = world();
    await create.execute(new CreateThirdPartyAppCommand("Deliveroo", "staff_1", "k1"));

    await expect(
      create.execute(new CreateThirdPartyAppCommand(" deliveroo", "staff_1", "k2")),
    ).rejects.toThrow(ThirdPartyAppNameTakenError);
    expect(lists.saves).toBe(1);
  });

  it("refuse d'archiver une application inconnue", async () => {
    const { archive } = world();

    await expect(
      archive.execute(new ArchiveThirdPartyAppCommand("absente", "staff_1", "k1")),
    ).rejects.toThrow(ThirdPartyAppNotFoundError);
  });
});
