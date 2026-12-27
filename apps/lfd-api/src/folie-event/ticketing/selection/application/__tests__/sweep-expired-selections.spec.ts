import { HoldSeatsCommand } from "../hold-seats.js";
import { OpenSelectionCommand } from "../open-selection.js";
import { ReleaseHoldCommand } from "../release-hold.js";
import { newSecret } from "./selection-doubles.js";
import { selectionScene } from "./selection-scene.js";

describe("SweepExpiredSelectionsHandler et ReleaseHoldHandler", () => {
  it("le balayage rend les places des échues, une seule fois", async () => {
    const scene = selectionScene();
    const opened = await scene.opener.execute(
      new OpenSelectionCommand(
        "annees-80",
        { email: "a@example.fr", name: "A", language: "fr" },
        "ip",
        newSecret(),
      ),
    );
    await scene.holder.execute(
      new HoldSeatsCommand(opened.id, opened.secret, "s1", [{ ticketTypeId: "t1", count: 3 }]),
    );
    expect(await scene.sweeper.execute()).toEqual({ expired: 0, abandoned: 0, settled: 0 });
    scene.advance(10);
    expect(await scene.sweeper.execute()).toEqual({ expired: 1, abandoned: 0, settled: 0 });
    expect(scene.stock.taken).toBe(0);
    expect(await scene.sweeper.execute()).toEqual({ expired: 0, abandoned: 0, settled: 0 });
    expect(scene.stock.taken).toBe(0);
  });

  it("relit d'abord les clés de la billetterie, et rend les places même si elles manquent", async () => {
    const scene = selectionScene();
    const opened = await scene.opener.execute(
      new OpenSelectionCommand(
        "annees-80",
        { email: "a@example.fr", name: "A", language: "fr" },
        "ip",
        newSecret(),
      ),
    );
    await scene.holder.execute(
      new HoldSeatsCommand(opened.id, opened.secret, "s1", [{ ticketTypeId: "t1", count: 3 }]),
    );
    scene.keys.ready = false;
    scene.advance(10);
    expect(await scene.sweeper.execute()).toEqual({ expired: 1, abandoned: 0, settled: 0 });
    expect(scene.keys.refreshed).toBe(1);
    expect(scene.stock.taken).toBe(0);
  });

  it("retirer une ligne rend ses places une seule fois", async () => {
    const scene = selectionScene();
    const opened = await scene.opener.execute(
      new OpenSelectionCommand(
        "annees-80",
        { email: "a@example.fr", name: "A", language: "fr" },
        "ip",
        newSecret(),
      ),
    );
    await scene.holder.execute(
      new HoldSeatsCommand(opened.id, opened.secret, "s1", [{ ticketTypeId: "t1", count: 3 }]),
    );
    const lineId = scene.selections.rows.get(opened.id)?.holds[0]?.id ?? "";
    await scene.releaser.execute(new ReleaseHoldCommand(opened.id, opened.secret, lineId));
    await scene.releaser.execute(new ReleaseHoldCommand(opened.id, opened.secret, lineId));
    expect(scene.stock.taken).toBe(0);
    scene.advance(10);
    expect(await scene.sweeper.execute()).toEqual({ expired: 1, abandoned: 0, settled: 0 });
    expect(scene.stock.taken).toBe(0);
  });
});
