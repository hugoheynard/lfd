import {
  setReservedVisibilityPayloadSchema,
  type ArticleReservationView,
  type CompanyReservedArticlesView,
  type MadeToOrderMarkView,
  type SetReservedVisibilityPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { ReleaseArticleCommand } from "../application/commands/release-article.command.js";
import { ReserveArticleCommand } from "../application/commands/reserve-article.command.js";
import { SetReservedVisibilityCommand } from "../application/commands/set-reserved-visibility.command.js";
import { GetArticleReservationQuery } from "../application/queries/get-article-reservation.query.js";
import { ListCompanyReservedArticlesQuery } from "../application/queries/list-company-reserved-articles.query.js";
import { ListMadeToOrderMarksQuery } from "../application/queries/list-made-to-order-marks.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les articles sur mesure et leur réservation** (plan
 * `documentation/catalogue/plan-articles-sur-mesure.md`, lot L1a) : régler la
 * visibilité, réserver à une société, retirer. Marquer « sur mesure » n'est
 * plus ici depuis R3-1 (2026-11-02, § 13 D2) : c'est la case de la fiche, au
 * référentiel (`PUT /pim/catalogue/products/:id/custom-recipe`).
 *
 * Surface À PART, `lfc_made_to_order` (Hugo, 2026-10-30) : décider du
 * masquage (`lfc_catalog`) n'emporte pas de dire à qui un article est réservé.
 * Les lectures demandent `read` — la liste des réservataires d'un article
 * nomme des clients — et les gestes `write`, déduits du verbe. La garde se
 * pose par contrôleur : c'est pour elle que ces routes ne vivent pas dans
 * `AdminCatalogController`.
 */
@Controller("admin/catalog")
@AdminSurface("lfc_made_to_order")
export class AdminMadeToOrderController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les articles qui portent un réglage — l'écran les joint au catalogue par SKU. */
  @Get("made-to-order")
  @AgentRead("Les articles marqués sur mesure, et leur visibilité")
  marks(): Promise<MadeToOrderMarkView[]> {
    return this.queries.execute<ListMadeToOrderMarksQuery, MadeToOrderMarkView[]>(
      new ListMadeToOrderMarksQuery(),
    );
  }

  /** Les articles réservés à une société, et ceux de son principal. */
  @Get("reservations/:companyId")
  @AgentRead("Les articles réservés à un client et à son compte principal")
  ofCompany(@Param("companyId") companyId: string): Promise<CompanyReservedArticlesView> {
    return this.queries.execute<ListCompanyReservedArticlesQuery, CompanyReservedArticlesView>(
      new ListCompanyReservedArticlesQuery(companyId),
    );
  }

  @Get(":sku/reservation")
  @AgentRead("Le client à qui un article est réservé")
  ofArticle(@Param("sku") sku: string): Promise<ArticleReservationView> {
    return this.queries.execute<GetArticleReservationQuery, ArticleReservationView>(
      new GetArticleReservationQuery(sku),
    );
  }

  @Put(":sku/reserved-visibility")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose la visibilité réservée : rejouée, le réglage ne change pas et le fait n'est journalisé que sur un changement",
  )
  async setReservedVisibility(
    @Param("sku") sku: string,
    @Body(new ZodBody(setReservedVisibilityPayloadSchema)) payload: SetReservedVisibilityPayload,
  ): Promise<void> {
    await this.commands.execute<SetReservedVisibilityCommand, void>(
      new SetReservedVisibilityCommand(sku, payload.visibility),
    );
  }

  /** Réserver : idempotent, un second appel ne change rien. */
  @Put(":sku/reservations/:companyId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "réserve l'article à la société : rejouée, la réservation existe déjà, `reserve` rend faux et rien n'est journalisé",
  )
  async reserve(
    @Param("sku") sku: string,
    @Param("companyId") companyId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ReserveArticleCommand, void>(
      new ReserveArticleCommand(sku, companyId, staffUserId),
    );
  }

  /** Retirer : idempotent ; l'écran a fait confirmer, le geste est journalisé. */
  @Delete(":sku/reservations/:companyId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "libère l'article : rejouée, il n'y a plus de réservation, `release` rend faux et rien n'est journalisé",
  )
  async release(@Param("sku") sku: string, @Param("companyId") companyId: string): Promise<void> {
    await this.commands.execute<ReleaseArticleCommand, void>(
      new ReleaseArticleCommand(sku, companyId),
    );
  }
}
