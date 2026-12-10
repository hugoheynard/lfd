import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import type { LegalEntityRecordView } from "@lfd/contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import {
  GetLegalEntityRecordQuery,
  ListLegalEntityRecordsQuery,
} from "../application/queries/legal-entity-queries.js";

/**
 * **La fiche de la société, servie par la société** — la liste et une fiche,
 * sans rien du commerce (`LegalEntityRecordView`).
 *
 * Une adresse NEUVE, `admin/legal-entities` : `GET admin/accounting/legal-entities`
 * reste au commerce, qui y sert la vue composée (prélèvement, facturation)
 * qu'un écran en ligne lit. Même surface que les écrans voisins de l'entité.
 */
@Controller("admin/legal-entities")
// Lu par l'espace Finance seul : `company_finance` y est accepté à côté de
// `b2b_accounting` (plan-espace-lfd-et-espace-lfc.md, § 2.10).
@AdminSurface("company_finance", "b2b_accounting")
export class AdminLegalEntityRecordsController {
  constructor(private readonly queries: QueryBus) {}

  /** Toutes les sociétés, archivées comprises, celles en service d'abord. */
  @Get()
  list(): Promise<readonly LegalEntityRecordView[]> {
    return this.queries.execute<ListLegalEntityRecordsQuery, readonly LegalEntityRecordView[]>(
      new ListLegalEntityRecordsQuery(),
    );
  }

  /** Une société ; 404 si l'identifiant n'en désigne aucune. */
  @Get(":id")
  one(@Param("id") id: string): Promise<LegalEntityRecordView> {
    return this.queries.execute<GetLegalEntityRecordQuery, LegalEntityRecordView>(
      new GetLegalEntityRecordQuery(id),
    );
  }
}
