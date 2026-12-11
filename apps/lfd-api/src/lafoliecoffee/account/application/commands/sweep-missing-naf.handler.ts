import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { CompaniesWithoutNafReader } from "../../domain/ports/companies-without-naf.reader.js";
import { CompanyNafWriter } from "../../domain/ports/company-naf.writer.js";
import { CompanyRepository } from "../../domain/ports/company.repository.js";
import { EstablishmentDirectory } from "../../domain/ports/establishment-directory.js";
import { nightlyNafBatch } from "../../domain/services/nightly-naf-batch.js";
import { type MissingNafReport, SweepMissingNafCommand } from "./sweep-missing-naf.command.js";

/**
 * Une par une, pour rester sous la limite de débit de l'annuaire. Cinquante, car
 * il attend jusqu'à 5 s par réponse : en panne, la passe dure quatre minutes au
 * plus.
 */
export const NAF_SWEEP_BATCH = 50;

const DAY_MS = 86_400_000;

/**
 * Le filet de `OnCompanyDeclaredResolveNaf`, qui n'essaie qu'une fois : une
 * panne de l'annuaire à la déclaration laissait la société sans code jusqu'au
 * prochain changement de SIRET.
 *
 * @sans-journal une donnée publique recopiée de l'annuaire, pas une décision :
 * personne ne l'a changée, et le SIRET dont elle découle est déjà journalisé.
 * L'abonné qui l'écrit à la déclaration ne la journalise pas non plus.
 */
@CommandHandler(SweepMissingNafCommand)
export class SweepMissingNafHandler implements ICommandHandler<
  SweepMissingNafCommand,
  MissingNafReport
> {
  constructor(
    private readonly missing: CompaniesWithoutNafReader,
    private readonly companies: CompanyRepository,
    private readonly nafWriter: CompanyNafWriter,
    private readonly directory: EstablishmentDirectory,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<MissingNafReport> {
    const ids = await this.missing.ids();
    const night = Math.floor(this.clock.now().getTime() / DAY_MS);
    const batch = nightlyNafBatch(ids, night, NAF_SWEEP_BATCH);
    let filled = 0;
    for (const id of batch) {
      if (await this.fill(id)) {
        filled += 1;
      }
    }
    return { missing: ids.length, tried: batch.length, filled };
  }

  private async fill(companyId: string): Promise<boolean> {
    const company = await this.companies.load(companyId);
    const siret = company?.siret ?? null;
    if (company === null || siret === null) {
      return false;
    }
    const naf = await this.directory.resolveNaf(siret.value);
    if (naf === null) {
      return false;
    }
    company.assignNaf(naf);
    await this.nafWriter.saveNaf(company);
    return true;
  }
}
