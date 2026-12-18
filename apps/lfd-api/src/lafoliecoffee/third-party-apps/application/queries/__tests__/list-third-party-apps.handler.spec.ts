import type { ThirdPartyAppState } from "../../../domain/entities/third-party-app.js";
import { ThirdPartyAppListing } from "../../../domain/ports/third-party-app-listing.js";
import { ListThirdPartyAppsHandler } from "../list-third-party-apps.handler.js";
import { ListThirdPartyAppsQuery } from "../list-third-party-apps.query.js";

const AT = new Date("2026-12-18T10:00:00.000Z");

class FixedListing extends ThirdPartyAppListing {
  readonly asked: boolean[] = [];
  constructor(private readonly states: readonly ThirdPartyAppState[]) {
    super();
  }
  listed(includeArchived: boolean): Promise<readonly ThirdPartyAppState[]> {
    this.asked.push(includeArchived);
    return Promise.resolve(this.states);
  }
}

describe("ListThirdPartyAppsHandler", () => {
  it("rend les applications, l'archivage en instant ISO", async () => {
    const listing = new FixedListing([
      { id: "a1", name: "Deliveroo", archivedAt: AT, createdAt: AT, createdByStaffId: "s" },
      { id: "a2", name: "Uber Eats", archivedAt: null, createdAt: AT, createdByStaffId: "s" },
    ]);

    const view = await new ListThirdPartyAppsHandler(listing).execute(
      new ListThirdPartyAppsQuery(true),
    );

    expect(listing.asked).toEqual([true]);
    expect(view.apps).toEqual([
      { id: "a1", name: "Deliveroo", archivedAt: AT.toISOString() },
      { id: "a2", name: "Uber Eats", archivedAt: null },
    ]);
  });
});
