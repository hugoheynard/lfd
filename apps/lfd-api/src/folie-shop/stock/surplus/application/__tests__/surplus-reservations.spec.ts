import { ReservationsMovedError } from "../../domain/surplus-errors.js";
import { preparedTransfer, statementWorld } from "./statement-doubles.js";

const key = (itemRef: string, locationId = "w") => ({ locationId, itemRef, lotRef: "NONE" });
const transfer = (id: string) => ({ type: "transfer", id });
const cart = (id: string) => ({ type: "cart", id });

function world() {
  const built = statementWorld();
  built.reservations.stock("w", "TEE", 10);
  built.reservations.stock("w", "CAP", 10);
  for (const id of ["t2", "t1"]) {
    built.prepare(preparedTransfer(id, `TR-2000-000${id.slice(1)}`));
  }
  return built;
}

describe("SurplusReservations — le constat gagne", () => {
  it("verrouille les transferts par id, et dit tous les articles qu'ils promettent", async () => {
    const { surplus, transfers, promise } = world();
    promise(transfer("t2"), "w", "TEE", 2);
    promise(transfer("t1"), "w", "TEE", 2);
    promise(transfer("t1"), "w", "CAP", 5);
    const foreseen = await surplus.foresee([key("TEE")]);
    expect(transfers.loaded).toEqual(["t1", "t2"]);
    expect(new Set(foreseen.itemRefs)).toEqual(new Set(["TEE", "CAP"]));
  });

  it("relâche le plus récent en entier, et remet son transfert en brouillon", async () => {
    const { surplus, transfers, reservations, journal, promise } = world();
    promise(transfer("t1"), "w", "TEE", 4);
    promise(transfer("t2"), "w", "TEE", 4);
    promise(transfer("t2"), "w", "CAP", 5);
    const foreseen = await surplus.foresee([key("TEE")]);
    const released = await surplus.cover([{ ...key("TEE"), delta: -5 }], foreseen);

    expect(released).toEqual([{ type: "transfer", id: "t2", name: "TR-2000-0002" }]);
    expect(reservations.reservedAt("w", "TEE")).toBe(4);
    expect(reservations.reservedAt("w", "CAP")).toBe(0);
    expect(transfers.rows.get("t2")?.status).toBe("draft");
    expect(transfers.rows.get("t1")?.status).toBe("prepared");
    expect(journal.types()).toEqual(["folie_shop_transfer.reopened"]);
  });

  it("une promesse échue ne retient rien et ne fait relâcher personne", async () => {
    const { surplus, reservations, promise, clock } = world();
    promise(cart("vivant"), "w", "TEE", 6);
    promise(cart("échu"), "w", "TEE", 4, clock.now());
    const foreseen = await surplus.foresee([key("TEE")]);
    expect(await surplus.cover([{ ...key("TEE"), delta: -4 }], foreseen)).toEqual([]);
    expect(reservations.reservedAt("w", "TEE")).toBe(6);
  });

  it("un panier perd sa promesse par son nom", async () => {
    const { surplus, promise } = world();
    promise(cart("p1"), "w", "TEE", 8);
    const foreseen = await surplus.foresee([key("TEE")]);
    const released = await surplus.cover([{ ...key("TEE"), delta: -3 }], foreseen);
    expect(released).toEqual([{ type: "cart", id: "p1", name: "« cart p1 »" }]);
  });

  it("un transfert préparé entre les deux temps fait refuser le geste, sans rien relâcher", async () => {
    const { surplus, reservations, promise } = world();
    const foreseen = await surplus.foresee([key("TEE")]);
    promise(transfer("t1"), "w", "TEE", 8);
    await expect(surplus.cover([{ ...key("TEE"), delta: -5 }], foreseen)).rejects.toThrow(
      ReservationsMovedError,
    );
    expect(reservations.reservedAt("w", "TEE")).toBe(8);
  });
});
