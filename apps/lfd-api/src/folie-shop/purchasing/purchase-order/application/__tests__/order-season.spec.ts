import { SeasonNotFoundError } from "../../../planning/season/domain/errors/season-errors.js";
import { draftOrder, STANDINGS } from "../../domain/entities/__tests__/purchase-order-fixtures.js";
import { PurchaseOrderNotDraftError } from "../../domain/errors/purchase-order-errors.js";
import { ChangeOrderSeasonCommand, ChangeOrderSeasonHandler } from "../change-order-season.js";
import { PlacePurchaseOrderCommand, PlacePurchaseOrderHandler } from "../place-purchase-order.js";
import { declaredSupplier } from "../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import { VirtualKitNotOrderableError } from "../../../shared/domain/purchasing-shared-errors.js";
import { purchasingWorld, type PurchasingWorld } from "./purchasing-doubles.js";
import { InMemoryVirtualKits } from "../../../../stock/channels/__tests__/in-memory-virtual-kits.js";

async function world(): Promise<PurchasingWorld> {
  const w = purchasingWorld();
  w.suppliers.seed(declaredSupplier());
  w.seasons.codes.set("se-1", "PE27");
  w.seasons.codes.set("se-2", "AH27");
  const order = draftOrder();
  order.addPieceLine({
    ...{ lineId: "li-1", itemId: "it-1", sku: "MUG", pieces: 10, standings: STANDINGS },
  });
  order.priceLine("li-1", 450);
  await w.orders.save(order);
  return w;
}

const change = (w: PurchasingWorld, seasonId: string | null) =>
  new ChangeOrderSeasonHandler(w.orders, w.seasons, w.journal, w.uow).execute(
    new ChangeOrderSeasonCommand("po-1", seasonId),
  );
const place = (w: PurchasingWorld, kits = new InMemoryVirtualKits()) =>
  new PlacePurchaseOrderHandler(
    w.orders,
    w.suppliers,
    w.journal,
    w.uow,
    w.clock,
    w.budget,
    kits,
  ).execute(new PlacePurchaseOrderCommand("po-1"));

describe("La saison d'une commande fournisseur", () => {
  it("se pose, se change et se retire au brouillon ; redire la même n'écrit rien", async () => {
    const w = await world();
    await change(w, "se-1");
    await change(w, "se-1");
    await change(w, "se-2");
    await change(w, null);
    expect(w.orders.rows.get("po-1")?.seasonId).toBeNull();
    expect(w.journal.facts.map(({ payload }) => [payload["from"], payload["to"]])).toEqual([
      [null, "PE27"],
      ["PE27", "AH27"],
      ["AH27", null],
    ]);
  });

  it("refuse une saison inconnue sans rien écrire", async () => {
    const w = await world();
    await expect(change(w, "se-9")).rejects.toThrow(SeasonNotFoundError);
    expect(w.orders.rows.get("po-1")?.seasonId).toBeNull();
    expect(w.journal.facts).toEqual([]);
  });

  it("un article devenu kit virtuel depuis le brouillon : la commande ne se passe plus", async () => {
    const w = await world();
    const kits = new InMemoryVirtualKits().declare("MUG", { TEE: 1 });
    await expect(place(w, kits)).rejects.toThrow(VirtualKitNotOrderableError);
    expect(w.orders.rows.get("po-1")?.status).toBe("draft");
  });

  it("ne change plus une fois la commande passée", async () => {
    const w = await world();
    await change(w, "se-1");
    await place(w);
    await expect(change(w, "se-2")).rejects.toThrow(PurchaseOrderNotDraftError);
  });

  it("le budget refuse : la commande reste en brouillon, et passe quand il ne refuse plus", async () => {
    const w = await world();
    w.budget.refusal = new Error("dépassé");
    await expect(place(w)).rejects.toThrow("dépassé");
    expect(w.orders.rows.get("po-1")?.status).toBe("draft");
    w.budget.refusal = null;
    await place(w);
    expect(w.orders.rows.get("po-1")?.status).toBe("placed");
    expect(w.budget.cleared).toEqual(["po-1"]);
  });

  it("passer une commande déjà passée ne relit pas le budget", async () => {
    const w = await world();
    await place(w);
    await place(w);
    expect(w.budget.cleared).toHaveLength(1);
  });
});
