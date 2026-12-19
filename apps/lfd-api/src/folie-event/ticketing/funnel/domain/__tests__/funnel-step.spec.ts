import { funnelPassages } from "../funnel-step.js";

const EVENT = { legalEntityId: "arcs", eventId: "e1" };

describe("funnelPassages — un passage par séance, au jour de Paris (plan-e4, § 5.7)", () => {
  it("compte une séance une fois, quel que soit le nombre de gardes", () => {
    // Les dates sont le sujet : seul le jour de Paris qu'elles donnent compte.
    const at = new Date("2026-06-10T12:00:00.000Z");
    expect(funnelPassages(EVENT, ["s1", "s2", "s1"], "paying", at)).toEqual([
      { ...EVENT, sessionId: "s1", step: "paying", day: "2026-06-10" },
      { ...EVENT, sessionId: "s2", step: "paying", day: "2026-06-10" },
    ]);
  });

  it("range un geste de 23 h 30 UTC l'été au lendemain, comme Paris le vit", () => {
    const at = new Date("2026-06-10T23:30:00.000Z");
    expect(funnelPassages(EVENT, ["s1"], "held", at)[0]?.day).toBe("2026-06-11");
  });

  it("aucune séance, aucun passage", () => {
    expect(funnelPassages(EVENT, [], "expired", new Date("2026-06-10T12:00:00.000Z"))).toEqual([]);
  });
});
