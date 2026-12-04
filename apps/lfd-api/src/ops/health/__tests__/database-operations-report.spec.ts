import type { Instant } from "../../../platform/context/request-context.js";
import { SchemaOpsCounter } from "../../../platform/database/schema-ops.counter.js";
import { Clock } from "../../../platform/time/clock.js";
import { databaseOperationsReport, TOP_MODELS } from "../database-operations-report.js";

describe("databaseOperationsReport — qui consomme la base", () => {
  it("se tait tant que rien n'a été compté", () => {
    expect(databaseOperationsReport(new SchemaOpsCounter(new MovingClock()))).toBeNull();
  });

  it("se tait sous une seconde d'observation : un taux n'y serait que du bruit", () => {
    const counter = new SchemaOpsCounter(new MovingClock());
    counter.record("Company");

    expect(databaseOperationsReport(counter)).toBeNull();
  });

  it("rend la répartition par schéma et par modèle, depuis la première opération", () => {
    const clock = new MovingClock();
    const counter = new SchemaOpsCounter(clock);
    const since = clock.now();
    counter.record("Lead");
    counter.record("Company");
    counter.record("Company");
    clock.advance(60_000);

    expect(databaseOperationsReport(counter)).toEqual({
      since: since.toISOString(),
      schemas: [
        { name: "public", schema: "public", operations: 2, perMinute: 2 },
        { name: "growth", schema: "growth", operations: 1, perMinute: 1 },
      ],
      models: [
        { name: "Company", schema: "public", operations: 2, perMinute: 2 },
        { name: "Lead", schema: "growth", operations: 1, perMinute: 1 },
      ],
    });
  });

  it("borne la liste des modèles", () => {
    const clock = new MovingClock();
    const counter = new SchemaOpsCounter(clock);
    for (let i = 0; i <= TOP_MODELS; i++) {
      counter.record(`Model${i}`);
    }
    clock.advance(60_000);

    expect(databaseOperationsReport(counter)?.models).toHaveLength(TOP_MODELS);
  });
});

/** Une horloge qu'on avance à la main. */
class MovingClock extends Clock {
  private current = new Date("2026-08-19T12:00:00.000Z");

  now(): Instant {
    return this.current;
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
