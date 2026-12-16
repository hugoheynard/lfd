import {
  IncomingSupplyReader,
  type IncomingSupply,
} from "../../../../purchasing/channels/index.js";
import type { IncomingStock } from "../../../channels/incoming-stock.reader.js";
import { TransfersInTransit } from "../../domain/ports/transfers-in-transit.js";
import { AssembledIncomingStock } from "../assembled-incoming-stock.js";
import { withBins } from "../stock-with-bins.js";

class FixedSupply extends IncomingSupplyReader {
  incomingOf(): Promise<ReadonlyMap<string, readonly IncomingSupply[]>> {
    return Promise.resolve(
      new Map([
        [
          "TEE",
          [
            {
              sku: "TEE",
              warehouseId: "w",
              pieces: 10,
              expectedOn: "2000-02-01",
              source: { kind: "shipment", id: "c", reference: "MSKU" },
            },
          ],
        ],
      ]),
    );
  }
}

class FixedTransit extends TransfersInTransit {
  carrying(): Promise<readonly IncomingStock[]> {
    const source = { kind: "transfer", id: "t", reference: "TR-2000-0001" } as const;
    return Promise.resolve([
      { sku: "TEE", locationId: "s", pieces: 3, expectedOn: "2000-01-10", source },
    ]);
  }
}

describe("AssembledIncomingStock", () => {
  it("réunit achats et transferts, l'arrivée la plus proche d'abord", async () => {
    const incoming = await new AssembledIncomingStock(
      new FixedSupply(),
      new FixedTransit(),
    ).incomingOf(["TEE", "CAP"]);
    expect([...incoming.keys()]).toEqual(["TEE"]);
    expect(
      incoming
        .get("TEE")
        ?.map(({ locationId, pieces, source }) => [locationId, pieces, source.kind]),
    ).toEqual([
      ["s", 3, "transfer"],
      ["w", 10, "shipment"],
    ]);
  });
});

describe("withBins", () => {
  it("rend à chaque emplacement ses adresses, même partagées", () => {
    const stock = (locationId: string) => ({
      sku: "TEE",
      locationId,
      locationName: locationId,
      locationKind: "warehouse" as const,
      onHand: 1,
      reserved: 0,
      available: 1,
      computed: false,
    });
    const bin = (locationId: string, quantity: number) => ({
      sku: "TEE",
      locationId,
      binId: "b",
      binCode: "A-1",
      quantity,
    });
    const views = withBins([stock("w"), stock("o")], [bin("w", 4), bin("o", 2)]);
    expect(views.map((view) => view.bins)).toEqual([
      [{ binId: "b", binCode: "A-1", quantity: 4 }],
      [{ binId: "b", binCode: "A-1", quantity: 2 }],
    ]);
  });
});
