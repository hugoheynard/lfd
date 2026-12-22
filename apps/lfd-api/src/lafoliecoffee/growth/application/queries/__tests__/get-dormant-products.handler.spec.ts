import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { ServedProductTally } from "../../../domain/dormant/dormant-products.js";
import { DormantProductsReader } from "../../../domain/ports/dormant-products.reader.js";
import { GetDormantProductsHandler } from "../get-dormant-products.handler.js";
import { GetDormantProductsQuery } from "../get-dormant-products.query.js";

class FakeReader extends DormantProductsReader {
  readonly days: string[] = [];
  servedProducts(today: string): Promise<readonly ServedProductTally[]> {
    this.days.push(today);
    return Promise.resolve([
      {
        sku: "NEVER",
        name: "Jamais",
        familyName: "Pains",
        receivedOn: "2026-11-01",
        lastOrderedOn: null,
      },
      {
        sku: "AWAKE",
        name: "Éveillé",
        familyName: "Pains",
        receivedOn: "2026-11-01",
        lastOrderedOn: "2026-12-10",
      },
      {
        sku: "ASLEEP",
        name: "Endormi",
        familyName: "Pains",
        receivedOn: "2026-11-01",
        lastOrderedOn: "2026-11-02",
      },
    ]);
  }
}

describe("GetDormantProductsHandler", () => {
  it("lit le catalogue jusqu'au jour de Paris et compte les jours depuis lui", async () => {
    const reader = new FakeReader();
    // 23 h 30 UTC : déjà le lendemain à Paris.
    const view = await new GetDormantProductsHandler(
      reader,
      new FixedClock(new Date("2026-12-10T23:30:00.000Z")),
    ).execute(new GetDormantProductsQuery(30));
    expect(reader.days).toEqual(["2026-12-11"]);
    expect(view.since).toBe("2026-11-11");
    expect(view.neverOrdered.map((row) => row.sku)).toEqual(["NEVER"]);
    expect(view.asleep.map((row) => row.sku)).toEqual(["ASLEEP"]);
  });
});
