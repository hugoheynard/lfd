import { FLOW_RATE_MAX_DAYS, flowRateQuerySchema } from "../accounting-adjustment-flow-rate.js";

/**
 * La période du taux : la forme seule. Les dates sont le sujet, comparées
 * entre elles — aucune n'est lue contre l'horloge.
 */
describe("flowRateQuerySchema", () => {
  it("admet deux jours AAAA-MM-JJ dans l'ordre", () => {
    expect(flowRateQuerySchema.parse({ from: "2030-03-01", to: "2030-04-01" })).toEqual({
      from: "2030-03-01",
      to: "2030-04-01",
    });
  });

  it("refuse un jour mal écrit, ou manquant", () => {
    expect(flowRateQuerySchema.safeParse({ from: "01/03/2030", to: "2030-04-01" }).success).toBe(
      false,
    );
    expect(flowRateQuerySchema.safeParse({ from: "2030-03-01" }).success).toBe(false);
  });

  it("refuse une période vide ou à l'envers, en nommant ses deux bornes", () => {
    const same = flowRateQuerySchema.safeParse({ from: "2030-03-01", to: "2030-03-01" });
    const reversed = flowRateQuerySchema.safeParse({ from: "2030-03-02", to: "2030-03-01" });

    expect(same.success).toBe(false);
    expect(reversed.success).toBe(false);
    expect(reversed.error?.issues[0]?.message).toContain("(2030-03-01)");
    expect(reversed.error?.issues[0]?.path).toEqual(["to"]);
  });

  it(`tient ${String(FLOW_RATE_MAX_DAYS)} jours, pas un de plus`, () => {
    expect(flowRateQuerySchema.safeParse({ from: "2030-01-01", to: "2031-02-05" }).success).toBe(
      true,
    );
    const wider = flowRateQuerySchema.safeParse({ from: "2030-01-01", to: "2031-02-06" });
    expect(wider.success).toBe(false);
    expect(wider.error?.issues[0]?.message).toContain("401 jours");
  });
});
