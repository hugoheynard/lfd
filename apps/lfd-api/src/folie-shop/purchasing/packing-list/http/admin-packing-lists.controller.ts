import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import type { Response } from "express";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import {
  GetPackingListFileQuery,
  type PackingListFile,
} from "../application/get-packing-list-file.js";
import { ImportPackingListCommand } from "../application/import-packing-list.js";
import {
  PreviewPackingListQuery,
  type PackingListPreview,
} from "../application/preview-packing-list.js";
import { PACKING_LIST_MEDIA_TYPES } from "../domain/value-objects/packing-list-format.js";
import {
  PACKING_LIST_REQUEST_FIELD,
  PackingListRequestPipe,
  packingListUpload,
  submissionOf,
  type PackingListRequest,
  type UploadedPackingList,
} from "./packing-list-http.js";

/** Le nom servi quand celui du dépôt ne survit pas à l'assainissement. */
const FALLBACK_DOWNLOAD_NAME = "liste-de-colisage";

/**
 * **La liste de colisage d'un conteneur** — l'aperçu, la confirmation, le
 * fichier d'origine (`plan-stock.md`, § 4.4 bis). En multipart : le fichier
 * CSV ou Excel (`file`) et la demande en JSON (`request` : fournisseur,
 * feuille, ligne d'en-têtes, colonnes, corrections). Les cartons se lisent avec le conteneur.
 *
 * Monté sous `/folie-shop` :
 * `/folie-shop/admin/purchasing/shipments/:shipmentId/packing-lists`.
 */
@Controller("admin/purchasing/shipments/:shipmentId/packing-lists")
@AdminSurface("folie_shop_purchasing")
export class AdminPackingListsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Ce que donnerait l'import, ligne à ligne ; `columns` à `null` tant qu'elles ne sont pas désignées. */
  @Post("preview")
  @HttpCode(200)
  @Idempotent("une lecture : l'aperçu n'écrit rien, il est en POST pour porter le fichier")
  @UseInterceptors(packingListUpload())
  preview(
    @Param("shipmentId") shipmentId: string,
    @UploadedFile() file: UploadedPackingList | undefined,
    @Body(PACKING_LIST_REQUEST_FIELD, new PackingListRequestPipe()) request: PackingListRequest,
  ): Promise<PackingListPreview> {
    return this.queries.execute<PreviewPackingListQuery, PackingListPreview>(
      new PreviewPackingListQuery(submissionOf(shipmentId, file, request)),
    );
  }

  /** Confirme : le même fichier et les corrections de l'aperçu, relus par le serveur. */
  @Post()
  @UseInterceptors(packingListUpload())
  async import(
    @Param("shipmentId") shipmentId: string,
    @UploadedFile() file: UploadedPackingList | undefined,
    @Body(PACKING_LIST_REQUEST_FIELD, new PackingListRequestPipe()) request: PackingListRequest,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<ImportPackingListCommand, string>(
      new ImportPackingListCommand(submissionOf(shipmentId, file, request), staffUserId, intentKey),
    );
    return { id };
  }

  /** Le fichier d'origine, en pièce jointe : un contenu téléversé ne se rend jamais `inline`. */
  @Get(":listId/file")
  async file(
    @Param("shipmentId") shipmentId: string,
    @Param("listId") listId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.queries.execute<GetPackingListFileQuery, PackingListFile>(
      new GetPackingListFileQuery(shipmentId, listId),
    );
    response.setHeader("Content-Type", PACKING_LIST_MEDIA_TYPES[file.format]);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(
        sanitiseFileName(file.fileName, `${FALLBACK_DOWNLOAD_NAME}.${file.format}`),
      ),
    );
    return new StreamableFile(file.bytes);
  }
}
