import { CompanySnapshots, type CompanySnapshot } from "../company-snapshot.js";

/** Les sociétés connues, par leur identifiant ; garde ce qu'on lui a demandé. */
export class KnownCompanies extends CompanySnapshots {
  readonly asked: string[] = [];
  private readonly known: ReadonlySet<string>;

  constructor(...known: readonly string[]) {
    super();
    this.known = new Set(known);
  }

  of(companyId: string): Promise<CompanySnapshot | null> {
    this.asked.push(companyId);
    return Promise.resolve(this.known.has(companyId) ? snapshot(companyId) : null);
  }

  async ofMany(companyIds: readonly string[]): Promise<ReadonlyMap<string, CompanySnapshot>> {
    const found = await Promise.all(companyIds.map((companyId) => this.of(companyId)));
    return new Map(found.flatMap((company) => (company === null ? [] : [[company.id, company]])));
  }
}

function snapshot(id: string): CompanySnapshot {
  return {
    id,
    status: "active",
    archived: false,
    parentCompanyId: null,
    grantedTerms: [],
    directDebitBlocked: false,
    formeJuridique: "SAS",
    raisonSociale: "Café de Test SAS",
    enseigne: "",
    siren: "",
    reference: "C-T00001",
    preferredPickupAddressId: null,
  };
}
