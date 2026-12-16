import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { Transfer } from "../transfer.js";

export const AT = new Date(0);

/** Un entrepôt (adresses GENERAL et A-1), son en-ligne, sa quarantaine, une boutique, le transit. */
export function places() {
  const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
  warehouse.addBin("w-a1", "A-1");
  return {
    warehouse,
    online: StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse }),
    quarantine: StockLocation.openQuarantine({
      id: "q",
      name: "Quarantaine",
      binId: "q-1",
      host: warehouse,
    }),
    shop: StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" }),
    transit: StockLocation.openTransit({ id: "t", name: "Transit", binId: "t-1" }),
  };
}

/** De l'entrepôt à la boutique : 5 TEE et 2 CAP, attendus un jour fixe que rien ne compare à l'horloge. */
export function draft(expectedArrivalOn: string | null = "2000-01-10"): Transfer {
  const { warehouse, shop } = places();
  return Transfer.draft({
    id: "tr",
    reference: "TR-2000-0001",
    origin: warehouse,
    destination: shop,
    expectedArrivalOn,
    lines: [
      { sku: "TEE", quantity: 5 },
      { sku: "CAP", quantity: 2 },
    ],
    draftedAt: AT,
  });
}

export function prepared(expectedArrivalOn: string | null = "2000-01-10"): Transfer {
  const transfer = draft(expectedArrivalOn);
  transfer.prepare(AT);
  return transfer;
}

export const ALL_PICKED = [
  { binId: "w-a1", sku: "TEE", quantity: 3 },
  { binId: "w-gen", sku: "TEE", quantity: 2 },
  { binId: "w-gen", sku: "CAP", quantity: 2 },
];

export function shipped(): Transfer {
  const transfer = prepared();
  transfer.setPicks(ALL_PICKED);
  transfer.ship(AT);
  return transfer;
}
