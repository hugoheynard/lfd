import { Global, Injectable, Module } from "@nestjs/common";

import { CompanyScopes } from "../../../folie-event/programme/access/domain/ports/company-scopes.js";
import { FolieEventProgrammeModule } from "../../../folie-event/programme/programme.module.js";
import type { CompanyWall } from "../../../lafoliecoffee/growth/domain/company-wall.js";
import { CompanyWalls } from "../../../lafoliecoffee/growth/domain/ports/company-walls.js";

/** Le périmètre de Folie Event, dans les mots du journal. */
@Injectable()
export class FolieEventCompanyWalls extends CompanyWalls {
  constructor(private readonly scopes: CompanyScopes) {
    super();
  }

  async of(staffUserId: string): Promise<CompanyWall> {
    const scope = await this.scopes.of(staffUserId);
    return { visibleCompanyIds: scope.legalEntityIds };
  }
}

/**
 * **Le mur entre sociétés, relié au journal d'activité**
 * (`documentation/folie-event/plan-e1.md`, § 6). Le journal DÉCLARE « quelles
 * sociétés cette personne voit-elle ? », Folie Event y répond.
 *
 * `@Global` parce que le journal ne peut pas importer Folie Event : seule la
 * racine les connaît tous les deux.
 */
@Global()
@Module({
  imports: [FolieEventProgrammeModule],
  providers: [{ provide: CompanyWalls, useClass: FolieEventCompanyWalls }],
  exports: [CompanyWalls],
})
export class JournalCompanyWallsModule {}
