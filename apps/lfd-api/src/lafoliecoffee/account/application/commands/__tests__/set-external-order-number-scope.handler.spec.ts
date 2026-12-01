import type { ExternalOrderNumberScopePayload } from "@lfd/contracts";

import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  ExternalOrderNumberScope,
  type ExternalOrderNumberSettingChange,
} from "../../../domain/entities/external-order-number-scope.js";
import { CompanyNotFoundError } from "../../../domain/errors/account-errors.js";
import {
  ExternalOrderNumberForeignSiteError,
  ExternalOrderNumberOwnRequiredError,
  ExternalOrderNumberSitesInheritOnSiteError,
} from "../../../domain/errors/external-order-number-scope-errors.js";
import { ExternalOrderNumberScopeRepository } from "../../../domain/ports/external-order-number-scope.repository.js";
import { StaffDirectory, type StaffIdentity } from "../../../domain/ports/staff-directory.js";
import { SetExternalOrderNumberScopeCommand } from "../set-external-order-number-scope.command.js";
import { SetExternalOrderNumberScopeHandler } from "../set-external-order-number-scope.handler.js";

/**
 * Régler « Ce client donne une référence de commande » (§ 1) — l'orchestration,
 * ports doublés à la main : la société relue, l'agrégat qui juge, puis les
 * lignes et leur fait ensemble. L'instant n'est comparé qu'à lui-même.
 */

const NOW = new Date(0);

/** Les lignes rangées, par société, et chaque écriture dans l'ordre. */
class MemoryScopes extends ExternalOrderNumberScopeRepository {
  readonly rows = new Map<string, { enabled: boolean | null; sitesInherit: boolean }>();
  readonly written: ExternalOrderNumberSettingChange[] = [];
  readonly recordedBy: unknown[] = [];

  constructor(
    private readonly companies: Readonly<Record<string, { name: string; parent: string | null }>>,
  ) {
    super();
  }

  load(companyId: string): Promise<ExternalOrderNumberScope | null> {
    const company = this.companies[companyId];
    if (company === undefined) {
      return Promise.resolve(null);
    }
    const sites = Object.entries(this.companies)
      .filter(([, site]) => site.parent === companyId)
      .map(([id, site]) => ({ id, name: site.name, override: this.rows.get(id)?.enabled ?? null }));
    const own = this.rows.get(companyId);
    return Promise.resolve(
      ExternalOrderNumberScope.of({
        company: {
          id: companyId,
          name: company.name,
          enabled: own?.enabled ?? null,
          sitesInherit: own?.sitesInherit ?? false,
          isSite: company.parent !== null,
        },
        sites,
      }),
    );
  }

  save(scope: ExternalOrderNumberScope): Promise<void> {
    for (const change of scope.changes) {
      this.rows.set(change.companyId, {
        enabled: change.enabled,
        sitesInherit: change.sitesInherit,
      });
      this.written.push(change);
    }
    this.recordedBy.push(scope.recordedBy);
    return Promise.resolve();
  }
}

class KnownStaff extends StaffDirectory {
  identify(reference: string): Promise<StaffIdentity | null> {
    return Promise.resolve(
      reference === "staff_1" ? { name: "Camille", role: "commercial" } : null,
    );
  }
}

const GROUP = {
  co_groupe: { name: "Groupe des Chalets", parent: null },
  site_a: { name: "Chalet A", parent: "co_groupe" },
  site_b: { name: "Chalet B", parent: "co_groupe" },
  co_autre: { name: "Autre maison", parent: null },
} as const;

function scene() {
  const events = new RecordingPublisher();
  const scopes = new MemoryScopes(GROUP);
  const handler = new SetExternalOrderNumberScopeHandler(
    scopes,
    new KnownStaff(),
    new FixedClock(NOW),
    events,
    new DirectUnitOfWork(),
  );
  const set = (companyId: string, payload: ExternalOrderNumberScopePayload, staff = "staff_1") =>
    handler.execute(new SetExternalOrderNumberScopeCommand(companyId, staff, payload));
  return { scopes, events, set };
}

/** Le principal coché, ses sites aussi, sauf le Chalet B : un site sur deux. */
const ONE_SITE_OUT_OF_TWO: ExternalOrderNumberScopePayload = {
  own: true,
  sitesInherit: true,
  siteOverrides: [{ siteId: "site_b", enabled: false }],
};

describe("SetExternalOrderNumberScopeHandler", () => {
  it("coche le principal et ses sites sauf un, signés par l'agent", async () => {
    const h = scene();

    await h.set("co_groupe", ONE_SITE_OUT_OF_TWO);

    expect([...h.scopes.rows]).toEqual([
      ["co_groupe", { enabled: true, sitesInherit: true }],
      ["site_b", { enabled: false, sitesInherit: false }],
    ]);
    expect(h.scopes.recordedBy).toEqual([
      { staffUserId: "staff_1", name: "Camille", role: "commercial" },
    ]);
  });

  it("journalise le geste sur le principal, avec les dérogations qui changent sous leur nom", async () => {
    const h = scene();

    await h.set("co_groupe", ONE_SITE_OUT_OF_TWO);

    expect(h.events.traced.map((event) => event.journalFact())).toEqual([
      {
        type: "company.external_order_number_set",
        subjectType: "company",
        subjectId: "co_groupe",
        payload: {
          subjectLabel: "Groupe des Chalets",
          own: true,
          sitesInherit: true,
          siteOverrides: [{ company: { id: "site_b", name: "Chalet B" }, enabled: false }],
        },
      },
    ]);
  });

  it("rejoué à l'identique, même par un autre agent : rien n'est écrit ni journalisé", async () => {
    const h = scene();
    await h.set("co_groupe", ONE_SITE_OUT_OF_TWO);

    await h.set("co_groupe", ONE_SITE_OUT_OF_TWO, "inconnu");

    expect(h.scopes.written).toHaveLength(2);
    expect(h.events.traced).toHaveLength(1);
  });

  it("retirer une dérogation la remet à l'héritage, et le journal le dit", async () => {
    const h = scene();
    await h.set("co_groupe", ONE_SITE_OUT_OF_TWO);

    await h.set("co_groupe", {
      own: true,
      sitesInherit: true,
      siteOverrides: [{ siteId: "site_b", enabled: null }],
    });

    expect(h.scopes.rows.get("site_b")).toEqual({ enabled: null, sitesInherit: false });
    expect(h.events.traced.at(-1)?.journalFact().payload).toMatchObject({
      siteOverrides: [{ company: { id: "site_b", name: "Chalet B" }, enabled: null }],
    });
  });

  it("refuse le site d'une autre maison : rien n'est écrit ni journalisé", async () => {
    const h = scene();

    await expect(
      h.set("co_groupe", {
        own: true,
        sitesInherit: false,
        siteOverrides: [{ siteId: "co_autre", enabled: true }],
      }),
    ).rejects.toThrow(ExternalOrderNumberForeignSiteError);
    expect(h.scopes.written).toEqual([]);
    expect(h.events.traced).toEqual([]);
  });

  it("un site réglé seul écrit sa dérogation ; il ne fait pas hériter", async () => {
    const h = scene();

    await h.set("site_b", { own: true, sitesInherit: false, siteOverrides: [] });
    await expect(
      h.set("site_a", { own: true, sitesInherit: true, siteOverrides: [] }),
    ).rejects.toThrow(ExternalOrderNumberSitesInheritOnSiteError);

    expect([...h.scopes.rows]).toEqual([["site_b", { enabled: true, sitesInherit: false }]]);
  });

  it("un site revient à son principal par sa propre fiche : sa ligne seule, son fait seul", async () => {
    const h = scene();
    await h.set("co_groupe", ONE_SITE_OUT_OF_TWO);

    await h.set("site_b", { own: null, sitesInherit: false, siteOverrides: [] });

    expect(h.scopes.rows.get("site_b")).toEqual({ enabled: null, sitesInherit: false });
    expect(h.scopes.rows.get("co_groupe")).toEqual({ enabled: true, sitesInherit: true });
    expect(h.scopes.written.at(-1)?.companyId).toBe("site_b");
    expect(h.events.traced.at(-1)?.journalFact()).toMatchObject({
      subjectId: "site_b",
      payload: { own: null, sitesInherit: false, siteOverrides: [] },
    });
  });

  it("refuse « comme le principal » sur un principal : rien n'est écrit ni journalisé", async () => {
    const h = scene();

    await expect(
      h.set("co_groupe", { own: null, sitesInherit: true, siteOverrides: [] }),
    ).rejects.toThrow(ExternalOrderNumberOwnRequiredError);
    expect(h.scopes.written).toEqual([]);
    expect(h.events.traced).toEqual([]);
  });

  it("une société inconnue : 404", async () => {
    await expect(
      scene().set("co_inconnue", { own: true, sitesInherit: false, siteOverrides: [] }),
    ).rejects.toThrow(CompanyNotFoundError);
  });
});
