import {
  amendCompanyMercurialePayloadSchema,
  closeCompanyMercurialePayloadSchema,
  correctMercurialeWindowPayloadSchema,
  poseCompanyMercurialePayloadSchema,
  renameCompanyMercurialePayloadSchema,
  saveMercurialeDraftPayloadSchema,
  type AffectedRulesResponse,
  type AmendCompanyMercurialePayload,
  type AmendedMercurialeResponse,
  type CloseCompanyMercurialePayload,
  type CompanyPricingView,
  type CorrectMercurialeWindowPayload,
  type MercurialeAmendmentPreviewView,
  type MercurialeDraftResponse,
  type MercurialeDraftView,
  type PoseCompanyMercurialePayload,
  type RenameCompanyMercurialePayload,
  type SaveMercurialeDraftPayload,
} from "@lfd/contracts";
import { type CustomerCataloguePricesView } from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { ReadCustomerCataloguePricesQuery } from "../../orders/application/queries/read-customer-catalogue-prices.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { AmendCompanyMercurialeCommand } from "../application/commands/amend-company-mercuriale.command.js";
import { CloseCompanyMercurialeCommand } from "../application/commands/close-company-mercuriale.command.js";
import { CorrectMercurialeWindowCommand } from "../application/commands/correct-mercuriale-window.command.js";
import { PoseCompanyMercurialeCommand } from "../application/commands/pose-company-mercuriale.command.js";
import { RenameCompanyMercurialeCommand } from "../application/commands/rename-company-mercuriale.command.js";
import { DiscardMercurialeDraftCommand } from "../application/commands/discard-mercuriale-draft.command.js";
import { SaveMercurialeDraftCommand } from "../application/commands/save-mercuriale-draft.command.js";
import { ReadCompanyPricingQuery } from "../application/queries/read-company-pricing.query.js";
import { ReadMercurialeDraftQuery } from "../application/queries/read-mercuriale-draft.query.js";
import { PreviewMercurialeAmendmentQuery } from "../application/queries/preview-mercuriale-amendment.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La tarification d'UN client** — l'onglet « Tarifs » de sa fiche.
 *
 * ## Pourquoi `b2b_pricing` et non `b2b_companies`
 *
 * La fiche d'un compte s'ouvre avec `b2b_companies:read`, que portent aussi la
 * comptabilité et le support. Monter cette surface sur ce droit-là **donnerait**
 * à tout le monde la lecture des prix négociés, qui n'appartient aujourd'hui
 * qu'à qui détient `b2b_pricing`.
 *
 * On garde donc le droit de la tarification, et le front cache l'onglet à qui
 * ne l'a pas : personne ne gagne un accès, personne n'en perd. Élargir est une
 * décision à prendre à part, pas un effet de bord de l'endroit où on a rangé un
 * écran.
 *
 * ## Pourquoi un contrôleur à part de `AdminPricingController`
 *
 * Celui-là parle du catalogue — tous clients confondus —, celui-ci d'un dossier.
 * Le préfixe le dit (`/companies/:companyId`), et le mur tenant du B2B n'entre
 * pas en jeu : le staff n'appartient à aucune société, c'est `@AdminSurface` qui
 * l'autorise.
 */
@Controller("admin/pricing/companies/:companyId")
@AdminSurface("b2b_pricing")
export class AdminCompanyPricingController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Ce que ce client paie **aujourd'hui**, article par article, et ses mercuriales. */
  @Get()
  @AgentRead("La tarification d'un client : ce qu'il paie par article, et ses mercuriales")
  async read(@Param("companyId") companyId: string): Promise<CompanyPricingView> {
    return this.queries.execute<ReadCompanyPricingQuery, CompanyPricingView>(
      new ReadCompanyPricingQuery(companyId),
    );
  }

  /**
   * **Tout le catalogue au prix de ce client, aujourd'hui** — l'export de la
   * page Tarifs : son rayon, article par article, mercuriale, remise générale
   * et promotions en cours comprises, par le calcul qui facture. Société
   * inconnue → 404 ; résiliée ou supprimée → 409.
   */
  @Get("catalogue-prices")
  @AgentRead("Tout le catalogue au prix calculé d'un client, pour l'export de ses tarifs")
  async cataloguePrices(
    @Param("companyId") companyId: string,
  ): Promise<CustomerCataloguePricesView> {
    return this.queries.execute<ReadCustomerCataloguePricesQuery, CustomerCataloguePricesView>(
      new ReadCustomerCataloguePricesQuery(companyId),
    );
  }

  /**
   * **Poser une mercuriale.** Rend le nombre de règles écrites — une ligne, une
   * règle, tant que la mercuriale est à prix fixe.
   *
   * Refuse si une mercuriale couvre déjà la période sur un de ces articles, en
   * la nommant : la sortie est de la clore, et la route d'à côté le fait.
   *
   * Une fois par intention (`Idempotency-Key`) : un second envoi de même clé
   * rend la réponse d'origine sans reposer.
   */
  @Post("mercuriale")
  @HttpCode(HttpStatus.CREATED)
  async pose(
    @Param("companyId") companyId: string,
    @Body(new ZodBody(poseCompanyMercurialePayloadSchema)) payload: PoseCompanyMercurialePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<AffectedRulesResponse> {
    const affectedRules = await this.commands.execute<PoseCompanyMercurialeCommand, number>(
      new PoseCompanyMercurialeCommand(companyId, payload, staffUserId, intentKey),
    );
    return { affectedRules };
  }

  /**
   * **Clore une mercuriale en cours.** `POST` et non `DELETE` : rien n'est
   * supprimé — ses règles sont archivées, et une lecture datée d'avant la
   * clôture les retrouve. Un `DELETE` promettrait l'inverse.
   */
  @Post("mercuriale/close")
  @HttpCode(HttpStatus.OK)
  @Idempotent(
    "transition : rejouée sur une mercuriale close, l'agrégat refuse (409 ArchivedMercurialeIsSealedError) avant toute écriture ni tout acte",
  )
  async close(
    @Param("companyId") companyId: string,
    @Body(new ZodBody(closeCompanyMercurialePayloadSchema)) payload: CloseCompanyMercurialePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<AffectedRulesResponse> {
    const affectedRules = await this.commands.execute<CloseCompanyMercurialeCommand, number>(
      new CloseCompanyMercurialeCommand(companyId, payload, staffUserId),
    );
    return { affectedRules };
  }

  /**
   * **Amender une mercuriale** : un avenant daté, qui ajoute des prix et/ou
   * arrête des lignes à sa date d'effet, sans réécrire la grille. Rend
   * l'identifiant de l'avenant ; l'écran relit la fiche ensuite. Une fois
   * par intention (`Idempotency-Key`) : un second envoi de même clé rend le
   * même avenant.
   */
  @Post("mercuriale/:mercurialeId/amendments")
  @HttpCode(HttpStatus.CREATED)
  async amend(
    @Param("companyId") companyId: string,
    @Param("mercurialeId") mercurialeId: string,
    @Body(new ZodBody(amendCompanyMercurialePayloadSchema)) payload: AmendCompanyMercurialePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<AmendedMercurialeResponse> {
    const amendmentId = await this.commands.execute<AmendCompanyMercurialeCommand, string>(
      new AmendCompanyMercurialeCommand(companyId, mercurialeId, payload, staffUserId, intentKey),
    );
    return { amendmentId };
  }

  /**
   * **L'aperçu d'un avenant** : ce que le client paierait, article par article,
   * si cet avenant était enregistré, et les refus qu'il rencontrerait. `POST`
   * parce que le corps est un avenant entier ; rien n'est écrit. Répond 200.
   */
  @Post("mercuriale/:mercurialeId/amendments/preview")
  @HttpCode(HttpStatus.OK)
  @Idempotent(
    "calcul pur en POST : compose l'aperçu de l'avenant en mémoire, n'écrit rien et n'envoie rien",
  )
  async previewAmendment(
    @Param("companyId") companyId: string,
    @Param("mercurialeId") mercurialeId: string,
    @Body(new ZodBody(amendCompanyMercurialePayloadSchema)) payload: AmendCompanyMercurialePayload,
  ): Promise<MercurialeAmendmentPreviewView> {
    return this.queries.execute<PreviewMercurialeAmendmentQuery, MercurialeAmendmentPreviewView>(
      new PreviewMercurialeAmendmentQuery(companyId, mercurialeId, payload),
    );
  }

  /**
   * **Corriger les dates d'une mercuriale à venir** — son début et sa fin,
   * tant qu'elle n'a pas commencé. Rien n'est rendu : l'écran relit la fiche.
   * Une fois par intention (`Idempotency-Key`).
   */
  @Patch("mercuriale/:mercurialeId/window")
  @HttpCode(HttpStatus.NO_CONTENT)
  async correctWindow(
    @Param("companyId") companyId: string,
    @Param("mercurialeId") mercurialeId: string,
    @Body(new ZodBody(correctMercurialeWindowPayloadSchema))
    payload: CorrectMercurialeWindowPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<CorrectMercurialeWindowCommand, void>(
      new CorrectMercurialeWindowCommand(companyId, mercurialeId, payload, staffUserId, intentKey),
    );
  }

  /**
   * **Renommer une mercuriale.** `POST` et non `PATCH` : ce n'est pas la retouche
   * d'un champ, c'est un geste sur un objet — et un objet qui n'a pas d'URL à
   * lui, faute d'identité en base.
   *
   * Rend le nombre de règles renommées. Refuse si le nom est déjà pris sur la
   * même fenêtre : les deux mercuriales se confondraient à la lecture suivante.
   */
  @Post("mercuriale/rename")
  @HttpCode(HttpStatus.OK)
  @Idempotent(
    "pose un libellé, aucun prix ne bouge : rejouée, la mercuriale porte déjà ce nom, aucun acte n'est écrit, et le même nombre d'articles est rendu",
  )
  async rename(
    @Param("companyId") companyId: string,
    @Body(new ZodBody(renameCompanyMercurialePayloadSchema))
    payload: RenameCompanyMercurialePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<AffectedRulesResponse> {
    const affectedRules = await this.commands.execute<RenameCompanyMercurialeCommand, number>(
      new RenameCompanyMercurialeCommand(companyId, payload, staffUserId),
    );
    return { affectedRules };
  }

  /**
   * **Le brouillon en cours**, ou `null`.
   *
   * `draft: null` et non un 404 : « ce compte n'a pas de négociation ouverte »
   * est une réponse, pas une absence de ressource. L'écran s'en sert pour
   * choisir entre l'état vide et la reprise, et un 404 l'obligerait à traiter un
   * cas normal comme une erreur.
   *
   * Enveloppé plutôt que rendu nu : un `null` de contrôleur part en corps VIDE,
   * et « pas de brouillon » cesserait de se distinguer de « pas de corps ».
   */
  @Get("mercuriale/draft")
  @AgentRead("La mercuriale en cours de négociation d'un client")
  async draft(@Param("companyId") companyId: string): Promise<MercurialeDraftResponse> {
    const draft = await this.queries.execute<ReadMercurialeDraftQuery, MercurialeDraftView | null>(
      new ReadMercurialeDraftQuery(companyId),
    );
    return { draft };
  }

  /**
   * **Enregistrer le brouillon.** `PUT` et non `PATCH` : il se remplace entier,
   * comme la grille qu'il porte. Un brouillon fusionné ligne à ligne garderait
   * un prix qu'on vient précisément de retirer.
   */
  @Put("mercuriale/draft")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose un brouillon : rejouée, la même requête réécrit le même brouillon de la société, sans acte ni effet",
  )
  async saveDraft(
    @Param("companyId") companyId: string,
    @Body(new ZodBody(saveMercurialeDraftPayloadSchema)) payload: SaveMercurialeDraftPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SaveMercurialeDraftCommand, void>(
      new SaveMercurialeDraftCommand(companyId, payload, staffUserId),
    );
  }

  /** **Jeter le brouillon.** Silencieux s'il n'y en a pas : l'état visé est atteint. */
  @Delete("mercuriale/draft")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "retire le brouillon : rejouée, il n'y en a plus et l'effacement ne touche rien, sans acte ni effet",
  )
  async discardDraft(@Param("companyId") companyId: string): Promise<void> {
    await this.commands.execute<DiscardMercurialeDraftCommand, void>(
      new DiscardMercurialeDraftCommand(companyId),
    );
  }
}
