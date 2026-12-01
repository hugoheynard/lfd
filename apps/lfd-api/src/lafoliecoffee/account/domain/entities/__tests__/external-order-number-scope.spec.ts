import {
  ExternalOrderNumberForeignSiteError,
  ExternalOrderNumberOwnRequiredError,
  ExternalOrderNumberRepeatedSiteError,
  ExternalOrderNumberSitesInheritOnSiteError,
} from "../../errors/external-order-number-scope-errors.js";
import { ExternalOrderNumberScope } from "../external-order-number-scope.js";

/**
 * « Ce client donne une référence de commande » (§ 1, § 1, § 1 ; l'héritage décidé
 * par Hugo le 2026-12-01) : un principal, « concerne aussi ses sites », et
 * les dérogations de ses sites. L'instant n'est comparé à aucune horloge.
 */

const AT = new Date("2026-12-01T09:00:00.000Z");
const AGENT = { staffUserId: "staff_1", name: "Colette Martin", role: "commercial" };

function principal(
  own: { readonly enabled: boolean | null; readonly sitesInherit: boolean } = {
    enabled: null,
    sitesInherit: false,
  },
  overrides: Readonly<Record<string, boolean | null>> = {
    site_a: null,
    site_b: null,
    site_c: null,
  },
): ExternalOrderNumberScope {
  return ExternalOrderNumberScope.of({
    company: { id: "co_groupe", name: "Groupe des Chalets", isSite: false, ...own },
    sites: Object.entries(overrides).map(([id, override]) => ({
      id,
      name: `Chalet ${id.slice(-1).toUpperCase()}`,
      override,
    })),
  });
}

describe("ExternalOrderNumberScope.set", () => {
  it("coche le principal, l'héritage, et une dérogation « non » sur un site", () => {
    const scope = principal();

    const changed = scope.set(
      { own: true, sitesInherit: true, siteOverrides: [{ siteId: "site_b", enabled: false }] },
      AT,
      AGENT,
    );

    expect(changed).toBe(true);
    expect(scope.changes).toEqual([
      {
        companyId: "co_groupe",
        companyName: "Groupe des Chalets",
        enabled: true,
        sitesInherit: true,
      },
      { companyId: "site_b", companyName: "Chalet B", enabled: false, sitesInherit: false },
    ]);
    expect([scope.recordedAt, scope.recordedBy]).toEqual([AT, AGENT]);
  });

  it("rejoué à l'identique : rien à écrire", () => {
    const scope = principal(
      { enabled: true, sitesInherit: true },
      { site_a: null, site_b: false, site_c: null },
    );

    const changed = scope.set(
      { own: true, sitesInherit: true, siteOverrides: [{ siteId: "site_b", enabled: false }] },
      AT,
      AGENT,
    );

    expect(changed).toBe(false);
    expect(scope.changes).toEqual([]);
    expect(scope.recordedBy).toBeNull();
  });

  it("retirer une dérogation l'écrit `null` : la ligne reste, le site suit son principal", () => {
    const scope = principal({ enabled: true, sitesInherit: true }, { site_b: false });

    scope.set(
      { own: true, sitesInherit: true, siteOverrides: [{ siteId: "site_b", enabled: null }] },
      AT,
      AGENT,
    );

    expect(scope.changes).toEqual([
      { companyId: "site_b", companyName: "Chalet B", enabled: null, sitesInherit: false },
    ]);
  });

  it("retirer une dérogation qu'un site n'a pas n'est pas un geste", () => {
    const scope = principal({ enabled: true, sitesInherit: true }, { site_a: null });

    expect(
      scope.set(
        { own: true, sitesInherit: true, siteOverrides: [{ siteId: "site_a", enabled: null }] },
        AT,
        AGENT,
      ),
    ).toBe(false);
  });

  it("décocher l'héritage seul réécrit la ligne du principal, ses dérogations restent", () => {
    const scope = principal({ enabled: true, sitesInherit: true }, { site_b: false });

    scope.set({ own: true, sitesInherit: false, siteOverrides: [] }, AT, AGENT);

    expect(scope.changes).toEqual([
      {
        companyId: "co_groupe",
        companyName: "Groupe des Chalets",
        enabled: true,
        sitesInherit: false,
      },
    ]);
  });

  it("une société jamais réglée qu'on règle à « non » écrit sa ligne ; rejouée, plus rien", () => {
    const scope = principal({ enabled: null, sitesInherit: false }, {});

    expect(scope.set({ own: false, sitesInherit: false, siteOverrides: [] }, AT, AGENT)).toBe(true);
    expect(
      principal({ enabled: false, sitesInherit: false }, {}).set(
        { own: false, sitesInherit: false, siteOverrides: [] },
        AT,
        AGENT,
      ),
    ).toBe(false);
  });

  it("un site seul règle sa propre ligne : sa dérogation", () => {
    const site = ExternalOrderNumberScope.of({
      company: { id: "site_a", name: "Chalet A", enabled: null, sitesInherit: false, isSite: true },
      sites: [],
    });

    site.set({ own: false, sitesInherit: false, siteOverrides: [] }, AT, AGENT);

    expect(site.changes).toEqual([
      { companyId: "site_a", companyName: "Chalet A", enabled: false, sitesInherit: false },
    ]);
  });

  it("un site en dérogation revient à son principal par sa propre fiche : `own: null`", () => {
    const site = ExternalOrderNumberScope.of({
      company: {
        id: "site_b",
        name: "Chalet B",
        enabled: false,
        sitesInherit: false,
        isSite: true,
      },
      sites: [],
    });

    const changed = site.set({ own: null, sitesInherit: false, siteOverrides: [] }, AT, AGENT);

    expect(changed).toBe(true);
    expect(site.changes).toEqual([
      { companyId: "site_b", companyName: "Chalet B", enabled: null, sitesInherit: false },
    ]);
  });

  it("un site qui suit déjà son principal : « comme le principal » n'est pas un geste", () => {
    const site = ExternalOrderNumberScope.of({
      company: { id: "site_a", name: "Chalet A", enabled: null, sitesInherit: false, isSite: true },
      sites: [],
    });

    expect(site.set({ own: null, sitesInherit: false, siteOverrides: [] }, AT, AGENT)).toBe(false);
    expect(site.changes).toEqual([]);
  });

  it.each([
    ["un principal", principal()],
    [
      "une société seule",
      ExternalOrderNumberScope.of({
        company: {
          id: "co_seule",
          name: "Hôtel Seul",
          enabled: true,
          sitesInherit: false,
          isSite: false,
        },
        sites: [],
      }),
    ],
  ])("refuse « comme le principal » sur %s : personne dont hériter", (_, scope) => {
    expect(() =>
      scope.set({ own: null, sitesInherit: false, siteOverrides: [] }, AT, AGENT),
    ).toThrow(ExternalOrderNumberOwnRequiredError);
    expect(scope.changes).toEqual([]);
  });

  it("refuse « concerne aussi ses sites » sur un site : l'héritage n'a qu'un étage", () => {
    const site = ExternalOrderNumberScope.of({
      company: { id: "site_a", name: "Chalet A", enabled: null, sitesInherit: false, isSite: true },
      sites: [],
    });

    expect(() => site.set({ own: true, sitesInherit: true, siteOverrides: [] }, AT, AGENT)).toThrow(
      ExternalOrderNumberSitesInheritOnSiteError,
    );
    expect(site.changes).toEqual([]);
  });

  it("refuse un site qui n'est pas un des siens, sans rien retenir", () => {
    const scope = principal();

    expect(() =>
      scope.set(
        {
          own: true,
          sitesInherit: true,
          siteOverrides: [
            { siteId: "site_a", enabled: true },
            { siteId: "site_d_autre_groupe", enabled: true },
          ],
        },
        AT,
        AGENT,
      ),
    ).toThrow(ExternalOrderNumberForeignSiteError);
    expect(scope.changes).toEqual([]);
  });

  it("le refus nomme le principal, pas l'identifiant inconnu", () => {
    expect(() =>
      principal().set(
        { own: true, sitesInherit: false, siteOverrides: [{ siteId: "site_x", enabled: true }] },
        AT,
        AGENT,
      ),
    ).toThrow(/n'est pas un site de Groupe des Chalets/u);
  });

  it("refuse un site cité deux fois, sous son nom", () => {
    expect(() =>
      principal().set(
        {
          own: true,
          sitesInherit: true,
          siteOverrides: [
            { siteId: "site_b", enabled: true },
            { siteId: "site_b", enabled: null },
          ],
        },
        AT,
        AGENT,
      ),
    ).toThrow(ExternalOrderNumberRepeatedSiteError);
  });
});
