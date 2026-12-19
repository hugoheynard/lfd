import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { CounterFicheAudience } from "../../../domain/counter-fiche-audience.js";
import { CounterFichePromotionPolicy } from "../../../domain/counter-fiche-promotion-policy.js";
import { CounterFicheAudienceUnchangedError } from "../../../domain/errors/counter-fiche-policy-errors.js";
import { COUNTER_FICHE_AUDIENCE_CHANGED } from "../../../domain/events/counter-fiche-audience-changed.fact.js";
import { CounterFichePromotionPolicyRepository } from "../../../domain/ports/counter-fiche-promotion-policy.repository.js";
import { ChangeCounterFicheAudienceCommand } from "../change-counter-fiche-audience.command.js";
import { ChangeCounterFicheAudienceHandler } from "../change-counter-fiche-audience.handler.js";

/** L'instant du geste : seul l'agrégat le recopie, rien ne le compare. */
const NOW = new Date(Date.UTC(2030, 0, 1, 9));

/** Le réglage en mémoire ; garde ce qui est écrit et la trace des appels. */
class InMemoryPolicies extends CounterFichePromotionPolicyRepository {
  readonly calls: string[] = [];
  readonly saved: CounterFichePromotionPolicy[] = [];

  constructor(private current: CounterFichePromotionPolicy) {
    super();
  }

  loadLocked(): Promise<CounterFichePromotionPolicy> {
    this.calls.push("loadLocked");
    return Promise.resolve(this.current);
  }

  save(policy: CounterFichePromotionPolicy): Promise<void> {
    this.calls.push("save");
    this.saved.push(policy);
    this.current = policy;
    return Promise.resolve();
  }
}

/** Une unité de travail qui dit ce qui s'est joué à l'intérieur. */
class WatchedUnitOfWork extends UnitOfWork {
  constructor(
    private readonly calls: string[],
    private readonly inner: UnitOfWork = new DirectUnitOfWork(),
  ) {
    super();
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    this.calls.push("begin");
    const result = await this.inner.run(work);
    this.calls.push("commit");
    return result;
  }
}

function scene(audience: CounterFicheAudience | null) {
  const policies = new InMemoryPolicies(
    CounterFichePromotionPolicy.rehydrate(
      audience === null
        ? null
        : { audience, revision: 2, changedAt: NOW, changedByStaffId: "stf_avant" },
    ),
  );
  const handler = new ChangeCounterFicheAudienceHandler(
    policies,
    new FixedClock(NOW),
    new WatchedUnitOfWork(policies.calls),
  );
  return { policies, handler };
}

describe("changer le réglage des fiches du comptoir", () => {
  it("charge sous verrou, change et écrit dans la même transaction, avec son fait", async () => {
    const { policies, handler } = scene("registered");

    await handler.execute(new ChangeCounterFicheAudienceCommand("guest", "stf_1"));

    expect(policies.calls).toEqual(["begin", "loadLocked", "save", "commit"]);
    const [saved] = policies.saved;
    expect(saved?.audience).toBe("guest");
    expect(saved?.changed?.durableFact()).toEqual({
      type: COUNTER_FICHE_AUDIENCE_CHANGED,
      key: `${COUNTER_FICHE_AUDIENCE_CHANGED}:3`,
      payload: { from: "registered", to: "guest", byStaffId: "stf_1", at: NOW.toISOString() },
    });
  });

  it("part du défaut quand la ligne manque", async () => {
    const { policies, handler } = scene(null);

    await handler.execute(new ChangeCounterFicheAudienceCommand("none", "stf_1"));

    expect(policies.saved[0]?.changed?.from).toBe("registered");
  });

  it("refuse la valeur déjà en vigueur, sans rien écrire", async () => {
    const { policies, handler } = scene("guest");

    await expect(
      handler.execute(new ChangeCounterFicheAudienceCommand("guest", "stf_1")),
    ).rejects.toBeInstanceOf(CounterFicheAudienceUnchangedError);
    expect(policies.saved).toEqual([]);
  });
});
