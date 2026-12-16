import { VirtualKitNotStockedError } from "../../../kit/domain/errors/kit-errors.js";
import { OrderLineAlreadyPromisedError } from "../../../online-sale/domain/errors/online-sale-errors.js";
import {
  PreorderCapExceedsIncomingError,
  PreorderPlaceError,
  PreorderSkuUnavailableError,
  PreorderUnavailableError,
} from "../../domain/errors/preorder-errors.js";
import { ClosePreorderQuotaCommand, ClosePreorderQuotaHandler } from "../close-preorder-quota.js";
import { PlacePreorderCommand, PlacePreorderHandler } from "../place-preorder.js";
import { ReviewPreordersOnLineReduced } from "../review-preorders-on-line-reduced.js";
import { ReviewPreordersOnOrderClosed } from "../review-preorders-on-order-closed.js";
import { SetPreorderCapCommand, SetPreorderCapHandler } from "../set-preorder-cap.js";
import { SweepExpiredPreordersHandler } from "../sweep-expired-preorders.js";
import { preorderWorld } from "./preorder-doubles.js";

function world() {
  const w = preorderWorld();
  const cap = new SetPreorderCapHandler(
    ...([w.locations, w.kits, w.catalogue, w.supply, w.values, w.book, w.readings] as const),
    ...([w.releases, w.overpromised, w.journal, w.uow] as const),
  );
  const close = new ClosePreorderQuotaHandler(w.locations, w.book, w.releases, w.journal, w.uow);
  const place = new PlacePreorderHandler(
    ...([w.promises, w.book, w.releases, w.uow, w.ids, w.clock] as const),
  );
  return {
    ...w,
    setCap: (sku: string, pieces: number, locationId = "o") =>
      cap.execute(new SetPreorderCapCommand(locationId, sku, pieces)),
    close: (sku: string) => close.execute(new ClosePreorderQuotaCommand("o", sku)),
    place: (orderLineRef: string, sku: string, quantity: number) =>
      place.execute(new PlacePreorderCommand({ orderLineRef, sourceId: "o", sku, quantity }, null)),
  };
}

describe("Ouvrir un contingent", () => {
  it("verrouille la valeur de l'article, puis le contingent, et inscrit l'ouverture", async () => {
    const { setCap, supply, values, journal, book } = world();
    supply.set("TEE", 5);
    await setCap("TEE", 5);
    expect(values.lockOrders).toEqual([["TEE"]]);
    await setCap("TEE", 5);
    await setCap("TEE", 3);
    expect(journal.types()).toEqual([
      "folie_shop_stock_preorder.opened",
      "folie_shop_stock_preorder.cap_changed",
    ]);
    expect(book.quotas.get("o|TEE")).toMatchObject({ cap: 3, reserved: 0 });
  });

  it("ne compte que ce qui arrive à l'entrepôt de l'en-ligne", async () => {
    const { setCap, supply } = world();
    supply.set("TEE", 2);
    supply.set("TEE", 50, "autre");
    await expect(setCap("TEE", 3)).rejects.toThrow(PreorderCapExceedsIncomingError);
  });

  it("refuse une boutique, un kit virtuel et un article arrêté ; un arrêté se baisse encore", async () => {
    const { setCap, supply, kits, open } = world();
    supply.set("OLD", 9);
    supply.set("BOX", 9);
    kits.declare("BOX", { TEE: 1 });
    await expect(setCap("TEE", 1, "s")).rejects.toThrow(PreorderPlaceError);
    await expect(setCap("BOX", 1)).rejects.toThrow(VirtualKitNotStockedError);
    await expect(setCap("OLD", 1)).rejects.toThrow(PreorderSkuUnavailableError);
    open("OLD", 5);
    await setCap("OLD", 2);
    await expect(setCap("OLD", 3)).rejects.toThrow(PreorderSkuUnavailableError);
  });

  it("ce que les achats retirent pendant le geste se signale après lui", async () => {
    const { setCap, supply, notifier, work } = world();
    supply.set("TEE", 5);
    const read = supply.incomingOf.bind(supply);
    let reads = 0;
    supply.incomingOf = (skus) => {
      reads += 1;
      if (reads === 2) {
        supply.set("TEE", 1);
      }
      return read(skus);
    };
    await setCap("TEE", 5);
    await work.whenIdle();
    expect(notifier.notices).toMatchObject([{ kind: "folie_shop.preorder_overpromised" }]);
  });

  it("fermer ne touche pas aux précommandes ; un contingent jamais ouvert se ferme sans effet", async () => {
    const { close, open, preorder, book, journal } = world();
    open("TEE", 5);
    preorder("l1", "TEE", 2);
    await close("TEE");
    await close("TEE");
    await close("CAP");
    expect(book.quotas.get("o|TEE")).toMatchObject({ cap: 2, reserved: 2 });
    expect(journal.types()).toEqual(["folie_shop_stock_preorder.closed"]);
  });
});

describe("Précommander", () => {
  it("prend une place, refuse au-delà, et une ligne n'en a qu'une", async () => {
    const { place, open, book } = world();
    open("TEE", 3);
    await place("l1", "TEE", 2);
    await expect(place("l2", "TEE", 2)).rejects.toThrow(PreorderUnavailableError);
    await expect(place("l1", "TEE", 1)).rejects.toThrow(OrderLineAlreadyPromisedError);
    await expect(place("l3", "CAP", 1)).rejects.toThrow("fermé");
    expect(book.quotas.get("o|TEE")).toMatchObject({ reserved: 2 });
    expect(book.live()).toHaveLength(1);
  });

  it("une échue rend sa place d'abord ; le balayage fait le reste", async () => {
    const { place, open, preorder, book, clock, readings, releases, uow } = world();
    open("TEE", 2);
    open("CAP", 2);
    preorder("échue", "TEE", 2, clock.now());
    preorder("échue-aussi", "CAP", 1, clock.now());
    await place("l1", "TEE", 2);
    const sweep = new SweepExpiredPreordersHandler(readings, book, releases, uow, clock);
    expect(await sweep.execute()).toBe(1);
    expect(await sweep.execute()).toBe(0);
    expect(book.quotas.get("o|CAP")).toMatchObject({ reserved: 0 });
  });
});

describe("Les achats réduisent ce qui arrive", () => {
  it("nomme les dernières précommandes, celles que l'à venir ne couvre plus", async () => {
    const { open, preorder, supply, notifier, overpromised } = world();
    open("TEE", 6);
    preorder("l1", "TEE", 2);
    preorder("l2", "TEE", 2);
    preorder("l3", "TEE", 1);
    supply.set("TEE", 3);
    await new ReviewPreordersOnLineReduced(overpromised).handle({
      ...{ eventId: "e", type: "t" },
      payload: { sku: "TEE" },
    });
    expect(notifier.notices[0]?.body).toContain("« l2 » (2), « l3 » (1)");
    expect(notifier.notices[0]?.body).not.toContain("l1");
  });

  it("un fait sans SKU relit tous les contingents ; le même état garde la même clé", async () => {
    const { open, supply, notifier, overpromised, book } = world();
    open("TEE", 2);
    open("CAP", 2);
    supply.set("CAP", 2);
    const handler = new ReviewPreordersOnOrderClosed(overpromised);
    await handler.handle();
    await handler.handle();
    expect(new Set(notifier.notices.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(1);
    expect(notifier.notices[0]?.body).toContain("Aucune précommande n'est touchée");
    // Signaler ne réduit rien.
    expect(book.quotas.get("o|TEE")).toMatchObject({ cap: 2 });
  });
});
