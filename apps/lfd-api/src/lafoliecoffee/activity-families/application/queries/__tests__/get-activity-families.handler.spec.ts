import { ActivityFamilyCatalog } from "../../../domain/entities/activity-family-catalog.js";
import { ActivityFamiliesReading } from "../../../domain/ports/activity-families.reading.js";
import { GetActivityFamiliesHandler } from "../get-activity-families.handler.js";

class FixedReading extends ActivityFamiliesReading {
  catalog(): Promise<ActivityFamilyCatalog> {
    return Promise.resolve(
      ActivityFamilyCatalog.rehydrate([
        { id: "hospitality", label: "Hôtellerie", prefixes: ["55"] },
        { id: "restaurant", label: "Restauration", prefixes: ["561", "562"] },
      ]),
    );
  }
}

describe("GetActivityFamiliesHandler", () => {
  it("rend les familles réglées dans leur ordre, sans les deux cases fixes", async () => {
    await expect(new GetActivityFamiliesHandler(new FixedReading()).execute()).resolves.toEqual({
      families: [
        { id: "hospitality", label: "Hôtellerie", prefixes: ["55"] },
        { id: "restaurant", label: "Restauration", prefixes: ["561", "562"] },
      ],
    });
  });
});
