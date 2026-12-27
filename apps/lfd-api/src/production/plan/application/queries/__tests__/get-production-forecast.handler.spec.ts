import { ArrestSetting } from "../../__tests__/plan-arrest-setting-doubles.js";
import { localToInstant } from "@lfd/contracts";

import { InMemoryDisplaySettings } from "../../../../shared/print/application/__tests__/production-display-settings-doubles.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { ExpectedDayProduction } from "../../../../channels/commerce/expected-production.reader.js";
import { ExpectedProductionReader } from "../../../../channels/commerce/expected-production.reader.js";
import {
  type ExpectedDayResupplies,
  ExpectedResuppliesReader,
} from "../../../../channels/commerce/expected-resupplies.reader.js";
import {
  AutoCloseAttemptLog,
  type DatedAttemptTrace,
} from "../../../domain/ports/auto-close-attempt-log.js";
import { ProductionPlanReader } from "../../../domain/ports/production-plan.reader.js";
import {
  type ExpectedDayPlanned,
  ExpectedPlannedReader,
} from "../../../../channels/commerce/expected-planned.reader.js";
import type { DayDemand, DayResupplyDemand } from "../../../domain/services/production-forecast.js";
import type { ServiceRange } from "../../../../day/index.js";
import { GetProductionForecastHandler } from "../get-production-forecast.handler.js";
import { GetProductionForecastQuery } from "../get-production-forecast.query.js";
import { ClosedDaysTable, SettingsReader, stopRulesOf } from "../../__tests__/settings-doubles.js";
import { CutoffRules } from "../../../../channels/commerce/__tests__/order-cutoff-doubles.js";

/** L'instant de la maison `time` le jour `day` — les dates sont le SUJET, l'horloge est fixée. */
function at(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new TypeError(`heure locale inexistante : ${day} ${time}`);
  }
  return instant;
}

/** La trace des tentatives, doublée : posée par le test, filtrée sur la plage. */
class AttemptLog extends AutoCloseAttemptLog {
  constructor(readonly rows: DatedAttemptTrace[] = []) {
    super();
  }

  between(range: ServiceRange): Promise<readonly DatedAttemptTrace[]> {
    return Promise.resolve(
      this.rows.filter((row) => row.day >= range.from.value && row.day <= range.to.value),
    );
  }
}

interface World {
  readonly clock: FixedClock;
  /** L'heure limite générale du commerce : la veille à 20:00 par défaut. */
  readonly cutoffs: CutoffRules;
  readonly closedDays: ClosedDaysTable;
  readonly attempts: AttemptLog;
  /** Le rangement du fournil ; absent = personne ne l'a posé. */
  readonly display?: InMemoryDisplaySettings;
  /** Qui arrête le plan ; absent = automatique. */
  readonly arrest?: ArrestSetting;
}

function world(now: Date = at("2026-09-03", "10:00")): World {
  return {
    clock: new FixedClock(now),
    cutoffs: new CutoffRules([{ daysBefore: 1, time: "20:00", graceMinutes: 0 }]),
    closedDays: new ClosedDaysTable(),
    attempts: new AttemptLog(),
  };
}

function handlerOf(
  plan: ProductionPlanReader,
  expected: ExpectedProductionReader,
  w: World = world(),
  resupplies: ExpectedResuppliesReader = new ResuppliesStub([]),
  planned: ExpectedPlannedReader = new PlannedStub([]),
): GetProductionForecastHandler {
  return new GetProductionForecastHandler(
    plan,
    expected,
    w.clock,
    new SettingsReader(w.closedDays),
    w.attempts,
    stopRulesOf(w.cutoffs),
    resupplies,
    (w.display ?? new InMemoryDisplaySettings()).reader(),
    planned,
    w.arrest ?? new ArrestSetting(),
  );
}

/** Les brouillons du planificateur, doublés. */
class PlannedStub extends ExpectedPlannedReader {
  constructor(private readonly days: readonly ExpectedDayPlanned[]) {
    super();
  }

  plannedBetween(): Promise<readonly ExpectedDayPlanned[]> {
    return Promise.resolve(this.days);
  }
}

/** Le plan arrêté, doublé : il retient la plage qu'on lui a demandée. */
class PlanStub extends ProductionPlanReader {
  asked: ServiceRange | null = null;

  constructor(
    private readonly days: readonly DayDemand[],
    private readonly frozen: readonly DayResupplyDemand[] = [],
  ) {
    super();
  }

  arrestedBetween(range: ServiceRange): Promise<readonly DayDemand[]> {
    this.asked = range;
    return Promise.resolve(this.days);
  }

  arrestedResuppliesBetween(): Promise<readonly DayResupplyDemand[]> {
    return Promise.resolve(this.frozen);
  }
}

/** Les réassorts pour demain envoyés au commerce, doublés. */
class ResuppliesStub extends ExpectedResuppliesReader {
  asked: ServiceRange | null = null;

  constructor(private readonly days: readonly ExpectedDayResupplies[]) {
    super();
  }

  expectedBetween(range: ServiceRange): Promise<readonly ExpectedDayResupplies[]> {
    this.asked = range;
    return Promise.resolve(this.days);
  }
}

/** Le commerce, doublé. Même mémoire de la plage reçue. */
class ExpectedStub extends ExpectedProductionReader {
  asked: ServiceRange | null = null;

  constructor(private readonly days: readonly ExpectedDayProduction[]) {
    super();
  }

  expectedBetween(range: ServiceRange): Promise<readonly ExpectedDayProduction[]> {
    this.asked = range;
    return Promise.resolve(this.days);
  }
}

describe("GetProductionForecastHandler", () => {
  it("sert la matrice de la plage demandée, les deux sources arbitrées", async () => {
    const plan = new PlanStub([
      {
        day: "2026-09-03",
        items: [{ sku: "PAI-BAG", productName: "Baguette", quantity: 186, saleUnit: "piece" }],
        orderCount: 12,
      },
    ]);
    const expected = new ExpectedStub([
      {
        day: "2026-09-05",
        items: [{ sku: "PAI-BAG", productName: "Baguette", quantity: 410, saleUnit: "piece" }],
        orderCount: 47,
      },
    ]);

    const view = await handlerOf(plan, expected).execute(
      new GetProductionForecastQuery("2026-09-03", "2026-09-05"),
    );

    // Chaque colonne porte l'instant de son arrêt automatique : la veille à 20:00 (2026-10-21).
    const closesAt = (eve: string): string => at(eve, "20:00").toISOString();
    expect(view.days).toEqual([
      {
        date: "2026-09-03",
        totalUnits: 186,
        resupplyUnits: 0,
        plannedUnits: 0,
        orderCount: 12,
        closed: true,
        state: "closed",
        closesAt: closesAt("2026-09-02"),
      },
      {
        date: "2026-09-04",
        totalUnits: 0,
        resupplyUnits: 0,
        plannedUnits: 0,
        orderCount: 0,
        closed: false,
        state: "open",
        closesAt: closesAt("2026-09-03"),
      },
      {
        date: "2026-09-05",
        totalUnits: 410,
        resupplyUnits: 0,
        plannedUnits: 0,
        orderCount: 47,
        closed: false,
        state: "open",
        closesAt: closesAt("2026-09-04"),
      },
    ]);
    expect(view.lines).toEqual([
      {
        sku: "PAI-BAG",
        productName: "Baguette",
        saleUnit: "piece",
        quantities: [186, 0, 410],
        resupplyQuantities: [0, 0, 0],
        plannedQuantities: [0, 0, 0],
        totalUnits: 596,
      },
    ]);
    expect(view.peakDate).toBe("2026-09-05");
    expect(view.totalUnits).toBe(596);
  });

  /**
   * La couche « planifié, non commandé » (`le-previsionnel.md`) : un brouillon
   * ne se fabrique qu'en devenant une commande.
   */
  describe("les brouillons du planificateur", () => {
    const query = new GetProductionForecastQuery("2026-09-03", "2026-09-05");
    const arrested = new PlanStub([
      {
        day: "2026-09-03",
        items: [{ sku: "PAI-BAG", productName: "Baguette", quantity: 186, saleUnit: "piece" }],
        orderCount: 12,
      },
    ]);
    const demand = new ExpectedStub([
      {
        day: "2026-09-05",
        items: [{ sku: "PAI-BAG", productName: "Baguette", quantity: 410, saleUnit: "piece" }],
        orderCount: 47,
      },
    ]);
    const drafts = new PlannedStub([
      {
        day: "2026-09-03",
        items: [{ sku: "PAI-BAG", productName: "Baguette", quantity: 99, saleUnit: "piece" }],
      },
      {
        day: "2026-09-05",
        items: [
          { sku: "PAI-BAG", productName: "Baguette", quantity: 40, saleUnit: "piece" },
          { sku: "VIE-CRO", productName: "Croissant", quantity: 30, saleUnit: "piece" },
        ],
      },
    ]);

    it("n'entrent jamais dans les totaux, le pic, le compte de commandes ni l'état", async () => {
      const without = await handlerOf(arrested, demand).execute(query);
      const view = await handlerOf(arrested, demand, world(), undefined, drafts).execute(query);

      expect(view.totalUnits).toBe(without.totalUnits);
      expect(view.peakDate).toBe(without.peakDate);
      expect(
        view.days.map((day) => [day.totalUnits, day.orderCount, day.closed, day.state]),
      ).toEqual(without.days.map((day) => [day.totalUnits, day.orderCount, day.closed, day.state]));
      expect(view.days.map((day) => day.plannedUnits)).toEqual([0, 0, 70]);
    });

    it("ne pose rien sur une journée arrêtée, et ajoute la ligne d'un article seulement planifié", async () => {
      const view = await handlerOf(arrested, demand, world(), undefined, drafts).execute(query);

      expect(view.lines.map((line) => [line.sku, line.quantities, line.plannedQuantities])).toEqual(
        [
          ["PAI-BAG", [186, 0, 410], [0, 0, 40]],
          ["VIE-CRO", [0, 0, 0], [0, 0, 30]],
        ],
      );
      expect(view.lines.find((line) => line.sku === "VIE-CRO")?.totalUnits).toBe(0);
    });
  });

  it("porte le rangement du fournil : sous-catégories éteintes par défaut, affichées si posées", async () => {
    const query = new GetProductionForecastQuery("2026-09-03", "2026-09-03");
    const unset = await handlerOf(new PlanStub([]), new ExpectedStub([])).execute(query);
    const posed = await handlerOf(new PlanStub([]), new ExpectedStub([]), {
      ...world(),
      display: InMemoryDisplaySettings.showing(),
    }).execute(query);

    expect([unset.showSubcategories, posed.showSubcategories]).toEqual([false, true]);
  });

  it("interroge les DEUX sources sur la même plage", async () => {
    const plan = new PlanStub([]);
    const expected = new ExpectedStub([]);

    await handlerOf(plan, expected).execute(
      new GetProductionForecastQuery("2026-09-03", "2026-09-09"),
    );

    expect(plan.asked?.days).toHaveLength(7);
    expect(expected.asked?.from.value).toBe("2026-09-03");
    expect(expected.asked?.to.value).toBe("2026-09-09");
  });

  it("refuse une plage à l'envers — le refus vient du domaine, pas de la route", async () => {
    const handler = handlerOf(new PlanStub([]), new ExpectedStub([]));
    await expect(
      handler.execute(new GetProductionForecastQuery("2026-09-09", "2026-09-03")),
    ).rejects.toThrow(/précède/u);
  });

  it("compte les réassorts à part : figés d'une journée close, envoyés d'une journée ouverte", async () => {
    const baguettes = (quantity: number) => [
      { sku: "PAI-BAG", productName: "Baguette", quantity, saleUnit: "piece" as const },
    ];
    // Le 3 est clos : ses 6 baguettes de réassort sont DÉJÀ dans les 186 du compte (R3a).
    const plan = new PlanStub(
      [{ day: "2026-09-03", items: baguettes(186), orderCount: 12 }],
      [{ day: "2026-09-03", items: baguettes(6) }],
    );
    const expected = new ExpectedStub([
      { day: "2026-09-05", items: baguettes(410), orderCount: 47 },
    ]);
    // Le 3 envoyé au commerce est ignoré (journée close) ; le 4 n'a QUE des réassorts.
    const resupplies = new ResuppliesStub([
      { day: "2026-09-03", items: baguettes(99) },
      { day: "2026-09-04", items: baguettes(8) },
      { day: "2026-09-05", items: baguettes(20) },
    ]);

    const view = await handlerOf(plan, expected, world(), resupplies).execute(
      new GetProductionForecastQuery("2026-09-03", "2026-09-05"),
    );

    expect(view.days.map((day) => [day.totalUnits, day.resupplyUnits, day.orderCount])).toEqual([
      [186, 6, 12],
      [8, 8, 0],
      [430, 20, 47],
    ]);
    expect(view.lines[0]?.quantities).toEqual([186, 8, 430]);
    expect(view.lines[0]?.resupplyQuantities).toEqual([6, 8, 20]);
    expect(resupplies.asked?.from.value).toBe("2026-09-03");
  });

  describe("l'état de chaque journée, à l'heure de la maison (A3)", () => {
    const demand = (day: string, orderCount: number): ExpectedDayProduction => ({
      day,
      items: [{ sku: "PAI-BAG", productName: "Baguette", quantity: 10, saleUnit: "piece" }],
      orderCount,
    });

    async function states(w: World, plan: PlanStub, expected: ExpectedStub): Promise<string[]> {
      const view = await handlerOf(plan, expected, w).execute(
        new GetProductionForecastQuery("2026-09-02", "2026-09-06"),
      );
      return view.days.map((day) => `${day.date}:${day.state}`);
    }

    it("passée, arrêtée, en retard (demain passé l'alerte), fermée, ouverte", async () => {
      const w = world(at("2026-09-03", "20:05"));
      w.closedDays.days.set("2026-09-05", "fiche_1");
      const plan = new PlanStub([
        { day: "2026-09-02", items: [], orderCount: 1 },
        { day: "2026-09-03", items: [], orderCount: 4 },
      ]);
      const expected = new ExpectedStub([demand("2026-09-04", 2), demand("2026-09-06", 5)]);

      expect(await states(w, plan, expected)).toEqual([
        "2026-09-02:past",
        "2026-09-03:closed",
        "2026-09-04:overdue",
        "2026-09-05:closedDay",
        "2026-09-06:open",
      ]);
    });

    it("lit l'heure limite générale : demain n'est en retard qu'à la fin du rattrapage", async () => {
      const w = world(at("2026-09-03", "20:05"));
      w.cutoffs.current = [{ daysBefore: 1, time: "20:00", graceMinutes: 60 }];
      const expected = new ExpectedStub([demand("2026-09-04", 2)]);

      expect(await states(w, new PlanStub([]), expected)).toContain("2026-09-04:open");
      w.clock.set(at("2026-09-03", "21:00"));
      expect(await states(w, new PlanStub([]), expected)).toContain("2026-09-04:overdue");
    });

    it("une tentative automatique en suspens depuis plus de quinze minutes met la journée en retard", async () => {
      const w = world(at("2026-09-03", "21:20"));
      w.attempts.rows.push({
        day: "2026-09-06",
        outcome: "pending",
        attemptedAt: at("2026-09-03", "21:00"),
      });

      expect(await states(w, new PlanStub([]), new ExpectedStub([]))).toContain(
        "2026-09-06:overdue",
      );
    });
  });
});

describe("qui arrête le plan, au prévisionnel", () => {
  const query = new GetProductionForecastQuery("2026-09-03", "2026-09-05");
  const demand = new ExpectedStub([
    {
      day: "2026-09-04",
      items: [{ sku: "PAI-BAG", productName: "Baguette", quantity: 4, saleUnit: "piece" }],
      orderCount: 1,
    },
  ]);

  it("en manuel : la colonne qui attend le dit, avec l'instant du secours, sans retard", async () => {
    const w = {
      ...world(at("2026-09-03", "20:30")),
      arrest: ArrestSetting.manual({ daysBefore: 0, time: "04:00" }),
    };
    const view = await handlerOf(new PlanStub([]), demand, w).execute(query);

    expect(view.days.map((day) => [day.date, day.state, day.manualArrest])).toEqual([
      [
        "2026-09-03",
        "open",
        { awaiting: false, fallbackAt: at("2026-09-03", "04:00").toISOString() },
      ],
      [
        "2026-09-04",
        "open",
        { awaiting: true, fallbackAt: at("2026-09-04", "04:00").toISOString() },
      ],
      [
        "2026-09-05",
        "open",
        { awaiting: false, fallbackAt: at("2026-09-05", "04:00").toISOString() },
      ],
    ]);
  });

  it("en automatique : le champ est absent", async () => {
    const view = await handlerOf(new PlanStub([]), demand).execute(query);

    expect(view.days.some((day) => "manualArrest" in day)).toBe(false);
  });
});
