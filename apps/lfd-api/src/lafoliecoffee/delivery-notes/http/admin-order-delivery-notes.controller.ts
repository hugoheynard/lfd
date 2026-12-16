import type { AdminDeliveryNoteView } from "@lfd/backoffice-contracts";
import {
  contentDispositionAttachment,
  contentDispositionInline,
  sanitiseFileName,
} from "@lfd/storage";
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { RecordDeliveryNotePrintCommand } from "../application/commands/record-delivery-note-print.command.js";
import { GetAdminClientNotePdfQuery } from "../application/queries/get-admin-client-note-pdf.query.js";
import { GetDeliveryNoteVersionPdfQuery } from "../application/queries/get-delivery-note-version-pdf.query.js";
import { GetCarrierNotePdfQuery } from "../application/queries/get-carrier-note-pdf.query.js";
import { ListOrderDeliveryNotesQuery } from "../application/queries/list-order-delivery-notes.query.js";
import type { DeliveryNotePdf } from "../application/services/delivery-note-documents.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";

/**
 * **Les bons de livraison d'une commande, vus de l'équipe** (plan
 * plan E5a (`documentation/commandes/bon-de-livraison.md`), § 3) :
 * la liste dans la fiche commande, le BL de transport à imprimer, le BL
 * chiffré à télécharger.
 *
 * Sous `b2b_orders` en lecture — le droit qui ouvre déjà la fiche et son bon
 * de commande. Aucune ressource neuve.
 *
 * Depuis le plan E6 (§ 14), chaque PDF servi trace son impression — la
 * version du contenu imprimée — par une commande, APRÈS la lecture : un BL
 * introuvable répond 404 sans rien écrire.
 *
 * Le PDF d'une **version figée** (`documentation/commandes/reliquat/reliquat.md`, § 7) se rend de la
 * version seule, et n'est PAS une impression : il ne trace rien.
 */
@Controller("admin/orders/:orderId/delivery-notes")
@AdminSurface("b2b_orders")
export class AdminOrderDeliveryNotesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les bons de livraison d'une commande")
  list(@Param("orderId") orderId: string): Promise<readonly AdminDeliveryNoteView[]> {
    return this.queries.execute<ListOrderDeliveryNotesQuery, readonly AdminDeliveryNoteView[]>(
      new ListOrderDeliveryNotesQuery(orderId),
    );
  }

  /** Le BL de transport, ouvert dans le navigateur pour l'imprimer. Aucun montant. */
  @Post(":number/carrier.pdf")
  @HttpCode(HttpStatus.OK)
  @Idempotent("rend le même papier ; chaque envoi reçu est une impression, et sa trace le dit")
  @RequirePermission("b2b_orders:read")
  async carrierPdf(
    @Param("orderId") orderId: string,
    @Param("number") number: string,
    @StaffUserId() staffUserId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const pdf = await this.queries.execute<GetCarrierNotePdfQuery, DeliveryNotePdf>(
      new GetCarrierNotePdfQuery(orderId, number),
    );
    await this.recordPrint(orderId, number, staffUserId);
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionInline(sanitiseFileName(pdf.fileName, "bon-de-livraison.pdf")),
    );
    return new StreamableFile(pdf.bytes);
  }

  /** L'ancienne adresse du même geste, pour les pages ouvertes avant le `POST` ; à retirer au déploiement suivant. */
  @Get(":number/carrier.pdf")
  carrierPdfByGet(
    @Param("orderId") orderId: string,
    @Param("number") number: string,
    @StaffUserId() staffUserId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return this.carrierPdf(orderId, number, staffUserId, response);
  }

  /** Le BL chiffré, téléchargé — le même que celui du client. */
  @Post(":number/client.pdf")
  @HttpCode(HttpStatus.OK)
  @Idempotent("rend le même papier ; chaque envoi reçu est une impression, et sa trace le dit")
  @RequirePermission("b2b_orders:read")
  async clientPdf(
    @Param("orderId") orderId: string,
    @Param("number") number: string,
    @StaffUserId() staffUserId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const pdf = await this.queries.execute<GetAdminClientNotePdfQuery, DeliveryNotePdf>(
      new GetAdminClientNotePdfQuery(orderId, number),
    );
    await this.recordPrint(orderId, number, staffUserId);
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(pdf.fileName, "bon-de-livraison.pdf")),
    );
    return new StreamableFile(pdf.bytes);
  }

  /** L'ancienne adresse du même geste, pour les pages ouvertes avant le `POST` ; à retirer au déploiement suivant. */
  @Get(":number/client.pdf")
  clientPdfByGet(
    @Param("orderId") orderId: string,
    @Param("number") number: string,
    @StaffUserId() staffUserId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return this.clientPdf(orderId, number, staffUserId, response);
  }

  /** Une version figée du BL chiffré, téléchargée — sans trace d'impression. */
  @Get(":number/editions/:edition/client.pdf")
  async versionPdf(
    @Param("orderId") orderId: string,
    @Param("number") number: string,
    @Param("edition", ParseIntPipe) version: number,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const pdf = await this.queries.execute<GetDeliveryNoteVersionPdfQuery, DeliveryNotePdf>(
      new GetDeliveryNoteVersionPdfQuery(orderId, number, version),
    );
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(pdf.fileName, "bon-de-livraison.pdf")),
    );
    return new StreamableFile(pdf.bytes);
  }

  private recordPrint(orderId: string, number: string, staffUserId: string): Promise<void> {
    return this.commands.execute<RecordDeliveryNotePrintCommand, void>(
      new RecordDeliveryNotePrintCommand(orderId, number, staffUserId),
    );
  }
}
