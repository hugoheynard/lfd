import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { Company } from "../../../domain/entities/company.js";
import { SubAccountFollows } from "../../../domain/entities/sub-account-follows.js";
import {
  chaletCompany,
  principalCompany,
} from "../../../domain/entities/__tests__/company-hierarchy-fixtures.js";
import {
  carriedActivation,
  FixedPendingSites,
  FixedReachability,
} from "../../commands/__tests__/carried-activation-doubles.js";
import {
  CallLog,
  FollowsReaderOver,
  InMemoryCompanies,
  InMemoryFollows,
} from "../../commands/__tests__/hierarchy-doubles.js";
import { CarriedSitesCascade } from "../carried-sites-cascade.js";

const clock = new FixedClock(new Date("2030-03-01T08:00:00.000Z"));
const AGENT = { staffUserId: "staff_1", name: "Lou Martin", role: "Commerciale" };

function chaletFollowingBilling(): SubAccountFollows {
  const follows = SubAccountFollows.none("chalet");
  follows.follow(
    "billing",
    chaletCompany(),
    principalCompany(),
    new Date(clock.now().getTime() - 60_000),
  );
  return follows;
}

function world(input: {
  readonly principal?: Company;
  readonly follows?: readonly SubAccountFollows[];
  readonly reachable?: readonly string[];
}) {
  const log = new CallLog();
  const companies = new InMemoryCompanies(
    log,
    new Map([
      ["groupe", input.principal ?? principalCompany()],
      ["chalet", chaletCompany()],
    ]),
  );
  const follows = new InMemoryFollows(
    log,
    new Map((input.follows ?? [chaletFollowingBilling()]).map((f) => [f.companyId, f])),
  );
  const events = new RecordingPublisher();
  const activation = carriedActivation({
    companies,
    follows: new FollowsReaderOver(follows),
    reachability: new FixedReachability(new Set(input.reachable ?? ["chalet"])),
    clock,
    events,
  });
  return { companies, events, activation };
}

describe("CarriedSiteActivation — le site porté s'active au geste de l'équipe", () => {
  it("porté et joignable : actif, enregistré, et un fait `company.activated` en forme `carried`", async () => {
    const w = world({});

    expect(await w.activation.tryActivate("chalet", AGENT)).toBe(true);

    expect(w.companies.saved.map((c) => c.id)).toEqual(["chalet"]);
    expect(w.companies.saved[0]?.status).toBe("active");
    expect(w.companies.saved[0]?.toPersistence().activatedBy).toEqual(AGENT);
    expect(w.events.traced[0]?.journalFact()).toMatchObject({
      type: "company.activated",
      subjectId: "chalet",
      payload: {
        subjectLabel: "Chalet Edelweiss",
        mode: "carried",
        carriedBy: { id: "groupe", name: "Alpes Chalets" },
      },
    });
  });

  it.each<[string, Parameters<typeof world>[0]]>([
    ["sans numéro", { reachable: [] }],
    ["sans suivi de la facturation", { follows: [] }],
    ["sous un principal en attente", { principal: principalCompany("pending") }],
    ["sous un principal suspendu", { principal: principalCompany("suspended") }],
  ])("%s : reste en attente, rien n'est écrit ni journalisé", async (_case, input) => {
    const w = world(input);

    expect(await w.activation.tryActivate("chalet", AGENT)).toBe(false);

    expect(w.companies.saved).toEqual([]);
    expect(w.events.traced).toEqual([]);
  });

  it("un compte inconnu ne lève pas", async () => {
    const w = world({});

    await expect(w.activation.tryActivate("inconnu", AGENT)).resolves.toBe(false);
  });
});

describe("CarriedSitesCascade — un principal actif porte ses sites en attente", () => {
  it("active chacun des sites que le principal porte, et rend ceux qui l'ont été", async () => {
    const w = world({});
    const sites = new FixedPendingSites(new Map([["groupe", ["chalet", "inconnu"]]]));

    const activated = await new CarriedSitesCascade(sites, w.activation, clock).activateSitesOf(
      "groupe",
      AGENT,
    );

    expect(sites.asked).toEqual(["groupe"]);
    expect(activated).toEqual(["chalet"]);
  });
});
