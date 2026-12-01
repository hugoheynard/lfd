import {
  ExternalOrderNumberForeignSiteError,
  ExternalOrderNumberOwnRequiredError,
  ExternalOrderNumberRepeatedSiteError,
  ExternalOrderNumberSitesInheritOnSiteError,
} from "../errors/external-order-number-scope-errors.js";

/** La société réglée, sous son nom du moment, et ce qui est rangé pour elle. */
export interface ScopedCompany {
  readonly id: string;
  readonly name: string;
  /** Sa valeur propre, `null` sans valeur propre. */
  readonly enabled: boolean | null;
  /** « Concerne aussi ses sites » rangé ; `false` sans ligne. */
  readonly sitesInherit: boolean;
  /** Elle est le site d'un principal (`parent_company_id` posé). */
  readonly isSite: boolean;
}

/** Un de ses sites, et sa dérogation : `null` — il suit son principal. */
export interface ScopedSite {
  readonly id: string;
  readonly name: string;
  readonly override: boolean | null;
}

/** L'état que l'adaptateur relit : la société réglée et ses sites d'aujourd'hui. */
export interface ExternalOrderNumberScopeState {
  readonly company: ScopedCompany;
  /** Ses sites (`parent_company_id` = elle) ; vide pour un site ou une société seule. */
  readonly sites: readonly ScopedSite[];
}

/**
 * Ce que l'équipe demande : la case de la société, l'héritage, et les
 * dérogations citées. `own: null` : pas de valeur propre — un site qui
 * revient à son principal.
 */
export interface ExternalOrderNumberScopeRequest {
  readonly own: boolean | null;
  readonly sitesInherit: boolean;
  readonly siteOverrides: readonly {
    readonly siteId: string;
    readonly enabled: boolean | null;
  }[];
}

/** L'agent qui règle, figé sur chaque ligne écrite. */
export interface ScopeRecorder {
  readonly staffUserId: string;
  readonly name: string;
  readonly role: string;
}

/**
 * Une ligne à écrire. `enabled: null` sur un site : la dérogation retirée —
 * la ligne reste, avec la trace de qui l'a retirée.
 */
export interface ExternalOrderNumberSettingChange {
  readonly companyId: string;
  readonly companyName: string;
  readonly enabled: boolean | null;
  readonly sitesInherit: boolean;
}

/**
 * **« Ce client donne une référence de commande », pour une société et ses
 * sites** (plan `plan-numero-de-commande-externe.md`, X1, X2 et X19 ;
 * l'héritage décidé par Hugo le 2026-12-01).
 *
 * Un principal porte sa valeur propre et « concerne aussi ses sites ». Ses
 * sites suivent cette seconde case, sites créés plus tard compris, sauf
 * dérogation : la dérogation d'un site l'emporte, et la retirer le rend à
 * l'héritage — depuis la fiche du principal, ou depuis la sienne
 * (`own: null`). L'agrégat porte les règles qui peuvent refuser : un site
 * cité est un site de CETTE société, il n'est cité qu'une fois, un site ne
 * fait pas hériter — l'héritage n'a qu'un étage —, et seul un site peut
 * n'avoir pas de valeur propre.
 *
 * Seul ce qui change s'écrit : une ligne déjà dans l'état demandé ne réécrit
 * rien, ce qui rend le geste rejouable à l'identique.
 */
export class ExternalOrderNumberScope {
  private pending: readonly ExternalOrderNumberSettingChange[] = [];
  private recorder: ScopeRecorder | null = null;
  private recordedAtValue: Date | null = null;

  private constructor(private readonly state: ExternalOrderNumberScopeState) {}

  static of(state: ExternalOrderNumberScopeState): ExternalOrderNumberScope {
    return new ExternalOrderNumberScope(state);
  }

  get companyId(): string {
    return this.state.company.id;
  }

  get companyName(): string {
    return this.state.company.name;
  }

  /** Les lignes que le geste écrit ; vide : rien ne change. */
  get changes(): readonly ExternalOrderNumberSettingChange[] {
    return this.pending;
  }

  /** L'agent du geste ; `null` tant que rien n'est réglé. */
  get recordedBy(): ScopeRecorder | null {
    return this.recorder;
  }

  /** L'instant du geste ; `null` tant que rien n'est réglé. */
  get recordedAt(): Date | null {
    return this.recordedAtValue;
  }

  /**
   * Règle la société, l'héritage de ses sites et les dérogations citées. Un
   * site absent de la demande n'est pas touché.
   *
   * @returns `false` : tout est déjà dans l'état demandé, rien à écrire.
   * @throws {ExternalOrderNumberSitesInheritOnSiteError} un site qui ferait hériter.
   * @throws {ExternalOrderNumberOwnRequiredError} « comme le principal » hors d'un site.
   * @throws {ExternalOrderNumberForeignSiteError} un site cité n'est pas un site de la société.
   * @throws {ExternalOrderNumberRepeatedSiteError} un site est cité deux fois.
   */
  set(request: ExternalOrderNumberScopeRequest, at: Date, recorder: ScopeRecorder): boolean {
    const { company } = this.state;
    if (company.isSite && request.sitesInherit) {
      throw new ExternalOrderNumberSitesInheritOnSiteError(company.name);
    }
    if (!company.isSite && request.own === null) {
      throw new ExternalOrderNumberOwnRequiredError(company.name);
    }
    const overrides = this.citedSites(request);
    const changes = [
      ownChangeOf(company, request),
      ...overrides.map(({ site, enabled }) => overrideChangeOf(site, enabled)),
    ].filter((change): change is ExternalOrderNumberSettingChange => change !== null);
    if (changes.length === 0) {
      return false;
    }
    this.pending = changes;
    this.recorder = recorder;
    this.recordedAtValue = at;
    return true;
  }

  /** Les sites cités, retrouvés parmi ceux de la société, dans l'ordre de la demande. */
  private citedSites(
    request: ExternalOrderNumberScopeRequest,
  ): readonly { readonly site: ScopedSite; readonly enabled: boolean | null }[] {
    const known = new Map(this.state.sites.map((site) => [site.id, site]));
    const seen = new Set<string>();
    return request.siteOverrides.map(({ siteId, enabled }) => {
      const site = known.get(siteId);
      if (site === undefined) {
        throw new ExternalOrderNumberForeignSiteError(this.state.company.name);
      }
      if (seen.has(siteId)) {
        throw new ExternalOrderNumberRepeatedSiteError(site.name);
      }
      seen.add(siteId);
      return { site, enabled };
    });
  }
}

/** La ligne de la société réglée, ou `null` : elle est déjà dans cet état. */
function ownChangeOf(
  company: ScopedCompany,
  request: ExternalOrderNumberScopeRequest,
): ExternalOrderNumberSettingChange | null {
  if (company.enabled === request.own && company.sitesInherit === request.sitesInherit) {
    return null;
  }
  return {
    companyId: company.id,
    companyName: company.name,
    enabled: request.own,
    sitesInherit: request.sitesInherit,
  };
}

/** La dérogation d'un site, ou `null` : elle est déjà dans cet état. */
function overrideChangeOf(
  site: ScopedSite,
  enabled: boolean | null,
): ExternalOrderNumberSettingChange | null {
  if (site.override === enabled) {
    return null;
  }
  return { companyId: site.id, companyName: site.name, enabled, sitesInherit: false };
}
