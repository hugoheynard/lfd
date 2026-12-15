import { shippable } from "../../../shipment/domain/entities/__tests__/shipment-fixtures.js";
import {
  ShippableItemsReader,
  type ShippableItem,
} from "../../../shipment/domain/ports/shippable-items.js";
import { ListItemsToShipHandler, ListItemsToShipQuery } from "../list-items-to-ship.js";
import { KnownArticles } from "../../../../catalogue/channels/__tests__/known-articles.js";

/** Rend ce qu'on lui pose, et retient ce qu'on lui a demandé. */
class StubItems extends ShippableItemsReader {
  readonly asked: { supplierId: string; exceptShipmentId: string | null }[] = [];

  constructor(private readonly items: readonly ShippableItem[]) {
    super();
  }

  ofSupplier(
    supplierId: string,
    exceptShipmentId: string | null,
  ): Promise<readonly ShippableItem[]> {
    this.asked.push({ supplierId, exceptShipmentId });
    return Promise.resolve(this.items);
  }
}

describe("ListItemsToShipHandler", () => {
  it("rend le reste de chaque article, et ne montre ni l'épuisé ni le sur-expédié", async () => {
    const reader = new StubItems([
      shippable({ orderItemId: "a", ordered: 100, shippedElsewhere: 30 }),
      shippable({ orderItemId: "b", ordered: 50, shippedElsewhere: 50 }),
      shippable({ orderItemId: "c", ordered: 10, shippedElsewhere: 25 }),
      shippable({ orderItemId: "d", ordered: 1, shippedElsewhere: 0 }),
    ]);
    const listed = await new ListItemsToShipHandler(reader, new KnownArticles()).execute(
      new ListItemsToShipQuery("sup-1"),
    );
    expect(listed.map(({ orderItemId, remaining }) => [orderItemId, remaining])).toEqual([
      ["a", 70],
      ["d", 1],
    ]);
  });

  // Aucun conteneur n'est « refait » ici : tout ce que les autres emportent compte.
  it("lit pour ce fournisseur, sans exclure aucun conteneur", async () => {
    const reader = new StubItems([]);
    expect(
      await new ListItemsToShipHandler(reader, new KnownArticles()).execute(
        new ListItemsToShipQuery("sup-7"),
      ),
    ).toEqual([]);
    expect(reader.asked).toEqual([{ supplierId: "sup-7", exceptShipmentId: null }]);
  });

  it("garde l'ordre de passage des commandes que le lecteur rend", async () => {
    const reader = new StubItems([
      shippable({ orderItemId: "old", orderReference: "PO-1" }),
      shippable({ orderItemId: "new", orderReference: "PO-2" }),
    ]);
    const listed = await new ListItemsToShipHandler(reader, new KnownArticles()).execute(
      new ListItemsToShipQuery("sup-1"),
    );
    expect(listed.map(({ orderReference }) => orderReference)).toEqual(["PO-1", "PO-2"]);
  });
});
