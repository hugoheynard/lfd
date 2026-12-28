import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { OpenSession } from "../../../../programme/channels/index.js";
import {
  NOW,
  openSession,
  Sessions,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { RecordScreenStepsCommand, RecordScreenStepsHandler } from "../record-screen-steps.js";
import { RecordingFunnelTally } from "./funnel-doubles.js";

function scene(open: OpenSession | null = openSession()) {
  const log: string[] = [];
  const tally = new RecordingFunnelTally();
  const handler = new RecordScreenStepsHandler(
    new Sessions(log, open),
    tally,
    new DirectUnitOfWork(),
    new FixedClock(NOW),
  );
  return { log, tally, handler };
}

describe("RecordScreenSteps — ce que l'écran a vu (plan-e4, § 5.7)", () => {
  it("compte chaque étape, ne lit chaque séance qu'une fois", async () => {
    const { log, tally, handler } = scene();
    await handler.execute(
      new RecordScreenStepsCommand([
        { sessionId: "s1", step: "viewed" },
        { sessionId: "s1", step: "selected" },
        { sessionId: "s1", step: "viewed" },
      ]),
    );
    expect(log).toEqual(["séance lue"]);
    expect(tally.steps()).toEqual(["viewed@s1", "selected@s1", "viewed@s1"]);
    expect(tally.passages[0]).toMatchObject({ legalEntityId: "arcs", eventId: "e1" });
  });

  it("se tait sur une séance inconnue ou un événement fermé", async () => {
    const unknown = scene(null);
    await unknown.handler.execute(
      new RecordScreenStepsCommand([{ sessionId: "x", step: "viewed" }]),
    );
    expect(unknown.tally.passages).toEqual([]);

    const closed = scene(openSession({ status: "closed" }));
    await closed.handler.execute(
      new RecordScreenStepsCommand([{ sessionId: "s1", step: "viewed" }]),
    );
    expect(closed.tally.passages).toEqual([]);
  });
});
