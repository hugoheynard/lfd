import { Injectable } from "@nestjs/common";

import {
  CompanySnapshots,
  type CompanySnapshot,
} from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { PayerTradeNamesReader } from "../domain/ports/payer-trade-names.reader.js";

/**
 * Les noms des sociétés par la société en mémoire (`CompanySnapshots`, le
 * cache `companies` sous estampille) : le pointage nomme les mêmes payeurs à
 * chaque relecture, et une société change rarement de nom. L'estampille ne
 * sert jamais un nom périmé, et `ofMany` lit les absentes en une lecture,
 * même à froid. Une société supprimée garde ses noms : elle a pu être
 * facturée. Une enseigne vide (le défaut) est une absence ; une société
 * inconnue est absente de la carte.
 */
@Injectable()
export class SnapshotPayerTradeNamesReader extends PayerTradeNamesReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async tradeNamesOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const known = await this.snapshotsOf(companyIds);
    return new Map(
      known
        .filter((company) => company.enseigne.trim() !== "")
        .map((company) => [company.id, company.enseigne.trim()]),
    );
  }

  async namesOf(
    companyIds: readonly string[],
  ): Promise<
    ReadonlyMap<string, { readonly tradeName: string | null; readonly legalName: string }>
  > {
    const known = await this.snapshotsOf(companyIds);
    return new Map(
      known.map((company) => [
        company.id,
        {
          tradeName: company.enseigne.trim() === "" ? null : company.enseigne.trim(),
          legalName: company.raisonSociale,
        },
      ]),
    );
  }

  private async snapshotsOf(companyIds: readonly string[]): Promise<readonly CompanySnapshot[]> {
    return [...(await this.companies.ofMany(companyIds)).values()];
  }
}
