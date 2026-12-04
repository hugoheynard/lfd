import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import {
  v1ConversionJournalQuerySchema,
  type V1ConversionJournalPageView,
  type V1ConversionJournalQuery as JournalParams,
  type V1ConversionStateView,
} from "@lfd/contracts";
import { contentDispositionAttachment } from "@lfd/storage";
import type { Response } from "express";

import { AdminSurface } from "../../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../../platform/shared/http/intent-key.decorator.js";
import { ZodQuery } from "../../../../../platform/shared/http/zod-body.pipe.js";
import { ApplyV1ConversionCommand } from "../application/commands/apply-v1-conversion.command.js";
import { OpenV1ConversionCommand } from "../application/commands/open-v1-conversion.command.js";
import { RunV1ConversionDryRunCommand } from "../application/commands/run-v1-conversion-dry-run.command.js";
import {
  ArchivedV1LogoQuery,
  type ArchivedV1LogoFile,
} from "../application/queries/archived-v1-logo.query.js";
import { V1ConversionJournalQuery } from "../application/queries/v1-conversion-journal.query.js";
import { V1ConversionStateQuery } from "../application/queries/v1-conversion-state.query.js";

const LOGO_TYPES: Readonly<Record<ArchivedV1LogoFile["extension"], string>> = {
  png: "image/png",
  jpg: "image/jpeg",
};

/**
 * **La conversion des factures v1, depuis le back-office**
 * (`documentation/comptabilite/facturation/plan-conversion-au-back-office.md`,
 * § 4). Sa propre ressource, `invoicing_v1_conversion`, que seul Hugo
 * s'accorde : convertir est irréversible. Chaque refus est un 409 qui nomme
 * le cas.
 */
@Controller("admin/accounting/v1-conversion")
@AdminSurface("invoicing_v1_conversion")
export class AdminV1ConversionController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Pièces v1 restantes, interrupteur, calendrier, rapport du dernier essai. */
  @Get()
  state(): Promise<V1ConversionStateView> {
    return this.queries.execute<V1ConversionStateQuery, V1ConversionStateView>(
      new V1ConversionStateQuery(),
    );
  }

  /** Ouvre la conversion pour deux heures et efface l'essai précédent. */
  @Post("window")
  @HttpCode(HttpStatus.NO_CONTENT)
  async open(@StaffUserId() staffUserId: string, @IntentKey() intentKey: string): Promise<void> {
    await this.commands.execute<OpenV1ConversionCommand, void>(
      new OpenV1ConversionCommand(staffUserId, intentKey),
    );
  }

  /**
   * L'essai à sec de toutes les pièces v1, en une requête ; 409 au-delà du
   * plafond. Le rapport se relit par `GET`.
   */
  @Post("dry-runs")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "un rejeu refait la même lecture et réécrit le même rapport sur la ligne d'état ; il ne touche à aucune facture",
  )
  async dryRun(): Promise<void> {
    await this.commands.execute<RunV1ConversionDryRunCommand, void>(
      new RunV1ConversionDryRunCommand(),
    );
  }

  /** Reprouve tout, puis convertit tout, ou rien. En-tête `Idempotency-Key` obligatoire. */
  @Post("conversions")
  @HttpCode(HttpStatus.NO_CONTENT)
  async convert(@StaffUserId() staffUserId: string, @IntentKey() intentKey: string): Promise<void> {
    await this.commands.execute<ApplyV1ConversionCommand, void>(
      new ApplyV1ConversionCommand(staffUserId, intentKey),
    );
  }

  /** Le journal des conversions, paginé. */
  @Get("journal")
  journal(
    @Query(new ZodQuery<JournalParams>(v1ConversionJournalQuerySchema)) params: JournalParams,
  ): Promise<V1ConversionJournalPageView> {
    return this.queries.execute<V1ConversionJournalQuery, V1ConversionJournalPageView>(
      new V1ConversionJournalQuery(params.page, params.pageSize),
    );
  }

  /** Le logo d'origine, ressorti du PDF archivé ; 409 avec la raison s'il n'y en a pas. */
  @Get(":invoiceId/logo")
  async logo(
    @Param("invoiceId") invoiceId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const logo = await this.queries.execute<ArchivedV1LogoQuery, ArchivedV1LogoFile>(
      new ArchivedV1LogoQuery(invoiceId),
    );
    response.setHeader("Content-Type", LOGO_TYPES[logo.extension]);
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(`logo-d-origine-${invoiceId}.${logo.extension}`),
    );
    return new StreamableFile(logo.bytes);
  }
}
