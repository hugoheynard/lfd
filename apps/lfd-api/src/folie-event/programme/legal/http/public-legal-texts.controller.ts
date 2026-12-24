import type { FolieEventLegalVersionView } from "@lfd/folie-event-contracts";
import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { SkipThrottle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { GetLegalVersionQuery } from "../application/get-legal-version.js";
import { siteKindSchema, type SiteKindParam } from "./legal-payloads.js";

/**
 * **Les textes légaux, pour le public**, sans compte : ceux du site en vigueur, et toute
 * version publiée, même remplacée, pour relire ce qu'on a accepté.
 * Adresse : `/folie-event/public/legal`.
 *
 * Sans le compteur de Nest, comme la page d'un événement : le Worker du site les lit pour
 * tous ses visiteurs.
 */
@Controller("public/legal")
@Public()
@SkipThrottle()
export class PublicLegalTextsController {
  constructor(private readonly queries: QueryBus) {}

  @Get("published/:versionId")
  version(@Param("versionId") versionId: string): Promise<FolieEventLegalVersionView> {
    return this.queries.execute<GetLegalVersionQuery, FolieEventLegalVersionView>(
      new GetLegalVersionQuery({ versionId }),
    );
  }

  @Get("site/:kind")
  inForce(
    @Param("kind", new ZodBody(siteKindSchema)) kind: SiteKindParam,
  ): Promise<FolieEventLegalVersionView> {
    return this.queries.execute<GetLegalVersionQuery, FolieEventLegalVersionView>(
      new GetLegalVersionQuery({ inForce: kind }),
    );
  }
}
