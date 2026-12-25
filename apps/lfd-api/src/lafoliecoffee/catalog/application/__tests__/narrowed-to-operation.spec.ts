import type { ShopCatalogueView, ShopOperationView } from "@lfd/contracts";

import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import type { SellableOperation } from "../../domain/ports/catalog-operations.reader.js";
import { narrowedToOperation } from "../narrowed-to-operation.js";
import { shopCatalogueOf } from "../shop-catalogue-view.js";
import { catalogItem } from "./sale-operations-doubles.js";

/** Les dates ne se comparent qu'à cette horloge-ci. */
const NOW = new FixedClock(new Date(Date.UTC(2030, 0, 5))).now();

function operation(key: string, skus: readonly string[]): SellableOperation {
  return {
    key,
    name: { fr: key },
    lede: null,
    image: null,
    announceFrom: new Date(Date.UTC(2030, 0, 1)),
    orderFrom: null,
    orderUntil: null,
    pickupFrom: "2030-01-06",
    pickupUntil: null,
    audience: "both",
    skus,
  };
}

function shop(): ShopCatalogueView {
  return shopCatalogueOf([catalogItem("GAL-001"), catalogItem("VIE-001"), catalogItem("CHO-001")], {
    operations: [operation("galette", ["GAL-001-1"]), operation("noel", ["CHO-001-1"])],
    operationOnlySkus: new Set(["GAL-001-1"]),
    audience: "public",
    now: NOW,
  });
}

const keysOf = (operations: readonly ShopOperationView[]) => operations.map(({ key }) => key);

describe("narrowedToOperation", () => {
  it("sans clé, rend la vue telle quelle", () => {
    const view = shop();

    expect(narrowedToOperation(view, null)).toBe(view);
  });

  it("garde l'opération et ses articles, et vide les rayons", () => {
    const view = shop();
    expect(view.shelves).not.toEqual([]);

    const narrowed = narrowedToOperation(view, "galette");

    expect(narrowed.items.map(({ sku }) => sku)).toEqual(["GAL-001-1"]);
    expect(keysOf(narrowed.operations)).toEqual(["galette"]);
    expect(narrowed.shelves).toEqual([]);
  });

  /** Échoue fermé : jamais le catalogue entier. */
  it("rend une vue vide quand l'opération n'est plus montrée", () => {
    expect(narrowedToOperation(shop(), "paques")).toEqual({
      shelves: [],
      items: [],
      operations: [],
    });
  });
});
