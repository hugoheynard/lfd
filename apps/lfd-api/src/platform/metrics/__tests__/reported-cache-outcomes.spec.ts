import { CacheLookupReporter } from "../../observability/cache-lookup-reporter.js";
import { InMemoryCacheOutcomes } from "../in-memory-cache-outcomes.js";
import { lookupOf, ReportedCacheOutcomes } from "../reported-cache-outcomes.js";
import { FixedClock } from "../../time/fixed-clock.js";

/** Les issues de cache comptées pour la Santé, et signalées à Sentry. */
class RecordingReporter extends CacheLookupReporter {
  readonly reports: string[] = [];

  report(cache: string, hit: boolean): void {
    this.reports.push(`${cache}:${String(hit)}`);
  }
}

class FailingReporter extends CacheLookupReporter {
  report(): void {
    throw new Error("Sentry indisponible");
  }
}

const NOW = new Date(Date.UTC(2030, 2, 12, 9, 0));

describe("lookupOf", () => {
  it("lit hit et memory comme servis", () => {
    expect(lookupOf("hit")).toBe(true);
    expect(lookupOf("memory")).toBe(true);
  });

  it("lit les lectures comme non servies", () => {
    for (const outcome of ["miss", "stale", "stamp_moved", "load", "in-transaction", "unstamped"]) {
      expect(lookupOf(outcome)).toBe(false);
    }
  });

  it("ne compte pas la vie de l'écoute, ni une issue inconnue", () => {
    expect(lookupOf("connected")).toBeNull();
    expect(lookupOf("heartbeat")).toBeNull();
    expect(lookupOf("quelque-chose")).toBeNull();
  });
});

describe("ReportedCacheOutcomes", () => {
  it("compte pour la Santé et signale chaque passage", () => {
    const memory = new InMemoryCacheOutcomes(new FixedClock(NOW));
    const reporter = new RecordingReporter();
    const outcomes = new ReportedCacheOutcomes(memory, reporter);

    outcomes.record("companies/staff", "hit");
    outcomes.record("companies/staff", "miss");
    outcomes.record("stamp-feed", "connected");

    expect(reporter.reports).toEqual(["companies/staff:true", "companies/staff:false"]);
    expect(memory.read().map((tally) => tally.cache)).toEqual(["companies/staff", "stamp-feed"]);
  });

  it("une panne du signalement ne fait pas échouer le cache", () => {
    const memory = new InMemoryCacheOutcomes(new FixedClock(NOW));
    const outcomes = new ReportedCacheOutcomes(memory, new FailingReporter());

    expect(() => {
      outcomes.record("pricing", "hit");
    }).not.toThrow();
    expect(memory.read()).toHaveLength(1);
  });
});
