import {
  curveWeeksOf,
  isEmptyWindow,
  measuredPeriodOf,
  spanOf,
  weekStartOf,
} from "../flow-rate-period.js";

/**
 * La période comptée et les semaines de la courbe. Les jours sont le sujet,
 * comparés entre eux et à un « aujourd'hui » passé en paramètre : aucune
 * horloge n'est lue.
 */
const TODAY = "2030-07-17"; // un mercredi
const MEASURE_DAY = "2030-06-03"; // un lundi

describe("measuredPeriodOf", () => {
  it("compte la période entière quand elle est mesurée et passée", () => {
    expect(measuredPeriodOf({ from: "2030-07-01", to: "2030-07-08" }, MEASURE_DAY, TODAY)).toEqual({
      measured: true,
      window: { from: "2030-07-01", to: "2030-07-08" },
    });
  });

  it("borne au jour de mesure une période qui commence avant — le jour de mesure compté", () => {
    expect(measuredPeriodOf({ from: "2030-05-01", to: "2030-06-10" }, MEASURE_DAY, TODAY)).toEqual({
      measured: true,
      window: { from: "2030-06-03", to: "2030-06-10" },
    });
  });

  it("🔴 une période qui finit avant le jour de mesure est non mesurée, jamais 100 %", () => {
    expect(measuredPeriodOf({ from: "2030-05-01", to: "2030-06-01" }, MEASURE_DAY, TODAY)).toEqual({
      measured: false,
    });
    // `to` est exclu : une période qui s'arrête AU jour de mesure n'en compte aucun.
    expect(measuredPeriodOf({ from: "2030-05-01", to: MEASURE_DAY }, MEASURE_DAY, TODAY)).toEqual({
      measured: false,
    });
  });

  it("ne compte pas aujourd'hui : une commande du jour n'entre qu'au lendemain", () => {
    expect(measuredPeriodOf({ from: "2030-07-01", to: "2030-08-01" }, MEASURE_DAY, TODAY)).toEqual({
      measured: true,
      window: { from: "2030-07-01", to: TODAY },
    });
  });

  it("une période future est mesurée mais vide", () => {
    const period = measuredPeriodOf({ from: "2030-08-01", to: "2030-09-01" }, MEASURE_DAY, TODAY);
    expect(period).toEqual({ measured: true, window: { from: "2030-08-01", to: "2030-08-01" } });
    expect(period.measured && isEmptyWindow(period.window)).toBe(true);
  });
});

describe("weekStartOf", () => {
  it("rend le lundi, du lundi au dimanche", () => {
    expect(weekStartOf("2030-07-15")).toBe("2030-07-15");
    expect(weekStartOf(TODAY)).toBe("2030-07-15");
    expect(weekStartOf("2030-07-21")).toBe("2030-07-15");
    expect(weekStartOf("2030-07-22")).toBe("2030-07-22");
  });

  it("traverse un changement de mois et d'année", () => {
    expect(weekStartOf("2031-01-01")).toBe("2030-12-30");
  });
});

describe("curveWeeksOf", () => {
  it("rend les douze dernières semaines, la semaine en cours comprise, de la plus ancienne à la plus récente", () => {
    const weeks = curveWeeksOf(TODAY, "2030-01-07", 12);

    expect(weeks).toHaveLength(12);
    expect(weeks[0]).toEqual({
      weekStart: "2030-04-29",
      window: { from: "2030-04-29", to: "2030-05-06" },
    });
    // La semaine en cours s'arrête à aujourd'hui, exclu.
    expect(weeks[11]).toEqual({
      weekStart: "2030-07-15",
      window: { from: "2030-07-15", to: TODAY },
    });
  });

  it("🔴 les semaines d'avant la mesure sont non mesurées, celle de la mesure commence au jour de mesure", () => {
    const weeks = curveWeeksOf(TODAY, "2030-07-03", 12);

    expect(weeks.slice(0, 9).every((week) => week.window === null)).toBe(true);
    expect(weeks[9]).toEqual({
      weekStart: "2030-07-01",
      window: { from: "2030-07-03", to: "2030-07-08" },
    });
    expect(weeks[10]?.window).toEqual({ from: "2030-07-08", to: "2030-07-15" });
  });

  it("un lundi, la semaine en cours est mesurée mais ne compte encore aucun jour", () => {
    const weeks = curveWeeksOf("2030-07-15", MEASURE_DAY, 12);
    const current = weeks[11]?.window;

    expect(current).toEqual({ from: "2030-07-15", to: "2030-07-15" });
    expect(current !== undefined && current !== null && isEmptyWindow(current)).toBe(true);
  });
});

describe("spanOf", () => {
  it("couvre toutes les fenêtres qui comptent un jour, et ignore les autres", () => {
    expect(
      spanOf([
        { from: "2030-06-10", to: "2030-06-17" },
        null,
        { from: "2030-07-15", to: "2030-07-15" },
        { from: "2030-05-01", to: "2030-05-08" },
      ]),
    ).toEqual({ from: "2030-05-01", to: "2030-06-17" });
  });

  it("rend `null` sans aucune fenêtre qui compte", () => {
    expect(spanOf([null, { from: "2030-07-15", to: "2030-07-15" }])).toBeNull();
    expect(spanOf([])).toBeNull();
  });
});
