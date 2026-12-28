import {
  KnownCustomers,
  servedCustomer,
} from "../../../../event/application/commands/__tests__/commerce-doubles.js";
import { ambient } from "../../../../event/application/commands/__tests__/event-doubles.js";
import type { EventSupplierState } from "../../../domain/entities/event-supplier.js";
import { EventSupplierList } from "../../../domain/entities/event-supplier-list.js";
import {
  EventSupplierAccountNotFoundError,
  EventSupplierAccountPendingError,
} from "../../../domain/errors/event-supplier-errors.js";
import { EventSupplierListRepository } from "../../../domain/ports/event-supplier-list.repository.js";
import { ArchiveEventSupplierCommand } from "../archive-event-supplier.command.js";
import { ArchiveEventSupplierHandler } from "../archive-event-supplier.handler.js";
import { CreateEventSupplierCommand } from "../create-event-supplier.command.js";
import { CreateEventSupplierHandler } from "../create-event-supplier.handler.js";
import { RestoreEventSupplierCommand } from "../restore-event-supplier.command.js";
import { RestoreEventSupplierHandler } from "../restore-event-supplier.handler.js";
import { ReviseEventSupplierCommand } from "../revise-event-supplier.command.js";
import { ReviseEventSupplierHandler } from "../revise-event-supplier.handler.js";

/** La liste comme la base la garde : relue à chaque chargement, écrite par ce qui a été touché. */
class MemorySupplierList extends EventSupplierListRepository {
  readonly rows = new Map<string, EventSupplierState>();

  load(): Promise<EventSupplierList> {
    return Promise.resolve(EventSupplierList.rehydrate([...this.rows.values()]));
  }

  save(list: EventSupplierList): Promise<void> {
    for (const { id, snapshot } of list.touched) {
      this.rows.set(id, snapshot);
    }
    return Promise.resolve();
  }
}

const ACCOUNT = { companyId: "maison", buyerUserId: "u_1" };

function setup() {
  const lists = new MemorySupplierList();
  const house = servedCustomer({ name: "Maison événements", payerIsInHouse: true });
  const customers = new KnownCustomers(
    new Map([
      ["maison", house],
      ["attente", { ...house, isPending: true }],
    ]),
  );
  const { clock, ids, uow, intents } = ambient();
  return {
    lists,
    create: new CreateEventSupplierHandler(lists, customers, ids, clock, uow, intents),
    revise: new ReviseEventSupplierHandler(lists, customers, clock, uow),
    archive: new ArchiveEventSupplierHandler(lists, clock, uow),
    restore: new RestoreEventSupplierHandler(lists, clock, uow),
  };
}

const creating = (account: typeof ACCOUNT | null, key = "k1") =>
  new CreateEventSupplierCommand("LFC", "workshop", account, "staff_1", key);

describe("les gestes sur les fournisseurs", () => {
  it("crée, modifie, archive, rétablit ; le compte est figé avec ses noms", async () => {
    const { lists, create, revise, archive, restore } = setup();
    const id = await create.execute(creating(ACCOUNT));
    expect(lists.rows.get(id)?.account).toMatchObject({
      companyName: "Maison événements",
      buyerName: "Camille Durand",
    });
    await revise.execute(new ReviseEventSupplierCommand(id, "Atelier LFC", null, "staff_2"));
    expect(lists.rows.get(id)).toMatchObject({ name: "Atelier LFC", account: null });
    await archive.execute(new ArchiveEventSupplierCommand(id, "staff_2"));
    expect(lists.rows.get(id)?.archivedAt).not.toBeNull();
    await restore.execute(new RestoreEventSupplierCommand(id, "staff_2"));
    expect(lists.rows.get(id)?.archivedAt).toBeNull();
  });

  it("rejouée avec la même clé, la création n'en fait qu'un", async () => {
    const { lists, create } = setup();
    expect(await create.execute(creating(null))).toBe(await create.execute(creating(null)));
    expect(lists.rows.size).toBe(1);
  });

  it("un compte inconnu ou en attente n'écrit rien", async () => {
    const { lists, create } = setup();
    await expect(
      create.execute(creating({ ...ACCOUNT, companyId: "inconnu" }, "k1")),
    ).rejects.toThrow(EventSupplierAccountNotFoundError);
    await expect(
      create.execute(creating({ ...ACCOUNT, companyId: "attente" }, "k2")),
    ).rejects.toThrow(EventSupplierAccountPendingError);
    expect(lists.rows.size).toBe(0);
  });
});
