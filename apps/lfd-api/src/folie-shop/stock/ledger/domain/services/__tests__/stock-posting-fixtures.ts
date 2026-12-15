import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import type { PostingLocations } from "../stock-placement.js";

/** Un entrepôt (deux adresses), son en-ligne, une boutique, le transit. */
export function postingWorld(): {
  readonly warehouse: StockLocation;
  readonly online: StockLocation;
  readonly shop: StockLocation;
  readonly transit: StockLocation;
  readonly locations: PostingLocations;
} {
  const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
  warehouse.addBin("w-a1", "A-1");
  const online = StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse });
  const shop = StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" });
  const transit = StockLocation.openTransit({ id: "t", name: "Transit", binId: "t-bin" });
  const locations = new Map([warehouse, online, shop, transit].map((l) => [l.id, l]));
  return { warehouse, online, shop, transit, locations };
}
