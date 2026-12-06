import type { LeadScoreView, LeadView } from "@lfd/backoffice-contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { LeadEvent } from "../../../domain/lead-score.js";
import { LeadEventSource } from "../../../domain/ports/lead-event-source.js";
import { LeadReader } from "../../../domain/ports/lead.reader.js";
import { LeadScoreStore } from "../../../domain/ports/lead-score.store.js";
import { CompanyNamer, type CompanyIdentity } from "../../../domain/ports/company-namer.js";
import { FixedArchivedCompanies } from "../../../domain/ports/__tests__/fixed-archived-companies.js";
import { RecomputeLeadScoresHandler } from "../recompute-lead-scores.handler.js";

const NOW = new Date("2026-08-20T10:00:00.000Z");

/** Source de journal doublée par EXTENSION (aucun cast interdit). */
class FakeEventSource extends LeadEventSource {
  constructor(private readonly events: LeadEvent[]) {
    super();
  }
  all(): Promise<LeadEvent[]> {
    return Promise.resolve(this.events);
  }
}

/** Reader de leads cold doublé. */
class FakeLeadReader extends LeadReader {
  constructor(private readonly leads: LeadView[] = []) {
    super();
  }
  list(): Promise<LeadView[]> {
    return Promise.resolve(this.leads);
  }
}

/** Store doublé : capture ce que le handler écrit. */
class CapturingStore extends LeadScoreStore {
  written: readonly LeadScoreView[] | null = null;
  replaceAll(rows: readonly LeadScoreView[]): Promise<void> {
    this.written = rows;
    return Promise.resolve();
  }
}

/** Annuaire doublé : capture les LOTS demandés, pour compter les allers-retours. */
class FakeCompanies extends CompanyNamer {
  readonly batches: string[][] = [];
  constructor(private readonly known: ReadonlyMap<string, CompanyIdentity> = new Map()) {
    super();
  }
  nameOf(companyId: string): Promise<CompanyIdentity | null> {
    return Promise.resolve(this.known.get(companyId) ?? null);
  }
  namesOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, CompanyIdentity>> {
    this.batches.push([...companyIds]);
    return Promise.resolve(new Map([...this.known].filter(([id]) => companyIds.includes(id))));
  }
}

/** Déclaration d'une société restée en plan — le dossier que `rescue` vise. */
function declared(companyId: string, at: string): LeadEvent {
  return {
    type: "company.declared",
    subjectType: "company",
    subjectId: companyId,
    occurredAt: new Date(at),
    actorType: "customer",
    payload: { via: "self", ownerUserId: "u_owner" },
  };
}

function ordered(subjectId: string, at: string, totalCents: number): LeadEvent {
  return {
    type: "order.placed",
    subjectType: "user",
    subjectId,
    occurredAt: new Date(at),
    actorType: "customer",
    payload: { totalCents, companyId: null },
  };
}

describe("RecomputeLeadScoresHandler", () => {
  it("dérive la queue au temps du Clock puis remplace le read-model, et rend le compte", async () => {
    const store = new CapturingStore();
    const handler = new RecomputeLeadScoresHandler(
      new FakeEventSource([declared("c1", "2026-08-18T09:00:00.000Z")]),
      new FakeLeadReader(),
      store,
      new FixedClock(NOW),
      new FakeCompanies(),
      new FixedArchivedCompanies(),
    );

    const count = await handler.execute();

    expect(count).toBe(1);
    expect(store.written).toHaveLength(1);
    expect(store.written?.[0]).toMatchObject({
      subjectId: "c1",
      play: "rescue",
      computedAt: NOW.toISOString(),
    });
  });

  it("remplace par une queue vide quand le journal ne porte aucun lead actionnable", async () => {
    const store = new CapturingStore();
    const handler = new RecomputeLeadScoresHandler(
      new FakeEventSource([]),
      new FakeLeadReader(),
      store,
      new FixedClock(NOW),
      new FakeCompanies(),
      new FixedArchivedCompanies(),
    );

    const count = await handler.execute();

    expect(count).toBe(0);
    expect(store.written).toEqual([]);
  });

  /**
   * Régression : le libellé est PERSISTÉ dans `lead_score.label` et relu tel
   * quel. Le résoudre à l'affichage aurait laissé l'identifiant en base, et le
   * lecteur suivant l'aurait réaffiché (fix 2026-09-12).
   */
  it("écrit l'enseigne dans le libellé persisté du coup rescue", async () => {
    const store = new CapturingStore();
    const companies = new FakeCompanies(
      new Map([["c_stalled", { enseigne: "Boulangerie Martin", raisonSociale: "SARL MARTIN" }]]),
    );
    const handler = new RecomputeLeadScoresHandler(
      new FakeEventSource([declared("c_stalled", "2026-08-05T09:00:00.000Z")]),
      new FakeLeadReader(),
      store,
      new FixedClock(NOW),
      companies,
      new FixedArchivedCompanies(),
    );

    await handler.execute();

    expect(store.written?.[0]).toMatchObject({ play: "rescue", label: "Boulangerie Martin" });
  });

  it("demande les enseignes en UN lot, et ne demande pas les sujets qui ne sont pas des sociétés", async () => {
    const companies = new FakeCompanies();
    const handler = new RecomputeLeadScoresHandler(
      new FakeEventSource([
        declared("c_a", "2026-08-05T09:00:00.000Z"),
        declared("c_b", "2026-08-06T09:00:00.000Z"),
        ordered("u1", "2026-08-18T09:00:00.000Z", 5000),
      ]),
      new FakeLeadReader(),
      new CapturingStore(),
      new FixedClock(NOW),
      companies,
      new FixedArchivedCompanies(),
    );

    await handler.execute();

    expect(companies.batches).toEqual([["c_a", "c_b"]]);
  });

  /** Régression (lot P3, 2026-10-25) : un particulier entrait au cockpit en `lock_in`. */
  it("n'écrit aucun particulier au read-model", async () => {
    const store = new CapturingStore();
    const handler = new RecomputeLeadScoresHandler(
      new FakeEventSource([
        ordered("u1", "2026-08-18T09:00:00.000Z", 5000),
        declared("c_a", "2026-08-05T09:00:00.000Z"),
      ]),
      new FakeLeadReader(),
      store,
      new FixedClock(NOW),
      new FakeCompanies(),
      new FixedArchivedCompanies(),
    );

    await handler.execute();

    expect(store.written?.map((row) => row.subjectId)).toEqual(["c_a"]);
  });

  it("écarte un compte supprimé : un doublon n'est pas un dossier à relancer", async () => {
    const store = new CapturingStore();
    const archived = new FixedArchivedCompanies(["c_doublon"]);
    const handler = new RecomputeLeadScoresHandler(
      new FakeEventSource([
        declared("c_doublon", "2026-08-05T09:00:00.000Z"),
        declared("c_vrai", "2026-08-06T09:00:00.000Z"),
        ordered("u1", "2026-08-18T09:00:00.000Z", 5000),
      ]),
      new FakeLeadReader(),
      store,
      new FixedClock(NOW),
      new FakeCompanies(),
      archived,
    );

    await handler.execute();

    expect(store.written?.map((row) => row.subjectId)).toEqual(["c_vrai"]);
    // Un lot, les sociétés seules : la personne `u1` n'est pas demandée.
    expect(archived.batches).toEqual([["c_doublon", "c_vrai"]]);
  });
});
