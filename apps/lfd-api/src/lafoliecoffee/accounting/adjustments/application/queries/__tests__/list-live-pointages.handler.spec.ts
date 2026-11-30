import type { LivePointage } from "../../../domain/ports/live-pointages.reader.js";
import { LivePointagesReader } from "../../../domain/ports/live-pointages.reader.js";
import { ListLivePointagesHandler } from "../list-live-pointages.handler.js";
import { ListLivePointagesQuery } from "../list-live-pointages.query.js";

class StubPointages extends LivePointagesReader {
  readonly asked: (readonly string[])[] = [];
  constructor(private readonly live: readonly LivePointage[]) {
    super();
  }
  liveOf(orderIds: readonly string[]): Promise<readonly LivePointage[]> {
    this.asked.push(orderIds);
    return Promise.resolve(this.live.filter((p) => orderIds.includes(p.orderId)));
  }
}

const AT = new Date(Date.UTC(2026, 0, 1, 9));

describe("ListLivePointagesHandler", () => {
  it("rend les seules commandes pointées, en une lecture pour toute la page", async () => {
    const reader = new StubPointages([
      { orderId: "o1", pointedAt: AT, pointedByStaffId: "s1", note: "" },
    ]);

    const view = await new ListLivePointagesHandler(reader).execute(
      new ListLivePointagesQuery(["o1", "o2"]),
    );

    expect(view).toEqual({ pointages: [{ orderId: "o1", pointedAt: AT.toISOString() }] });
    expect(reader.asked).toEqual([["o1", "o2"]]);
  });
});
