import {
  applyPriceTemplatePayloadSchema,
  carryOverDecisionPayloadSchema,
  priceTemplateKindSchema,
  savePriceTemplatePayloadSchema,
  type ApplyPriceTemplatePayload,
  type CarryOverDecisionPayload,
  type MercurialeBenchmarkView,
  type PriceTemplateView,
  type SavePriceTemplatePayload,
} from "@lfd/contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { ApplyPriceTemplateCommand } from "../application/commands/apply-price-template.command.js";
import { ArchivePriceTemplateCommand } from "../application/commands/archive-price-template.command.js";
import { SavePriceTemplateCommand } from "../application/commands/save-price-template.command.js";
import { ComposePriceTemplateCommand } from "../application/commands/compose-price-template.command.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { CarryOverPriceTemplateLineCommand } from "../application/commands/carry-over-price-template-line.command.js";
import { GetPriceTemplateQuery } from "../application/queries/get-price-template.query.js";
import { ListPriceTemplatesQuery } from "../application/queries/list-price-templates.query.js";
import { ReadMercurialeBenchmarkQuery } from "../application/queries/read-mercuriale-benchmark.query.js";
import type { CreatedIdResponse, PosedRulesResponse } from "@lfd/contracts";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

const templateFilters = z.strictObject({ kind: priceTemplateKindSchema });

/**
 * **Les gabarits tarifaires** — mercuriales et devis, même surface.
 *
 * Une seule famille de routes pour les deux, parce qu'ils portent exactement la
 * même chose : une grille de prix. Ce qui les sépare est l'usage — l'un se POSE
 * chez un client, l'autre alimente une estimation — et cela se joue au moment
 * d'agir, pas au moment de ranger.
 */
@Controller("admin/pricing/templates")
@AdminSurface("b2b_pricing")
export class AdminPriceTemplatesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * **Ce que le marché paie déjà**, article par article.
   *
   * Sur cette surface et non sur celle du tarif général : c'est en composant une
   * grille qu'on a besoin de savoir où l'on se situe. Avant la liste des
   * gabarits (`:id`), sinon « benchmark » serait lu comme un identifiant.
   */
  @Get("benchmark")
  @AgentRead("Ce que les clients paient déjà, article par article, pour situer une mercuriale")
  async benchmarkByProduct(): Promise<readonly MercurialeBenchmarkView[]> {
    return this.queries.execute<ReadMercurialeBenchmarkQuery, readonly MercurialeBenchmarkView[]>(
      new ReadMercurialeBenchmarkQuery(),
    );
  }

  @Get()
  @AgentRead("Les gabarits de mercuriales et de devis")
  async list(
    @Query(new ZodQuery(templateFilters)) { kind }: z.infer<typeof templateFilters>,
  ): Promise<readonly PriceTemplateView[]> {
    return this.queries.execute<ListPriceTemplatesQuery, readonly PriceTemplateView[]>(
      new ListPriceTemplatesQuery(kind),
    );
  }

  /**
   * Le 404 est **traduit ici** et non levé par la lecture : la forme du corps
   * d'erreur est servie à un front en service, et la déplacer la changerait.
   */
  @Get(":id")
  @AgentRead("Un gabarit de mercuriale ou de devis, avec sa grille de prix")
  async byId(@Param("id") id: string): Promise<PriceTemplateView> {
    const template = await this.queries.execute<GetPriceTemplateQuery, PriceTemplateView | null>(
      new GetPriceTemplateQuery(id),
    );
    if (template === null) {
      throw new NotFoundException("Gabarit tarifaire introuvable.");
    }
    return template;
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async compose(
    @Body(new ZodBody(savePriceTemplatePayloadSchema)) payload: SavePriceTemplatePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<ComposePriceTemplateCommand, string>(
      new ComposePriceTemplateCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }

  /**
   * **Réviser** — `PUT` et non `PATCH` : une grille se remplace entière.
   *
   * C'est le seul objet de ce contexte qui se retouche, et c'est justifié : un
   * gabarit n'a **jamais facturé**. Les mercuriales qu'il a posées, elles, sont
   * des décisions closes ; les réviser ne les touche pas.
   */
  @Put(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose des valeurs : rejouée, la même requête réécrit le même gabarit (upsert, sans acte ni effet)",
  )
  async revise(
    @Param("id") id: string,
    @Body(new ZodBody(savePriceTemplatePayloadSchema)) payload: SavePriceTemplatePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SavePriceTemplateCommand, string>(
      new SavePriceTemplateCommand(id, payload, staffUserId),
    );
  }

  /**
   * **Archiver** — le gabarit sort des listes de choix et ne se retouche plus.
   * Les mercuriales déjà posées depuis lui portent leurs propres lignes : elles
   * ne bougent pas. 404 s'il n'existe pas, 409 s'il est déjà archivé.
   */
  @Post(":id/archive")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée sur un gabarit archivé, l'agrégat refuse (409 ArchivedPriceTemplateIsSealedError) avant toute écriture",
  )
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchivePriceTemplateCommand, void>(
      new ArchivePriceTemplateCommand(id),
    );
  }

  /**
   * **Poser le gabarit chez un client.** Rend le nombre de règles posées : une
   * grille de trente lignes à deux paliers en pose soixante, et « appliqué » sans
   * chiffre laisserait croire qu'une ligne vaut une règle.
   */
  @Post(":id/apply")
  @HttpCode(HttpStatus.CREATED)
  @Idempotent(
    "rejouée, la mercuriale posée par le gabarit couvre déjà la période chez ce client : la contrainte d'exclusion la refuse (409 RunningMercurialeError), aucune seconde mercuriale ni acte ; une mercuriale est une seule ligne, atomique",
  )
  async apply(
    @Param("id") id: string,
    @Body(new ZodBody(applyPriceTemplatePayloadSchema)) payload: ApplyPriceTemplatePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<PosedRulesResponse> {
    const posedRules = await this.commands.execute<ApplyPriceTemplateCommand, number>(
      new ApplyPriceTemplateCommand(id, payload, staffUserId),
    );
    return { posedRules };
  }

  /**
   * **Remplacer** l'ancienne référence par la nouvelle dans ce gabarit
   * (`saisir-un-prix.md`, § 4) — l'édition qui tient lieu de
   * report pour une grille sans fenêtre. Rend l'identifiant du gabarit.
   */
  @Post(":id/carry-over")
  @HttpCode(HttpStatus.CREATED)
  @Idempotent(
    "rejouée, la ligne porte déjà la nouvelle référence : l'agrégat refuse (409 DecisionNotOnReferenceError / DecisionAlreadyCarriedError) avant toute écriture",
  )
  async carryOver(
    @Param("id") id: string,
    @Body(new ZodBody(carryOverDecisionPayloadSchema)) payload: CarryOverDecisionPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<CreatedIdResponse> {
    const edited = await this.commands.execute<CarryOverPriceTemplateLineCommand, string>(
      new CarryOverPriceTemplateLineCommand(
        id,
        payload.fromSku,
        payload.toSku,
        payload.reason,
        staffUserId,
      ),
    );
    return { id: edited };
  }
}
